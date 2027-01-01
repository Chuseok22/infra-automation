import { describe, it, expect, vi, beforeEach } from 'vitest';
import path from 'node:path';

vi.mock('../../src/commands/docker-db/prompts.js', () => ({
  askIdentifier: vi.fn(),
  askRequiredText: vi.fn(),
  askHostPort: vi.fn(),
  askImageName: vi.fn(),
  askContainerName: vi.fn(),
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
} from '../../src/commands/docker-db/prompts.js';
import { writeFileWithConfirmation } from '../../src/lib/fs-utils.js';
import { collectMongoInputs, writeMongoCompose } from '../../src/commands/docker-db/mongodb.js';

const mockedAskIdentifier = vi.mocked(askIdentifier);
const mockedAskRequiredText = vi.mocked(askRequiredText);
const mockedAskHostPort = vi.mocked(askHostPort);
const mockedAskImageName = vi.mocked(askImageName);
const mockedAskContainerName = vi.mocked(askContainerName);
const mockedWriteFile = vi.mocked(writeFileWithConfirmation);

const paths = {
  root: '/tmp/ContainerData',
  composeRoot: '/tmp/ContainerData/docker-compose',
  volumeRoot: '/tmp/ContainerData/volumes',
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe('collectMongoInputs', () => {
  it('collects every field using the shared prompt helpers', async () => {
    mockedAskIdentifier.mockResolvedValueOnce('root');
    mockedAskRequiredText.mockResolvedValueOnce('mongodb_password');
    mockedAskHostPort.mockResolvedValueOnce(27017);
    mockedAskImageName.mockResolvedValueOnce('mongo:8.0');
    mockedAskContainerName.mockResolvedValueOnce('mongodb');

    await expect(collectMongoInputs(new Set(), 'custom')).resolves.toEqual({
      rootUsername: 'root',
      rootPassword: 'mongodb_password',
      hostPort: 27017,
      imageName: 'mongo:8.0',
      containerName: 'mongodb',
    });
  });
});

describe('writeMongoCompose', () => {
  it('writes the compose file under the mongodb directory', async () => {
    mockedWriteFile.mockResolvedValue(true);

    await writeMongoCompose({
      rootUsername: 'root',
      rootPassword: 'mongodb_password',
      hostPort: 27017,
      imageName: 'mongo:8.0',
      containerName: 'mongodb',
    }, paths);

    expect(mockedWriteFile).toHaveBeenCalledTimes(1);
    expect(mockedWriteFile.mock.calls[0][0]).toContain(`${path.sep}mongodb${path.sep}docker-compose.yml`);
  });
});

describe('writeMongoCompose result', () => {
  it.each([true, false])('reports whether the compose file was written (%s)', async (written) => {
    mockedWriteFile.mockImplementation(async (file) => (file.endsWith('docker-compose.yml') ? written : !written));
    await expect(writeMongoCompose({ rootUsername: 'root', rootPassword: 'p', hostPort: 27017, imageName: 'i', containerName: 'c' }, paths)).resolves.toBe(written);
  });
});
