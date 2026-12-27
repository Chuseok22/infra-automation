import { describe, it, expect, vi, beforeEach } from 'vitest';
import path from 'node:path';

vi.mock('node:fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs')>();
  return { ...actual, mkdirSync: vi.fn() };
});

import { mkdirSync } from 'node:fs';
import { ensureDirectories, DOCKER_COMPOSE_ROOT, VOLUME_ROOT } from '../../src/lib/fs-utils.js';

const mockedMkdirSync = vi.mocked(mkdirSync);

beforeEach(() => {
  mockedMkdirSync.mockReset();
});

describe('ensureDirectories', () => {
  it('creates only postgres directories when only postgres is selected', () => {
    ensureDirectories({ postgres: true, mongodb: false, redis: false, rabbitmq: false });

    expect(mockedMkdirSync).toHaveBeenCalledWith(path.join(DOCKER_COMPOSE_ROOT, 'postgres'), { recursive: true });
    expect(mockedMkdirSync).toHaveBeenCalledWith(path.join(VOLUME_ROOT, 'postgres'), { recursive: true });
    expect(mockedMkdirSync).not.toHaveBeenCalledWith(path.join(DOCKER_COMPOSE_ROOT, 'mongodb'), { recursive: true });
  });

  it('creates mongodb db and configdb directories when mongodb is selected', () => {
    ensureDirectories({ postgres: false, mongodb: true, redis: false, rabbitmq: false });

    expect(mockedMkdirSync).toHaveBeenCalledWith(path.join(VOLUME_ROOT, 'mongodb', 'db'), { recursive: true });
    expect(mockedMkdirSync).toHaveBeenCalledWith(path.join(VOLUME_ROOT, 'mongodb', 'configdb'), { recursive: true });
  });

  it('creates redis directories when redis is selected', () => {
    ensureDirectories({ postgres: false, mongodb: false, redis: true, rabbitmq: false });

    expect(mockedMkdirSync).toHaveBeenCalledWith(path.join(DOCKER_COMPOSE_ROOT, 'redis'), { recursive: true });
    expect(mockedMkdirSync).toHaveBeenCalledWith(path.join(VOLUME_ROOT, 'redis'), { recursive: true });
  });

  it('creates rabbitmq directories when rabbitmq is selected', () => {
    ensureDirectories({ postgres: false, mongodb: false, redis: false, rabbitmq: true });

    expect(mockedMkdirSync).toHaveBeenCalledWith(path.join(DOCKER_COMPOSE_ROOT, 'rabbitmq'), { recursive: true });
    expect(mockedMkdirSync).toHaveBeenCalledWith(path.join(VOLUME_ROOT, 'rabbitmq'), { recursive: true });
  });
});
