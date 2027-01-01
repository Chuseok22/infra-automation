import { describe, it, expect, vi, beforeEach } from 'vitest';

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

vi.mock('../../src/lib/docker.js', () => ({
  waitForContainerHealthy: vi.fn(),
  createPostgresExtension: vi.fn(),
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
import { waitForContainerHealthy, createPostgresExtension } from '../../src/lib/docker.js';
import {
  collectPostgresInputs,
  writePostgresFiles,
  maybeCreatePostgresExtensions,
} from '../../src/commands/docker-db/postgres.js';

const mockedAskIdentifier = vi.mocked(askIdentifier);
const mockedAskRequiredText = vi.mocked(askRequiredText);
const mockedAskHostPort = vi.mocked(askHostPort);
const mockedAskImageName = vi.mocked(askImageName);
const mockedAskContainerName = vi.mocked(askContainerName);
const mockedAskYesNo = vi.mocked(askYesNo);
const mockedWriteFile = vi.mocked(writeFileWithConfirmation);
const mockedWaitForHealthy = vi.mocked(waitForContainerHealthy);
const mockedCreateExtension = vi.mocked(createPostgresExtension);

const config = {
  user: 'root',
  password: 'postgres_password',
  database: 'postgres',
  hostPort: 5432,
  imageName: 'postgres-chuseok22:17-pgvector-postgis',
  containerName: 'postgres',
};

const paths = {
  root: '/tmp/ContainerData',
  composeRoot: '/tmp/ContainerData/docker-compose',
  volumeRoot: '/tmp/ContainerData/volumes',
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe('collectPostgresInputs', () => {
  it('collects every field using the shared prompt helpers', async () => {
    mockedAskIdentifier.mockResolvedValueOnce('root').mockResolvedValueOnce('postgres');
    mockedAskRequiredText.mockResolvedValueOnce('postgres_password');
    mockedAskHostPort.mockResolvedValueOnce(5432);
    mockedAskImageName.mockResolvedValueOnce('postgres-chuseok22:17-pgvector-postgis');
    mockedAskContainerName.mockResolvedValueOnce('postgres');

    await expect(collectPostgresInputs(new Set(), 'custom')).resolves.toEqual(config);
  });
});

describe('writePostgresFiles', () => {
  it('writes the Dockerfile and the compose file', async () => {
    mockedWriteFile.mockResolvedValue(true);

    await writePostgresFiles(config, paths);

    expect(mockedWriteFile).toHaveBeenCalledTimes(2);
    expect(mockedWriteFile.mock.calls[0][0]).toContain('Dockerfile');
    expect(mockedWriteFile.mock.calls[1][0]).toContain('docker-compose.yml');
  });
});

describe('maybeCreatePostgresExtensions', () => {
  it('does nothing when the user declines to create extensions', async () => {
    mockedAskYesNo.mockResolvedValueOnce(false);

    await maybeCreatePostgresExtensions(config);

    expect(mockedWaitForHealthy).not.toHaveBeenCalled();
    expect(mockedCreateExtension).not.toHaveBeenCalled();
  });

  it('creates every valid extension from the comma-separated list and skips invalid ones', async () => {
    mockedAskYesNo.mockResolvedValueOnce(true);
    mockedAskRequiredText.mockResolvedValueOnce('vector,1invalid,postgis');
    mockedWaitForHealthy.mockResolvedValue(undefined);

    await maybeCreatePostgresExtensions(config);

    expect(mockedWaitForHealthy).toHaveBeenCalledWith('postgres');
    expect(mockedCreateExtension).toHaveBeenCalledWith('postgres', 'root', 'postgres', 'postgres_password', 'vector');
    expect(mockedCreateExtension).toHaveBeenCalledWith('postgres', 'root', 'postgres', 'postgres_password', 'postgis');
    expect(mockedCreateExtension).not.toHaveBeenCalledWith(
      'postgres', 'root', 'postgres', 'postgres_password', '1invalid',
    );
  });

  it('skips extension creation when the list is empty', async () => {
    mockedAskYesNo.mockResolvedValueOnce(true);
    mockedAskRequiredText.mockResolvedValueOnce('   ');

    await maybeCreatePostgresExtensions(config);

    expect(mockedWaitForHealthy).not.toHaveBeenCalled();
    expect(mockedCreateExtension).not.toHaveBeenCalled();
  });
});

describe('writePostgresFiles result', () => {
  it.each([true, false])('reports whether the compose file was written (%s)', async (written) => {
    mockedWriteFile.mockImplementation(async (file) => (file.endsWith('docker-compose.yml') ? written : !written));
    await expect(writePostgresFiles({ user: 'root', password: 'p', database: 'postgres', hostPort: 5432, imageName: 'i', containerName: 'c' }, paths)).resolves.toBe(written);
  });
});
