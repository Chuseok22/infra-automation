import { describe, it, expect, vi, beforeEach } from 'vitest';
import path from 'node:path';

vi.mock('../../src/commands/docker-db/prompts.js', () => ({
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
  askRequiredText,
  askHostPort,
  askImageName,
  askContainerName,
  askYesNo,
} from '../../src/commands/docker-db/prompts.js';
import { writeFileWithConfirmation } from '../../src/lib/fs-utils.js';
import { collectRedisInputs, writeRedisCompose } from '../../src/commands/docker-db/redis.js';

const mockedAskRequiredText = vi.mocked(askRequiredText);
const mockedAskHostPort = vi.mocked(askHostPort);
const mockedAskImageName = vi.mocked(askImageName);
const mockedAskContainerName = vi.mocked(askContainerName);
const mockedAskYesNo = vi.mocked(askYesNo);
const mockedWriteFile = vi.mocked(writeFileWithConfirmation);

const paths = {
  root: '/tmp/ContainerData',
  composeRoot: '/tmp/ContainerData/docker-compose',
  volumeRoot: '/tmp/ContainerData/volumes',
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe('collectRedisInputs', () => {
  it('maps yes/no answers to bindMode and aofEnabled', async () => {
    mockedAskRequiredText.mockResolvedValueOnce('redis_password');
    mockedAskHostPort.mockResolvedValueOnce(6379);
    mockedAskImageName.mockResolvedValueOnce('redis:8.0-alpine');
    mockedAskContainerName.mockResolvedValueOnce('redis');
    mockedAskYesNo.mockResolvedValueOnce(false).mockResolvedValueOnce(true);

    await expect(collectRedisInputs(new Set(), 'custom')).resolves.toEqual({
      password: 'redis_password',
      hostPort: 6379,
      imageName: 'redis:8.0-alpine',
      containerName: 'redis',
      bindMode: 'local',
      aofEnabled: true,
    });
  });

  it('sets bindMode to external when the user allows outside access', async () => {
    mockedAskRequiredText.mockResolvedValueOnce('redis_password');
    mockedAskHostPort.mockResolvedValueOnce(6379);
    mockedAskImageName.mockResolvedValueOnce('redis:8.0-alpine');
    mockedAskContainerName.mockResolvedValueOnce('redis');
    mockedAskYesNo.mockResolvedValueOnce(true).mockResolvedValueOnce(false);

    const config = await collectRedisInputs(new Set(), 'custom');
    expect(config.bindMode).toBe('external');
    expect(config.aofEnabled).toBe(false);
  });
});

describe('writeRedisCompose', () => {
  it('writes the compose file under the redis directory', async () => {
    mockedWriteFile.mockResolvedValue(true);

    await writeRedisCompose({
      password: 'redis_password',
      hostPort: 6379,
      imageName: 'redis:8.0-alpine',
      containerName: 'redis',
      bindMode: 'local',
      aofEnabled: true,
    }, paths);

    expect(mockedWriteFile).toHaveBeenCalledTimes(1);
    expect(mockedWriteFile.mock.calls[0][0]).toContain(`${path.sep}redis${path.sep}docker-compose.yml`);
  });
});

describe('writeRedisCompose result', () => {
  it.each([true, false])('reports whether the compose file was written (%s)', async (written) => {
    mockedWriteFile.mockImplementation(async (file) => (file.endsWith('docker-compose.yml') ? written : !written));
    await expect(writeRedisCompose({ password: 'p', hostPort: 6379, imageName: 'i', containerName: 'c', bindMode: 'local', aofEnabled: true }, paths)).resolves.toBe(written);
  });
});
