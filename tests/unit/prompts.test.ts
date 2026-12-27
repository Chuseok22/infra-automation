import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@inquirer/prompts', () => ({
  input: vi.fn(),
  confirm: vi.fn(),
}));

vi.mock('../../src/lib/docker.js', () => ({
  containerExists: vi.fn(),
}));

vi.mock('../../src/lib/port-check.js', () => ({
  isPortAvailable: vi.fn(),
}));

import { input, confirm } from '@inquirer/prompts';
import { containerExists } from '../../src/lib/docker.js';
import { isPortAvailable } from '../../src/lib/port-check.js';
import {
  selectDatabases,
  askContainerName,
  askHostPort,
  askYesNo,
} from '../../src/commands/docker-db/prompts.js';
import { CliError } from '../../src/lib/errors.js';

const mockedInput = vi.mocked(input);
const mockedConfirm = vi.mocked(confirm);
const mockedContainerExists = vi.mocked(containerExists);
const mockedIsPortAvailable = vi.mocked(isPortAvailable);

beforeEach(() => {
  mockedInput.mockReset();
  mockedConfirm.mockReset();
  mockedContainerExists.mockReset();
  mockedIsPortAvailable.mockReset();
});

describe('selectDatabases', () => {
  it('selects every database when the user picks "all"', async () => {
    mockedInput.mockResolvedValue('all');
    await expect(selectDatabases()).resolves.toEqual({ postgres: true, mongodb: true, redis: true, rabbitmq: true });
  });

  it('selects only the databases named in a comma-separated list', async () => {
    mockedInput.mockResolvedValue('postgres,redis');
    await expect(selectDatabases()).resolves.toEqual({ postgres: true, mongodb: false, redis: true, rabbitmq: false });
  });

  it('selects only rabbitmq when it is the only name given', async () => {
    mockedInput.mockResolvedValue('rabbitmq');
    await expect(selectDatabases()).resolves.toEqual({ postgres: false, mongodb: false, redis: false, rabbitmq: true });
  });

  it('falls back to "all" when the input is empty', async () => {
    mockedInput.mockResolvedValue('');
    await expect(selectDatabases()).resolves.toEqual({ postgres: true, mongodb: true, redis: true, rabbitmq: true });
  });

  it('throws a CliError when no recognized database is selected', async () => {
    mockedInput.mockResolvedValue('unknown');
    await expect(selectDatabases()).rejects.toThrow(CliError);
  });
});

describe('askContainerName', () => {
  it('returns the value when no container with that name exists', async () => {
    mockedInput.mockResolvedValue('postgres');
    mockedContainerExists.mockReturnValue(false);
    await expect(askContainerName('PostgreSQL container name', 'postgres')).resolves.toBe('postgres');
  });

  it('throws a CliError when a container with that name already exists', async () => {
    mockedInput.mockResolvedValue('postgres');
    mockedContainerExists.mockReturnValue(true);
    await expect(askContainerName('PostgreSQL container name', 'postgres')).rejects.toThrow(CliError);
  });
});

describe('askHostPort', () => {
  it('returns the port as a number and records it in selectedPorts', async () => {
    mockedInput.mockResolvedValue('5432');
    const selectedPorts = new Set<number>();

    await expect(askHostPort('PostgreSQL host port', '5432', selectedPorts)).resolves.toBe(5432);
    expect(selectedPorts.has(5432)).toBe(true);
  });

  it('rejects invalid port formats via the validate callback', async () => {
    mockedInput.mockImplementation(async (options: any) => {
      await expect(options.validate('not-a-port')).resolves.toBe('포트는 1부터 65535 사이의 숫자여야 합니다.');
      return options.default;
    });

    await askHostPort('PostgreSQL host port', '5432', new Set());
  });

  it('rejects a port already selected earlier in this run', async () => {
    mockedInput.mockImplementation(async (options: any) => {
      await expect(options.validate('5432')).resolves.toBe(
        '이번 설정에서 이미 선택한 포트입니다. 다른 포트를 입력하세요.',
      );
      return '6543';
    });

    await askHostPort('PostgreSQL host port', '5432', new Set([5432]));
  });

  it('rejects a port that is already in use on the host', async () => {
    mockedIsPortAvailable.mockResolvedValue(false);
    mockedInput.mockImplementation(async (options: any) => {
      await expect(options.validate('5432')).resolves.toBe('포트 5432 는 이미 사용 중입니다. 다른 포트를 입력하세요.');
      return options.default;
    });

    await askHostPort('PostgreSQL host port', '5432', new Set());
  });
});

describe('askYesNo', () => {
  it('delegates to confirm with the given default', async () => {
    mockedConfirm.mockResolvedValue(true);
    await expect(askYesNo('실행할까요?', true)).resolves.toBe(true);
    expect(mockedConfirm).toHaveBeenCalledWith({ message: '실행할까요?', default: true });
  });
});
