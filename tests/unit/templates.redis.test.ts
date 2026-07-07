// tests/unit/templates.redis.test.ts
import { describe, it, expect } from 'vitest';
import { renderRedisCompose } from '../../src/commands/docker-db/templates/redis.js';

describe('renderRedisCompose', () => {
  const baseConfig = {
    password: 'redis_password',
    hostPort: 6379,
    imageName: 'redis:8.0-alpine',
    containerName: 'redis',
    bindMode: 'local' as const,
    aofEnabled: true,
  };

  it('binds to localhost only and enables AOF when requested', () => {
    const compose = renderRedisCompose(baseConfig);
    expect(compose).toContain('- "127.0.0.1:6379:6379"');
    expect(compose).toContain('--appendonly yes --dir /data');
    expect(compose).toContain('REDIS_PASSWORD: \'redis_password\'');
    expect(compose).toContain('REDISCLI_AUTH=\\"$\${REDIS_PASSWORD}\\" redis-cli ping | grep PONG');
  });

  it('binds to all interfaces and disables AOF when configured', () => {
    const compose = renderRedisCompose({ ...baseConfig, bindMode: 'external', aofEnabled: false });
    expect(compose).toContain('- "6379:6379"');
    expect(compose).toContain('--appendonly no --dir /data');
  });
});
