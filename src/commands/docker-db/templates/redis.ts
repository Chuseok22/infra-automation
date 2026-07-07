// src/commands/docker-db/templates/redis.ts
import { yamlSingleQuote } from '../../../lib/yaml.js';
import type { RedisConfig } from '../../../lib/types.js';

export function renderRedisCompose(config: RedisConfig): string {
  const passwordYaml = yamlSingleQuote(config.password);
  const portMapping =
    config.bindMode === 'external' ? `${config.hostPort}:6379` : `127.0.0.1:${config.hostPort}:6379`;
  const appendonlyValue = config.aofEnabled ? 'yes' : 'no';

  return `services:
  redis:
    image: ${config.imageName}
    container_name: ${config.containerName}
    restart: unless-stopped

    environment:
      TZ: Asia/Seoul
      REDIS_PASSWORD: ${passwordYaml}

    command:
      - sh
      - -c
      - exec redis-server --requirepass "$\${REDIS_PASSWORD}" --appendonly ${appendonlyValue} --dir /data

    ports:
      - "${portMapping}"

    volumes:
      - ../../volumes/redis:/data

    healthcheck:
      test: ["CMD-SHELL", "REDISCLI_AUTH=\\"$\${REDIS_PASSWORD}\\" redis-cli ping | grep PONG"]
      interval: 10s
      timeout: 5s
      retries: 5
`;
}
