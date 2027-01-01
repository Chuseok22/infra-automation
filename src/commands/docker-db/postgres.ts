import path from 'node:path';
import { askIdentifier, askRequiredText, askHostPort, askImageName, askContainerName, askYesNo } from './prompts.js';
import { renderPostgresDockerfile, renderPostgresCompose } from './templates/postgres.js';
import { writeFileWithConfirmation } from '../../lib/fs-utils.js';
import { waitForContainerHealthy, createPostgresExtension } from '../../lib/docker.js';
import { isValidExtensionName } from '../../lib/validators.js';
import { logger } from '../../lib/logger.js';
import type { InstallPaths, PostgresConfig, SetupMode } from '../../lib/types.js';

export async function collectPostgresInputs(selectedPorts: Set<number>, mode: SetupMode): Promise<PostgresConfig> {
  logger.section('PostgreSQL 설정');

  const user = await askIdentifier('PostgreSQL username', 'root', mode);
  const password = await askRequiredText('PostgreSQL password', 'postgres_password');
  const database = await askIdentifier('PostgreSQL database', 'postgres', mode);
  const hostPort = await askHostPort('PostgreSQL host port', '5432', selectedPorts, mode);
  const imageName = await askImageName('PostgreSQL image name', 'postgres-chuseok22:17-pgvector-postgis', mode);
  const containerName = await askContainerName('PostgreSQL container name', 'postgres', mode);

  return { user, password, database, hostPort, imageName, containerName };
}

// compose 파일을 새로 썼으면 true, 사용자가 덮어쓰기를 거부해 기존 파일을 유지했으면 false
export async function writePostgresFiles(config: PostgresConfig, paths: InstallPaths): Promise<boolean> {
  const dockerfilePath = path.join(paths.composeRoot, 'postgres', 'Dockerfile');
  await writeFileWithConfirmation(dockerfilePath, renderPostgresDockerfile());

  const composePath = path.join(paths.composeRoot, 'postgres', 'docker-compose.yml');
  return writeFileWithConfirmation(composePath, renderPostgresCompose(config));
}

export async function maybeCreatePostgresExtensions(config: PostgresConfig): Promise<void> {
  logger.section('PostgreSQL extension 생성');

  const shouldCreate = await askYesNo('기본 DB에 PostgreSQL extension을 생성할까요?', false);
  if (!shouldCreate) {
    logger.info('PostgreSQL extension 생성을 건너뜁니다.');
    return;
  }

  const rawList = await askRequiredText('생성할 extension 목록(comma 구분)', 'vector,postgis');
  const extensionNames = rawList.replace(/\s+/g, '').split(',').filter(Boolean);

  if (extensionNames.length === 0) {
    logger.info('extension 목록이 비어 있어 생성을 건너뜁니다.');
    return;
  }

  await waitForContainerHealthy(config.containerName);

  for (const extensionName of extensionNames) {
    if (!isValidExtensionName(extensionName)) {
      logger.warn(`유효하지 않은 extension 이름이라 건너뜁니다: ${extensionName}`);
      continue;
    }
    logger.info(`CREATE EXTENSION: ${extensionName}`);
    createPostgresExtension(config.containerName, config.user, config.database, config.password, extensionName);
  }
}
