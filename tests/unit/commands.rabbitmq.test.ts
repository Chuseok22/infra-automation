import { describe, it, expect, vi, beforeEach } from 'vitest';
import path from 'node:path';

vi.mock('../../src/commands/docker-db/prompts.js', () => ({
  askIdentifier: vi.fn(),
  askRequiredText: vi.fn(),
  askHostPort: vi.fn(),
  askImageName: vi.fn(),
  askContainerName: vi.fn(),
  askYesNo: vi.fn(),
}));

vi.mock('../../src/lib/fs-utils.js', () => ({
  writeFileWithConfirmation: vi.fn(),
}));

import {
  askIdentifier,
  askRequiredText,
  askHostPort,
  askImageName,
  askContainerName,
  askYesNo,
} from '../../src/commands/docker-db/prompts.js';
import { writeFileWithConfirmation } from '../../src/lib/fs-utils.js';
import { collectRabbitmqInputs, writeRabbitmqFiles } from '../../src/commands/docker-db/rabbitmq.js';

const mockedAskHostPort = vi.mocked(askHostPort);
const mockedAskYesNo = vi.mocked(askYesNo);
const mockedWriteFile = vi.mocked(writeFileWithConfirmation);

const baseConfig = {
  user: 'root',
  password: 'rabbitmq_password',
  amqpPort: 5672,
  managementPort: 15672,
  imageName: 'rabbitmq:3.13-management-alpine',
  containerName: 'rabbitmq',
};
const stomp = { stompPort: 61613, webStompPort: 15674 };

const paths = {
  root: '/tmp/ContainerData',
  composeRoot: '/tmp/ContainerData/docker-compose',
  volumeRoot: '/tmp/ContainerData/volumes',
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(askIdentifier).mockImplementation(async (_message, defaultValue) => defaultValue);
  vi.mocked(askRequiredText).mockImplementation(async (_message, defaultValue) => defaultValue);
  vi.mocked(askImageName).mockImplementation(async (_message, defaultValue) => defaultValue);
  vi.mocked(askContainerName).mockImplementation(async (_message, defaultValue) => defaultValue);
  mockedAskHostPort.mockImplementation(async (_message, defaultValue) => Number(defaultValue));
});

describe('collectRabbitmqInputs', () => {
  it('uses the NAS-equivalent defaults when STOMP is enabled', async () => {
    mockedAskYesNo.mockResolvedValue(true);

    await expect(collectRabbitmqInputs(new Set(), 'custom')).resolves.toEqual({ ...baseConfig, stomp });
    expect(mockedAskYesNo).toHaveBeenCalledWith(expect.stringContaining('STOMP'), true, 'custom');
  });

  it('does not ask for STOMP ports when STOMP is disabled', async () => {
    mockedAskYesNo.mockResolvedValue(false);

    const config = await collectRabbitmqInputs(new Set(), 'custom');
    expect(config.stomp).toBeUndefined();
    expect(mockedAskHostPort).toHaveBeenCalledTimes(2);
  });
});

describe('writeRabbitmqFiles', () => {
  const directory = path.join('/tmp/ContainerData/docker-compose', 'rabbitmq');

  it('writes the plugin file and the compose file when STOMP is enabled', async () => {
    await writeRabbitmqFiles({ ...baseConfig, stomp }, paths);
    expect(mockedWriteFile.mock.calls.map((call) => call[0])).toEqual([
      path.join(directory, 'enabled_plugins'),
      path.join(directory, 'docker-compose.yml'),
    ]);
  });

  it('writes only the compose file when STOMP is disabled', async () => {
    await writeRabbitmqFiles(baseConfig, paths);
    expect(mockedWriteFile.mock.calls.map((call) => call[0])).toEqual([path.join(directory, 'docker-compose.yml')]);
  });
});

describe('writeRabbitmqFiles result', () => {
  it.each([true, false])('reports whether the compose file was written (%s)', async (written) => {
    mockedWriteFile.mockImplementation(async (file) => (file.endsWith('docker-compose.yml') ? written : !written));
    await expect(writeRabbitmqFiles({ ...baseConfig, stomp }, paths)).resolves.toBe(written);
  });
});
