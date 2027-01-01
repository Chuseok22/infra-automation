import { describe, it, expect, vi, afterEach } from 'vitest';

vi.mock('../../src/lib/fs-utils.js', () => ({
  ensureDirectories: vi.fn(),
}));

import { printSummary } from '../../src/commands/docker-db/index.js';

const paths = {
  root: '/tmp/ContainerData',
  composeRoot: '/tmp/ContainerData/docker-compose',
  volumeRoot: '/tmp/ContainerData/volumes',
};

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
      paths, composeCommand: ['docker', 'compose'],
    });

    const output = spy.mock.calls.map((call) => call[0]).join('');

    expect(output).not.toContain('PostgreSQL');
    expect(output).not.toContain('MongoDB');
    expect(output).toContain('Redis');
    expect(output).toContain('6379');
  });

  it('prints RabbitMQ ports, and STOMP ports only when STOMP is enabled', () => {
    const spy = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    const rabbitmqConfig = {
      user: 'root',
      password: 'rabbitmq_password',
      amqpPort: 5672,
      managementPort: 15672,
      imageName: 'rabbitmq:3.13-management-alpine',
      containerName: 'rabbitmq',
    };

    printSummary({ rabbitmqConfig, paths, composeCommand: ['docker', 'compose'] });
    const withoutStomp = spy.mock.calls.map((call) => call[0]).join('');
    expect(withoutStomp).toContain('RabbitMQ');
    expect(withoutStomp).toContain('5672');
    expect(withoutStomp).toContain('http://localhost:15672');
    expect(withoutStomp).not.toContain('STOMP');

    spy.mockClear();
    printSummary({
      rabbitmqConfig: { ...rabbitmqConfig, stomp: { stompPort: 61613, webStompPort: 15674 } },
      paths, composeCommand: ['docker', 'compose'],
    });
    const withStomp = spy.mock.calls.map((call) => call[0]).join('');
    expect(withStomp).toContain('61613');
    expect(withStomp).toContain('15674');
  });
});
