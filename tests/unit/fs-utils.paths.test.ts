import { describe, it, expect, vi, beforeEach } from 'vitest';
import path from 'node:path';

vi.mock('node:fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs')>();
  return { ...actual, mkdirSync: vi.fn() };
});

import { mkdirSync } from 'node:fs';
import { ensureDirectories } from '../../src/lib/fs-utils.js';

const paths = {
  root: '/tmp/ContainerData',
  composeRoot: '/tmp/ContainerData/docker-compose',
  volumeRoot: '/tmp/ContainerData/volumes',
};
const mockedMkdirSync = vi.mocked(mkdirSync);

beforeEach(() => {
  mockedMkdirSync.mockReset();
});

describe('ensureDirectories', () => {
  it('creates only postgres directories when only postgres is selected', () => {
    ensureDirectories({ postgres: true, mongodb: false, redis: false, rabbitmq: false }, paths);

    expect(mockedMkdirSync).toHaveBeenCalledWith(path.join(paths.composeRoot, 'postgres'), { recursive: true });
    expect(mockedMkdirSync).toHaveBeenCalledWith(path.join(paths.volumeRoot, 'postgres'), { recursive: true });
    expect(mockedMkdirSync).not.toHaveBeenCalledWith(path.join(paths.composeRoot, 'mongodb'), { recursive: true });
  });

  it('creates mongodb db and configdb directories when mongodb is selected', () => {
    ensureDirectories({ postgres: false, mongodb: true, redis: false, rabbitmq: false }, paths);

    expect(mockedMkdirSync).toHaveBeenCalledWith(path.join(paths.volumeRoot, 'mongodb', 'db'), { recursive: true });
    expect(mockedMkdirSync).toHaveBeenCalledWith(path.join(paths.volumeRoot, 'mongodb', 'configdb'), { recursive: true });
  });

  it('creates redis directories when redis is selected', () => {
    ensureDirectories({ postgres: false, mongodb: false, redis: true, rabbitmq: false }, paths);

    expect(mockedMkdirSync).toHaveBeenCalledWith(path.join(paths.composeRoot, 'redis'), { recursive: true });
    expect(mockedMkdirSync).toHaveBeenCalledWith(path.join(paths.volumeRoot, 'redis'), { recursive: true });
  });

  it('creates rabbitmq directories when rabbitmq is selected', () => {
    ensureDirectories({ postgres: false, mongodb: false, redis: false, rabbitmq: true }, paths);

    expect(mockedMkdirSync).toHaveBeenCalledWith(path.join(paths.composeRoot, 'rabbitmq'), { recursive: true });
    expect(mockedMkdirSync).toHaveBeenCalledWith(path.join(paths.volumeRoot, 'rabbitmq'), { recursive: true });
  });
});
