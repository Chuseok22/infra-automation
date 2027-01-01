import path from 'node:path';
import { writePostgresFiles, maybeCreatePostgresExtensions } from './postgres.js';
import { writeMongoCompose } from './mongodb.js';
import { writeRedisCompose } from './redis.js';
import { writeRabbitmqFiles } from './rabbitmq.js';
import { runWizard } from './wizard.js';
import { detectDockerCompose, runComposeUp } from '../../lib/docker.js';
import { ensureDirectories } from '../../lib/fs-utils.js';
import { logger } from '../../lib/logger.js';
import type {
  ComposeCommand,
  InstallPaths,
  MongoConfig,
  PostgresConfig,
  RabbitmqConfig,
  RedisConfig,
  ServiceName,
} from '../../lib/types.js';

export async function runDockerDbCommand(): Promise<void> {
  logger.section('Docker DB 자동 세팅');

  const composeCommand = detectDockerCompose();
  const plan = await runWizard();
  if (!plan) {
    logger.info('취소되었습니다. 생성된 파일은 없습니다.');
    return;
  }

  const { paths, selection, postgresConfig, mongoConfig, redisConfig, rabbitmqConfig } = plan;
  const keptServices = new Set<ServiceName>();

  logger.section('파일 생성');
  ensureDirectories(selection, paths);
  if (postgresConfig && !(await writePostgresFiles(postgresConfig, paths))) {
    keptServices.add('postgres');
  }
  if (mongoConfig && !(await writeMongoCompose(mongoConfig, paths))) {
    keptServices.add('mongodb');
  }
  if (redisConfig && !(await writeRedisCompose(redisConfig, paths))) {
    keptServices.add('redis');
  }
  if (rabbitmqConfig && !(await writeRabbitmqFiles(rabbitmqConfig, paths))) {
    keptServices.add('rabbitmq');
  }

  if (plan.runContainers) {
    for (const serviceName of Object.keys(selection) as ServiceName[]) {
      if (selection[serviceName]) {
        // PostgreSQL만 Dockerfile 빌드가 필요하다.
        runComposeUp(composeCommand, path.join(paths.composeRoot, serviceName), serviceName === 'postgres');
      }
    }
    if (postgresConfig && !keptServices.has('postgres')) {
      await maybeCreatePostgresExtensions(postgresConfig);
    }
  }

  printSummary({
    paths,
    postgresConfig: keptServices.has('postgres') ? undefined : postgresConfig,
    mongoConfig: keptServices.has('mongodb') ? undefined : mongoConfig,
    redisConfig: keptServices.has('redis') ? undefined : redisConfig,
    rabbitmqConfig: keptServices.has('rabbitmq') ? undefined : rabbitmqConfig,
    keptServices: [...keptServices],
    composeCommand,
  });
}

interface SummaryInput {
  paths: InstallPaths;
  postgresConfig?: PostgresConfig;
  mongoConfig?: MongoConfig;
  redisConfig?: RedisConfig;
  rabbitmqConfig?: RabbitmqConfig;
  keptServices?: ServiceName[];
  composeCommand: ComposeCommand;
}

export function printSummary(input: SummaryInput): void {
  logger.section('완료');
  logger.info(`생성 위치: ${input.paths.root}`);

  if (input.postgresConfig) {
    const config = input.postgresConfig;
    logger.info('');
    logger.info('PostgreSQL');
    logger.info(`- compose: ${path.join(input.paths.composeRoot, 'postgres', 'docker-compose.yml')}`);
    logger.info(`- Dockerfile: ${path.join(input.paths.composeRoot, 'postgres', 'Dockerfile')}`);
    logger.info(`- volume: ${path.join(input.paths.volumeRoot, 'postgres')}`);
    logger.info('- host: localhost');
    logger.info(`- port: ${config.hostPort}`);
    logger.info(`- database: ${config.database}`);
    logger.info(`- username: ${config.user}`);
  }

  if (input.mongoConfig) {
    const config = input.mongoConfig;
    logger.info('');
    logger.info('MongoDB');
    logger.info(`- compose: ${path.join(input.paths.composeRoot, 'mongodb', 'docker-compose.yml')}`);
    logger.info(`- volume db: ${path.join(input.paths.volumeRoot, 'mongodb', 'db')}`);
    logger.info(`- volume configdb: ${path.join(input.paths.volumeRoot, 'mongodb', 'configdb')}`);
    logger.info('- host: localhost');
    logger.info(`- port: ${config.hostPort}`);
    logger.info(`- username: ${config.rootUsername}`);
    logger.info('- authSource: admin');
  }

  if (input.redisConfig) {
    const config = input.redisConfig;
    logger.info('');
    logger.info('Redis');
    logger.info(`- compose: ${path.join(input.paths.composeRoot, 'redis', 'docker-compose.yml')}`);
    logger.info(`- volume: ${path.join(input.paths.volumeRoot, 'redis')}`);
    logger.info(`- bind: ${config.bindMode === 'external' ? '0.0.0.0' : '127.0.0.1'}`);
    logger.info(`- port: ${config.hostPort}`);
  }

  if (input.rabbitmqConfig) {
    const config = input.rabbitmqConfig;
    logger.info('');
    logger.info('RabbitMQ');
    logger.info(`- compose: ${path.join(input.paths.composeRoot, 'rabbitmq', 'docker-compose.yml')}`);
    logger.info(`- volume: ${path.join(input.paths.volumeRoot, 'rabbitmq')}`);
    logger.info('- host: localhost');
    logger.info(`- AMQP port: ${config.amqpPort}`);
    logger.info(`- 관리 UI: http://localhost:${config.managementPort}`);
    if (config.stomp) {
      logger.info(`- STOMP port: ${config.stomp.stompPort}`);
      logger.info(`- Web-STOMP port: ${config.stomp.webStompPort}`);
    }
    logger.info(`- username: ${config.user}`);
  }

  for (const serviceName of input.keptServices ?? []) {
    logger.info('');
    logger.info(`${serviceName}: 기존 docker-compose.yml을 유지했습니다. 이번에 입력한 값은 적용되지 않았습니다.`);
    logger.info(`- compose: ${path.join(input.paths.composeRoot, serviceName, 'docker-compose.yml')}`);
  }

  logger.info('');
  logger.info(`Docker Compose 명령어: ${input.composeCommand.join(' ')}`);
}
