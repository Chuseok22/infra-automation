import path from 'node:path';
import { selectDatabases, askYesNo } from './prompts.js';
import { collectPostgresInputs, writePostgresFiles, maybeCreatePostgresExtensions } from './postgres.js';
import { collectMongoInputs, writeMongoCompose } from './mongodb.js';
import { collectRedisInputs, writeRedisCompose } from './redis.js';
import { collectRabbitmqInputs, writeRabbitmqFiles } from './rabbitmq.js';
import { assertNoComposeConflicts, detectDockerCompose, runComposeUp } from '../../lib/docker.js';
import { ensureDirectories, CONTAINER_DATA_DIR, DOCKER_COMPOSE_ROOT, VOLUME_ROOT } from '../../lib/fs-utils.js';
import { logger } from '../../lib/logger.js';
import type { PostgresConfig, MongoConfig, RedisConfig, RabbitmqConfig, ComposeCommand } from '../../lib/types.js';

export async function runDockerDbCommand(): Promise<void> {
  logger.section('Docker DB 자동 세팅');

  const composeCommand = detectDockerCompose();

  logger.info(`설치 경로: ${CONTAINER_DATA_DIR}`);
  logger.info(`사용 Compose 명령어: ${composeCommand.join(' ')}`);

  const selection = await selectDatabases();
  const selectedServices = Object.entries(selection)
    .filter(([, selected]) => selected)
    .map(([serviceName]) => serviceName);
  assertNoComposeConflicts(selectedServices);

  ensureDirectories(selection);

  const selectedPorts = new Set<number>();
  const keptServices = new Set<string>();

  let postgresConfig: PostgresConfig | undefined;
  if (selection.postgres) {
    postgresConfig = await collectPostgresInputs(selectedPorts);
    if (!(await writePostgresFiles(postgresConfig))) {
      keptServices.add('postgres');
    }
  }

  let mongoConfig: MongoConfig | undefined;
  if (selection.mongodb) {
    mongoConfig = await collectMongoInputs(selectedPorts);
    if (!(await writeMongoCompose(mongoConfig))) {
      keptServices.add('mongodb');
    }
  }

  let redisConfig: RedisConfig | undefined;
  if (selection.redis) {
    redisConfig = await collectRedisInputs(selectedPorts);
    if (!(await writeRedisCompose(redisConfig))) {
      keptServices.add('redis');
    }
  }

  let rabbitmqConfig: RabbitmqConfig | undefined;
  if (selection.rabbitmq) {
    rabbitmqConfig = await collectRabbitmqInputs(selectedPorts);
    if (!(await writeRabbitmqFiles(rabbitmqConfig))) {
      keptServices.add('rabbitmq');
    }
  }

  const runContainers = await askYesNo('파일 생성 후 docker compose up -d까지 실행할까요?', true);

  if (runContainers) {
    if (postgresConfig) {
      runComposeUp(composeCommand, path.join(DOCKER_COMPOSE_ROOT, 'postgres'), true);
    }
    if (mongoConfig) {
      runComposeUp(composeCommand, path.join(DOCKER_COMPOSE_ROOT, 'mongodb'), false);
    }
    if (redisConfig) {
      runComposeUp(composeCommand, path.join(DOCKER_COMPOSE_ROOT, 'redis'), false);
    }
    if (rabbitmqConfig) {
      runComposeUp(composeCommand, path.join(DOCKER_COMPOSE_ROOT, 'rabbitmq'), false);
    }
    if (postgresConfig && !keptServices.has('postgres')) {
      await maybeCreatePostgresExtensions(postgresConfig);
    }
  } else {
    logger.info('컨테이너 자동 실행을 건너뜁니다.');
  }

  printSummary({
    postgresConfig: keptServices.has('postgres') ? undefined : postgresConfig,
    mongoConfig: keptServices.has('mongodb') ? undefined : mongoConfig,
    redisConfig: keptServices.has('redis') ? undefined : redisConfig,
    rabbitmqConfig: keptServices.has('rabbitmq') ? undefined : rabbitmqConfig,
    keptServices: [...keptServices],
    composeCommand,
  });
}

interface SummaryInput {
  postgresConfig?: PostgresConfig;
  mongoConfig?: MongoConfig;
  redisConfig?: RedisConfig;
  rabbitmqConfig?: RabbitmqConfig;
  keptServices?: string[];
  composeCommand: ComposeCommand;
}

export function printSummary(input: SummaryInput): void {
  logger.section('완료');
  logger.info(`생성 위치: ${CONTAINER_DATA_DIR}`);

  if (input.postgresConfig) {
    const config = input.postgresConfig;
    logger.info('');
    logger.info('PostgreSQL');
    logger.info(`- compose: ${path.join(DOCKER_COMPOSE_ROOT, 'postgres', 'docker-compose.yml')}`);
    logger.info(`- Dockerfile: ${path.join(DOCKER_COMPOSE_ROOT, 'postgres', 'Dockerfile')}`);
    logger.info(`- volume: ${path.join(VOLUME_ROOT, 'postgres')}`);
    logger.info('- host: localhost');
    logger.info(`- port: ${config.hostPort}`);
    logger.info(`- database: ${config.database}`);
    logger.info(`- username: ${config.user}`);
  }

  if (input.mongoConfig) {
    const config = input.mongoConfig;
    logger.info('');
    logger.info('MongoDB');
    logger.info(`- compose: ${path.join(DOCKER_COMPOSE_ROOT, 'mongodb', 'docker-compose.yml')}`);
    logger.info(`- volume db: ${path.join(VOLUME_ROOT, 'mongodb', 'db')}`);
    logger.info(`- volume configdb: ${path.join(VOLUME_ROOT, 'mongodb', 'configdb')}`);
    logger.info('- host: localhost');
    logger.info(`- port: ${config.hostPort}`);
    logger.info(`- username: ${config.rootUsername}`);
    logger.info('- authSource: admin');
  }

  if (input.redisConfig) {
    const config = input.redisConfig;
    logger.info('');
    logger.info('Redis');
    logger.info(`- compose: ${path.join(DOCKER_COMPOSE_ROOT, 'redis', 'docker-compose.yml')}`);
    logger.info(`- volume: ${path.join(VOLUME_ROOT, 'redis')}`);
    logger.info(`- bind: ${config.bindMode === 'external' ? '0.0.0.0' : '127.0.0.1'}`);
    logger.info(`- port: ${config.hostPort}`);
  }

  if (input.rabbitmqConfig) {
    const config = input.rabbitmqConfig;
    logger.info('');
    logger.info('RabbitMQ');
    logger.info(`- compose: ${path.join(DOCKER_COMPOSE_ROOT, 'rabbitmq', 'docker-compose.yml')}`);
    logger.info(`- volume: ${path.join(VOLUME_ROOT, 'rabbitmq')}`);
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
    logger.info(`- compose: ${path.join(DOCKER_COMPOSE_ROOT, serviceName, 'docker-compose.yml')}`);
  }

  logger.info('');
  logger.info(`Docker Compose 명령어: ${input.composeCommand.join(' ')}`);
}
