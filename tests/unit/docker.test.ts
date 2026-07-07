import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('node:child_process', () => ({
  spawnSync: vi.fn(),
}));

import { spawnSync } from 'node:child_process';
import {
  detectDockerCompose,
  containerExists,
  runComposeUp,
  waitForContainerHealthy,
  createPostgresExtension,
} from '../../src/lib/docker.js';
import { CliError } from '../../src/lib/errors.js';

const mockedSpawnSync = vi.mocked(spawnSync);

beforeEach(() => {
  mockedSpawnSync.mockReset();
});

describe('detectDockerCompose', () => {
  it('returns ["docker", "compose"] when the v2 plugin is available', () => {
    mockedSpawnSync.mockImplementation((command, args) => {
      if (command === 'docker' && args?.[0] === 'info') return { status: 0, error: undefined } as any;
      if (command === 'docker' && args?.[0] === 'compose') return { status: 0, error: undefined } as any;
      return { status: 1, error: undefined } as any;
    });

    expect(detectDockerCompose()).toEqual(['docker', 'compose']);
  });

  it('falls back to docker-compose v1 when v2 is unavailable', () => {
    mockedSpawnSync.mockImplementation((command, args) => {
      if (command === 'docker' && args?.[0] === 'info') return { status: 0, error: undefined } as any;
      if (command === 'docker' && args?.[0] === 'compose') return { status: 1, error: undefined } as any;
      if (command === 'docker-compose') return { status: 0, error: undefined } as any;
      return { status: 1, error: undefined } as any;
    });

    expect(detectDockerCompose()).toEqual(['docker-compose']);
  });

  it('throws a CliError when the Docker daemon is unreachable', () => {
    mockedSpawnSync.mockReturnValue({ status: 1, error: undefined } as any);
    expect(() => detectDockerCompose()).toThrow(CliError);
  });

  it('throws a docker-not-installed CliError when the docker binary itself is missing', () => {
    const enoent = Object.assign(new Error('spawnSync docker ENOENT'), { code: 'ENOENT' });
    mockedSpawnSync.mockReturnValue({ status: null, error: enoent } as any);
    expect(() => detectDockerCompose()).toThrow('docker 명령어를 찾을 수 없습니다. 먼저 설치 후 다시 실행하세요.');
  });

  it('bounds the docker info check with a timeout so a hung daemon cannot block forever', () => {
    mockedSpawnSync.mockImplementation((command, args) => {
      if (command === 'docker' && args?.[0] === 'info') return { status: 0, error: undefined } as any;
      if (command === 'docker' && args?.[0] === 'compose') return { status: 0, error: undefined } as any;
      return { status: 1, error: undefined } as any;
    });

    detectDockerCompose();

    expect(mockedSpawnSync).toHaveBeenCalledWith('docker', ['info'], expect.objectContaining({ timeout: 30_000 }));
  });
});

describe('containerExists', () => {
  it('returns true when the name appears in docker ps output', () => {
    mockedSpawnSync.mockReturnValue({ status: 0, error: undefined, stdout: 'postgres\nredis\n' } as any);
    expect(containerExists('redis')).toBe(true);
  });

  it('returns false when the name is absent', () => {
    mockedSpawnSync.mockReturnValue({ status: 0, error: undefined, stdout: 'postgres\n' } as any);
    expect(containerExists('redis')).toBe(false);
  });

  it('returns false when docker itself is unavailable', () => {
    mockedSpawnSync.mockReturnValue({ status: 1, error: new Error('ENOENT') } as any);
    expect(containerExists('redis')).toBe(false);
  });
});

describe('runComposeUp', () => {
  it('passes --build only when requested', () => {
    mockedSpawnSync.mockReturnValue({ status: 0, error: undefined } as any);

    runComposeUp(['docker', 'compose'], '/tmp/postgres', true);

    expect(mockedSpawnSync).toHaveBeenCalledWith(
      'docker',
      ['compose', 'up', '-d', '--build'],
      { cwd: '/tmp/postgres', stdio: 'inherit' },
    );
  });

  it('omits --build when not requested', () => {
    mockedSpawnSync.mockReturnValue({ status: 0, error: undefined } as any);

    runComposeUp(['docker', 'compose'], '/tmp/redis', false);

    expect(mockedSpawnSync).toHaveBeenCalledWith(
      'docker',
      ['compose', 'up', '-d'],
      { cwd: '/tmp/redis', stdio: 'inherit' },
    );
  });

  it('throws a CliError when the compose command fails', () => {
    mockedSpawnSync.mockReturnValue({ status: 1, error: undefined } as any);
    expect(() => runComposeUp(['docker', 'compose'], '/tmp/redis', false)).toThrow(CliError);
  });
});

describe('waitForContainerHealthy', () => {
  it('resolves once the container reports healthy', async () => {
    mockedSpawnSync.mockReturnValue({ status: 0, error: undefined, stdout: 'healthy' } as any);
    await expect(waitForContainerHealthy('postgres', 3, 1)).resolves.toBeUndefined();
  });

  it('throws a CliError when the container is unhealthy', async () => {
    mockedSpawnSync.mockReturnValue({ status: 0, error: undefined, stdout: 'unhealthy' } as any);
    await expect(waitForContainerHealthy('postgres', 3, 1)).rejects.toThrow(CliError);
  });

  it('throws a CliError after exceeding maxAttempts while still starting', async () => {
    mockedSpawnSync.mockReturnValue({ status: 0, error: undefined, stdout: 'starting' } as any);
    await expect(waitForContainerHealthy('postgres', 2, 1)).rejects.toThrow(CliError);
  });

  it('throws a CliError immediately when docker inspect itself fails', async () => {
    mockedSpawnSync.mockReturnValue({ status: 1, error: undefined, stdout: '' } as any);
    await expect(waitForContainerHealthy('postgres', 30, 1)).rejects.toThrow(
      'postgres 컨테이너 상태 확인에 실패했습니다.',
    );
  });
});

describe('createPostgresExtension', () => {
  it('invokes psql inside the container with the expected arguments', () => {
    mockedSpawnSync.mockReturnValue({ status: 0, error: undefined } as any);

    createPostgresExtension('postgres', 'root', 'postgres', 'secret', 'vector');

    expect(mockedSpawnSync).toHaveBeenCalledWith(
      'docker',
      [
        'exec', '-e', 'PGPASSWORD=secret', 'postgres',
        'psql', '-U', 'root', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1',
        '-c', 'CREATE EXTENSION IF NOT EXISTS "vector";',
      ],
      { stdio: 'inherit' },
    );
  });

  it('throws a CliError when psql fails', () => {
    mockedSpawnSync.mockReturnValue({ status: 1, error: undefined } as any);
    expect(() => createPostgresExtension('postgres', 'root', 'postgres', 'secret', 'vector')).toThrow(CliError);
  });

  it('rejects a malicious extension name without ever invoking docker exec', () => {
    expect(() =>
      createPostgresExtension('postgres', 'root', 'postgres', 'secret', 'vector"; DROP TABLE users; --'),
    ).toThrow(CliError);
    expect(mockedSpawnSync).not.toHaveBeenCalled();
  });
});
