import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../src/commands/docker-db/prompts.js', () => ({
  selectDatabases: vi.fn(),
  askYesNo: vi.fn(),
}));
vi.mock('../../src/commands/docker-db/postgres.js', () => ({
  collectPostgresInputs: vi.fn(),
  writePostgresFiles: vi.fn(),
  maybeCreatePostgresExtensions: vi.fn(),
}));
vi.mock('../../src/commands/docker-db/mongodb.js', () => ({
  collectMongoInputs: vi.fn(),
  writeMongoCompose: vi.fn(),
}));
vi.mock('../../src/commands/docker-db/redis.js', () => ({
  collectRedisInputs: vi.fn(),
  writeRedisCompose: vi.fn(),
}));
vi.mock('../../src/commands/docker-db/rabbitmq.js', () => ({
  collectRabbitmqInputs: vi.fn(),
  writeRabbitmqFiles: vi.fn(),
}));
vi.mock('../../src/lib/docker.js', () => ({
  detectDockerCompose: vi.fn(),
  assertNoComposeConflicts: vi.fn(),
  runComposeUp: vi.fn(),
}));
vi.mock('../../src/lib/fs-utils.js', () => ({
  ensureDirectories: vi.fn(),
  CONTAINER_DATA_DIR: '/tmp/home/ContainerData',
  DOCKER_COMPOSE_ROOT: '/tmp/home/ContainerData/docker-compose',
  VOLUME_ROOT: '/tmp/home/ContainerData/volumes',
}));

import { selectDatabases, askYesNo } from '../../src/commands/docker-db/prompts.js';
import {
  collectPostgresInputs,
  writePostgresFiles,
  maybeCreatePostgresExtensions,
} from '../../src/commands/docker-db/postgres.js';
import { collectMongoInputs, writeMongoCompose } from '../../src/commands/docker-db/mongodb.js';
import { collectRedisInputs, writeRedisCompose } from '../../src/commands/docker-db/redis.js';
import { collectRabbitmqInputs, writeRabbitmqFiles } from '../../src/commands/docker-db/rabbitmq.js';
import { assertNoComposeConflicts, detectDockerCompose, runComposeUp } from '../../src/lib/docker.js';
import { ensureDirectories } from '../../src/lib/fs-utils.js';
import { runDockerDbCommand } from '../../src/commands/docker-db/index.js';

const mockedSelectDatabases = vi.mocked(selectDatabases);
const mockedAskYesNo = vi.mocked(askYesNo);
const mockedCollectPostgresInputs = vi.mocked(collectPostgresInputs);
const mockedWritePostgresFiles = vi.mocked(writePostgresFiles);
const mockedMaybeCreatePostgresExtensions = vi.mocked(maybeCreatePostgresExtensions);
const mockedCollectMongoInputs = vi.mocked(collectMongoInputs);
const mockedWriteMongoCompose = vi.mocked(writeMongoCompose);
const mockedCollectRedisInputs = vi.mocked(collectRedisInputs);
const mockedWriteRedisCompose = vi.mocked(writeRedisCompose);
const mockedDetectDockerCompose = vi.mocked(detectDockerCompose);
const mockedRunComposeUp = vi.mocked(runComposeUp);
const mockedEnsureDirectories = vi.mocked(ensureDirectories);

const postgresConfig = {
  user: 'root', password: 'postgres_password', database: 'postgres',
  hostPort: 5432, imageName: 'postgres-chuseok22:17-pgvector-postgis', containerName: 'postgres',
};

beforeEach(() => {
  vi.clearAllMocks();
  mockedDetectDockerCompose.mockReturnValue(['docker', 'compose']);
  mockedWritePostgresFiles.mockResolvedValue(true);
  mockedWriteMongoCompose.mockResolvedValue(true);
  mockedWriteRedisCompose.mockResolvedValue(true);
  vi.mocked(writeRabbitmqFiles).mockResolvedValue(true);
});

describe('runDockerDbCommand', () => {
  it('stops before creating or asking anything when an existing container would be replaced', async () => {
    mockedSelectDatabases.mockResolvedValue({ postgres: false, mongodb: false, redis: true, rabbitmq: true });
    vi.mocked(assertNoComposeConflicts).mockImplementationOnce(() => {
      throw new Error('conflict');
    });

    await expect(runDockerDbCommand()).rejects.toThrow('conflict');

    expect(vi.mocked(assertNoComposeConflicts)).toHaveBeenCalledWith(['redis', 'rabbitmq']);
    expect(mockedEnsureDirectories).not.toHaveBeenCalled();
    expect(mockedCollectRedisInputs).not.toHaveBeenCalled();
    expect(mockedRunComposeUp).not.toHaveBeenCalled();
  });

  it('runs only the postgres flow (with --build) when postgres alone is selected', async () => {
    mockedSelectDatabases.mockResolvedValue({ postgres: true, mongodb: false, redis: false, rabbitmq: false });
    mockedCollectPostgresInputs.mockResolvedValue(postgresConfig);
    mockedAskYesNo.mockResolvedValue(true);

    await runDockerDbCommand();

    expect(mockedEnsureDirectories).toHaveBeenCalledWith({ postgres: true, mongodb: false, redis: false, rabbitmq: false });
    expect(mockedWritePostgresFiles).toHaveBeenCalledWith(postgresConfig);
    expect(mockedCollectMongoInputs).not.toHaveBeenCalled();
    expect(mockedCollectRedisInputs).not.toHaveBeenCalled();
    expect(mockedRunComposeUp).toHaveBeenCalledTimes(1);
    expect(mockedRunComposeUp).toHaveBeenCalledWith(
      ['docker', 'compose'],
      expect.stringContaining('postgres'),
      true,
    );
    expect(mockedMaybeCreatePostgresExtensions).toHaveBeenCalledWith(postgresConfig);
  });

  it('skips docker compose up and extension creation when the user declines to run containers', async () => {
    mockedSelectDatabases.mockResolvedValue({ postgres: false, mongodb: false, redis: true, rabbitmq: false });
    mockedCollectRedisInputs.mockResolvedValue({
      password: 'redis_password', hostPort: 6379, imageName: 'redis:8.0-alpine',
      containerName: 'redis', bindMode: 'local', aofEnabled: true,
    });
    mockedAskYesNo.mockResolvedValue(false);

    await runDockerDbCommand();

    expect(mockedRunComposeUp).not.toHaveBeenCalled();
    expect(mockedMaybeCreatePostgresExtensions).not.toHaveBeenCalled();
  });

  it('does not offer postgres extension creation when the user declines to run containers even though postgres was selected', async () => {
    mockedSelectDatabases.mockResolvedValue({ postgres: true, mongodb: false, redis: false, rabbitmq: false });
    mockedCollectPostgresInputs.mockResolvedValue(postgresConfig);
    mockedAskYesNo.mockResolvedValue(false);

    await runDockerDbCommand();

    expect(mockedRunComposeUp).not.toHaveBeenCalled();
    expect(mockedMaybeCreatePostgresExtensions).not.toHaveBeenCalled();
  });

  it('runs mongodb and redis without --build', async () => {
    mockedSelectDatabases.mockResolvedValue({ postgres: false, mongodb: true, redis: true, rabbitmq: false });
    mockedCollectMongoInputs.mockResolvedValue({
      rootUsername: 'root', rootPassword: 'mongodb_password', hostPort: 27017,
      imageName: 'mongo:8.0', containerName: 'mongodb',
    });
    mockedCollectRedisInputs.mockResolvedValue({
      password: 'redis_password', hostPort: 6379, imageName: 'redis:8.0-alpine',
      containerName: 'redis', bindMode: 'local', aofEnabled: true,
    });
    mockedAskYesNo.mockResolvedValue(true);

    await runDockerDbCommand();

    expect(mockedRunComposeUp).toHaveBeenCalledTimes(2);
    expect(mockedRunComposeUp).toHaveBeenCalledWith(['docker', 'compose'], expect.stringContaining('mongodb'), false);
    expect(mockedRunComposeUp).toHaveBeenCalledWith(['docker', 'compose'], expect.stringContaining('redis'), false);
  });

  it('writes the rabbitmq files and runs it without --build', async () => {
    const rabbitmqConfig = {
      user: 'root', password: 'rabbitmq_password', amqpPort: 5672, managementPort: 15672,
      imageName: 'rabbitmq:3.13-management-alpine', containerName: 'rabbitmq',
    };
    mockedSelectDatabases.mockResolvedValue({ postgres: false, mongodb: false, redis: false, rabbitmq: true });
    vi.mocked(collectRabbitmqInputs).mockResolvedValue(rabbitmqConfig);
    mockedAskYesNo.mockResolvedValue(true);

    await runDockerDbCommand();

    expect(vi.mocked(writeRabbitmqFiles)).toHaveBeenCalledWith(rabbitmqConfig);
    expect(mockedRunComposeUp).toHaveBeenCalledTimes(1);
    expect(mockedRunComposeUp).toHaveBeenCalledWith(['docker', 'compose'], expect.stringContaining('rabbitmq'), false);
  });

  it('runs the kept compose file but does not use or print the new inputs when overwriting is declined', async () => {
    const output = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    mockedSelectDatabases.mockResolvedValue({ postgres: true, mongodb: false, redis: true, rabbitmq: false });
    mockedCollectPostgresInputs.mockResolvedValue({ ...postgresConfig, hostPort: 5999 });
    mockedWritePostgresFiles.mockResolvedValue(false);
    mockedCollectRedisInputs.mockResolvedValue({
      password: 'redis_password', hostPort: 6999, imageName: 'redis:8.0-alpine',
      containerName: 'redis', bindMode: 'local', aofEnabled: true,
    });
    mockedAskYesNo.mockResolvedValue(true);

    await runDockerDbCommand();
    const printed = output.mock.calls.map((call) => call[0]).join('');
    output.mockRestore();

    expect(mockedRunComposeUp).toHaveBeenCalledTimes(2);
    expect(mockedMaybeCreatePostgresExtensions).not.toHaveBeenCalled();
    expect(printed).not.toContain('5999');
    expect(printed).toContain('기존 docker-compose.yml을 유지했습니다');
    expect(printed).toMatch(/docker-compose[\\/]postgres[\\/]docker-compose\.yml/);
    expect(printed).toContain('6999');
  });
});
