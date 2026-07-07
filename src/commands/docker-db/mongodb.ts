import path from 'node:path';
import { askIdentifier, askRequiredText, askHostPort, askImageName, askContainerName } from './prompts.js';
import { renderMongoCompose } from './templates/mongodb.js';
import { writeFileWithConfirmation, DOCKER_COMPOSE_ROOT } from '../../lib/fs-utils.js';
import { logger } from '../../lib/logger.js';
import type { MongoConfig } from '../../lib/types.js';

export async function collectMongoInputs(selectedPorts: Set<number>): Promise<MongoConfig> {
  logger.section('MongoDB 설정');

  const rootUsername = await askIdentifier('MongoDB root username', 'root');
  const rootPassword = await askRequiredText('MongoDB root password', 'mongodb_password');
  const hostPort = await askHostPort('MongoDB host port', '27017', selectedPorts);
  const imageName = await askImageName('MongoDB image name', 'mongo:8.0');
  const containerName = await askContainerName('MongoDB container name', 'mongodb');

  return { rootUsername, rootPassword, hostPort, imageName, containerName };
}

export async function writeMongoCompose(config: MongoConfig): Promise<void> {
  const composePath = path.join(DOCKER_COMPOSE_ROOT, 'mongodb', 'docker-compose.yml');
  await writeFileWithConfirmation(composePath, renderMongoCompose(config));
}
