import os from 'node:os';
import path from 'node:path';
import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@inquirer/prompts', () => ({
  checkbox: vi.fn(),
  confirm: vi.fn(),
  input: vi.fn(),
  select: vi.fn(),
}));

vi.mock('../../src/lib/docker.js', () => ({
  containerExists: vi.fn(),
}));

vi.mock('../../src/lib/port-check.js', () => ({
  isPortAvailable: vi.fn(),
}));

import { checkbox, confirm, input, select } from '@inquirer/prompts';
import { containerExists } from '../../src/lib/docker.js';
import { isPortAvailable } from '../../src/lib/port-check.js';
import {
  askInstallRoot,
  selectServices,
  askContainerName,
  askHostPort,
  askYesNo,
} from '../../src/commands/docker-db/prompts.js';
import { DEFAULT_INSTALL_ROOT } from '../../src/lib/install-root.js';

const mockedInput = vi.mocked(input);
const mockedCheckbox = vi.mocked(checkbox);
const mockedSelect = vi.mocked(select);
const mockedConfirm = vi.mocked(confirm);
const mockedContainerExists = vi.mocked(containerExists);
const mockedIsPortAvailable = vi.mocked(isPortAvailable);

beforeEach(() => {
  mockedInput.mockReset();
  mockedCheckbox.mockReset();
  mockedSelect.mockReset();
  mockedConfirm.mockReset();
  mockedContainerExists.mockReset();
  mockedIsPortAvailable.mockReset();
});

describe('askInstallRoot', () => {
  it('returns the default location', async () => {
    mockedSelect.mockResolvedValue(true);
    await expect(askInstallRoot()).resolves.toBe(DEFAULT_INSTALL_ROOT);
  });

  it('returns the typed location with trailing separators removed', async () => {
    mockedSelect.mockResolvedValue(false);
    const typed = path.join(os.tmpdir(), 'infra data');
    mockedInput.mockResolvedValue(`${typed}${path.sep}`);
    await expect(askInstallRoot()).resolves.toBe(typed);
  });
});

describe('selectServices', () => {
  it('disables installed services, lists them last, and preselects the rest', async () => {
    mockedCheckbox.mockResolvedValue(['rabbitmq']);

    await expect(selectServices(new Set(['postgres', 'redis']))).resolves.toEqual({
      postgres: false, mongodb: false, redis: false, rabbitmq: true,
    });

    const { choices } = mockedCheckbox.mock.calls[0][0] as any;
    expect(choices.map((choice: any) => [choice.value, choice.checked, Boolean(choice.disabled)])).toEqual([
      ['mongodb', true, false],
      ['rabbitmq', true, false],
      ['postgres', false, true],
      ['redis', false, true],
    ]);
  });

  it('requires at least one selection', async () => {
    mockedCheckbox.mockResolvedValue([]);
    await selectServices(new Set());
    const { validate } = mockedCheckbox.mock.calls[0][0] as any;
    expect(validate([])).toContain('하나 이상');
    expect(validate([{}])).toBe(true);
  });
});

describe('askContainerName', () => {
  it('asks again instead of aborting when the name is taken', async () => {
    mockedContainerExists.mockImplementation((name) => name === 'postgres');
    mockedInput.mockImplementation(async (options: any) => {
      await expect(Promise.resolve(options.validate('postgres'))).resolves.toContain("이미 'postgres' 컨테이너가");
      expect(await options.validate('postgres2')).toBe(true);
      return 'postgres2';
    });
    await expect(askContainerName('PostgreSQL container name', 'postgres', 'custom')).resolves.toBe('postgres2');
  });
});

describe('quick mode', () => {
  it('uses defaults without prompting when they are available', async () => {
    mockedIsPortAvailable.mockResolvedValue(true);
    mockedContainerExists.mockReturnValue(false);
    const selectedPorts = new Set<number>();

    await expect(askHostPort('Redis host port', '6379', selectedPorts, 'quick')).resolves.toBe(6379);
    await expect(askContainerName('Redis container name', 'redis', 'quick')).resolves.toBe('redis');
    await expect(askYesNo('AOF?', true, 'quick')).resolves.toBe(true);

    expect(selectedPorts.has(6379)).toBe(true);
    expect(mockedInput).not.toHaveBeenCalled();
    expect(mockedConfirm).not.toHaveBeenCalled();
  });

  it('asks only for the values whose defaults are taken', async () => {
    mockedIsPortAvailable.mockResolvedValue(false);
    mockedContainerExists.mockReturnValue(true);
    mockedInput.mockResolvedValueOnce('6380').mockResolvedValueOnce('redis2');

    await expect(askHostPort('Redis host port', '6379', new Set(), 'quick')).resolves.toBe(6380);
    await expect(askContainerName('Redis container name', 'redis', 'quick')).resolves.toBe('redis2');
  });
});

describe('askHostPort', () => {
  it('returns the port as a number and records it in selectedPorts', async () => {
    mockedInput.mockResolvedValue('5432');
    const selectedPorts = new Set<number>();

    await expect(askHostPort('PostgreSQL host port', '5432', selectedPorts, 'custom')).resolves.toBe(5432);
    expect(selectedPorts.has(5432)).toBe(true);
  });

  it('rejects invalid port formats via the validate callback', async () => {
    mockedInput.mockImplementation(async (options: any) => {
      await expect(options.validate('not-a-port')).resolves.toBe('포트는 1부터 65535 사이의 숫자여야 합니다.');
      return options.default;
    });

    await askHostPort('PostgreSQL host port', '5432', new Set(), 'custom');
  });

  it('rejects a port already selected earlier in this run', async () => {
    mockedInput.mockImplementation(async (options: any) => {
      await expect(options.validate('5432')).resolves.toBe(
        '이번 설정에서 이미 선택한 포트입니다. 다른 포트를 입력하세요.',
      );
      return '6543';
    });

    await askHostPort('PostgreSQL host port', '5432', new Set([5432]), 'custom');
  });

  it('rejects a port that is already in use on the host', async () => {
    mockedIsPortAvailable.mockResolvedValue(false);
    mockedInput.mockImplementation(async (options: any) => {
      await expect(options.validate('5432')).resolves.toBe('포트 5432 는 이미 사용 중입니다. 다른 포트를 입력하세요.');
      return options.default;
    });

    await askHostPort('PostgreSQL host port', '5432', new Set(), 'custom');
  });
});

describe('askYesNo', () => {
  it('delegates to confirm with the given default', async () => {
    mockedConfirm.mockResolvedValue(true);
    await expect(askYesNo('실행할까요?', true)).resolves.toBe(true);
    expect(mockedConfirm).toHaveBeenCalledWith({ message: '실행할까요?', default: true });
  });
});
