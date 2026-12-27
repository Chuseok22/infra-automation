import path from 'node:path';
import { askRequiredText, askHostPort, askImageName, askContainerName, askYesNo } from './prompts.js';
import { renderRedisCompose } from './templates/redis.js';
import { writeFileWithConfirmation, DOCKER_COMPOSE_ROOT } from '../../lib/fs-utils.js';
import { logger } from '../../lib/logger.js';
import type { RedisConfig } from '../../lib/types.js';

export async function collectRedisInputs(selectedPorts: Set<number>): Promise<RedisConfig> {
  logger.section('Redis 설정');

  const password = await askRequiredText('Redis password', 'redis_password');
  const hostPort = await askHostPort('Redis host port', '6379', selectedPorts);
  const imageName = await askImageName('Redis image name', 'redis:8.0-alpine');
  const containerName = await askContainerName('Redis container name', 'redis');
  const allowExternal = await askYesNo('Redis 외부 접근을 허용할까요? localhost only가 기본값입니다.', false);
  const aofEnabled = await askYesNo('Redis AOF 영속성을 활성화할까요?', true);

  return {
    password,
    hostPort,
    imageName,
    containerName,
    bindMode: allowExternal ? 'external' : 'local',
    aofEnabled,
  };
}

// compose 파일을 새로 썼으면 true, 사용자가 덮어쓰기를 거부해 기존 파일을 유지했으면 false
export async function writeRedisCompose(config: RedisConfig): Promise<boolean> {
  const composePath = path.join(DOCKER_COMPOSE_ROOT, 'redis', 'docker-compose.yml');
  return writeFileWithConfirmation(composePath, renderRedisCompose(config));
}
