import { describe, it, expect, vi, afterEach } from 'vitest';

vi.mock('../../src/lib/fs-utils.js', () => ({
  ensureDirectories: vi.fn(),
  CONTAINER_DATA_DIR: '/tmp/home/ContainerData',
  DOCKER_COMPOSE_ROOT: '/tmp/home/ContainerData/docker-compose',
  VOLUME_ROOT: '/tmp/home/ContainerData/volumes',
}));

import { printSummary } from '../../src/commands/docker-db/index.js';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('printSummary', () => {
  it('prints only Redis details when only redisConfig is provided', () => {
    const spy = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);

    printSummary({
      redisConfig: {
        password: 'redis_password',
        hostPort: 6379,
        imageName: 'redis:8.0-alpine',
        containerName: 'redis',
        bindMode: 'local',
        aofEnabled: true,
      },
      composeCommand: ['docker', 'compose'],
    });

    const output = spy.mock.calls.map((call) => call[0]).join('');

    expect(output).not.toContain('PostgreSQL');
    expect(output).not.toContain('MongoDB');
    expect(output).toContain('Redis');
    expect(output).toContain('6379');
  });
});
