import path from 'node:path';
import { askIdentifier, askRequiredText, askHostPort, askImageName, askContainerName } from './prompts.js';
import { renderMongoCompose } from './templates/mongodb.js';
import { writeFileWithConfirmation } from '../../lib/fs-utils.js';
import { logger } from '../../lib/logger.js';
import type { InstallPaths, MongoConfig, SetupMode } from '../../lib/types.js';

export async function collectMongoInputs(selectedPorts: Set<number>, mode: SetupMode): Promise<MongoConfig> {
  logger.section('MongoDB 설정');

  const rootUsername = await askIdentifier('MongoDB root username', 'root', mode);
  const rootPassword = await askRequiredText('MongoDB root password', 'mongodb_password');
  const hostPort = await askHostPort('MongoDB host port', '27017', selectedPorts, mode);
  const imageName = await askImageName('MongoDB image name', 'mongo:8.0', mode);
  const containerName = await askContainerName('MongoDB container name', 'mongodb', mode);

  return { rootUsername, rootPassword, hostPort, imageName, containerName };
}

// compose 파일을 새로 썼으면 true, 사용자가 덮어쓰기를 거부해 기존 파일을 유지했으면 false
export async function writeMongoCompose(config: MongoConfig, paths: InstallPaths): Promise<boolean> {
  const composePath = path.join(paths.composeRoot, 'mongodb', 'docker-compose.yml');
  return writeFileWithConfirmation(composePath, renderMongoCompose(config));
}
