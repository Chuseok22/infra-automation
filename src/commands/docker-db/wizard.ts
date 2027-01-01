import {
  SERVICE_LABELS,
  askFinalAction,
  askInstallRoot,
  askSetupMode,
  selectServices,
} from './prompts.js';
import { collectPostgresInputs } from './postgres.js';
import { collectMongoInputs } from './mongodb.js';
import { collectRedisInputs } from './redis.js';
import { collectRabbitmqInputs } from './rabbitmq.js';
import { findInstalledContainers } from '../../lib/docker.js';
import { CliError } from '../../lib/errors.js';
import { resolveInstallPaths } from '../../lib/install-root.js';
import { logger } from '../../lib/logger.js';
import type {
  DbSelection,
  InstallPaths,
  MongoConfig,
  PostgresConfig,
  RabbitmqConfig,
  RedisConfig,
  ServiceName,
} from '../../lib/types.js';

interface WizardInputs {
  paths: InstallPaths;
  selection: DbSelection;
  postgresConfig?: PostgresConfig;
  mongoConfig?: MongoConfig;
  redisConfig?: RedisConfig;
  rabbitmqConfig?: RabbitmqConfig;
}

export interface InstallPlan extends WizardInputs {
  runContainers: boolean;
}

// 입력만 모으고 파일이나 컨테이너는 건드리지 않는다. 사용자가 취소하면 undefined를 반환한다.
export async function runWizard(): Promise<InstallPlan | undefined> {
  const installed = findInstalledServices();

  for (;;) {
    const inputs = await collectInputs(installed);
    printReview(inputs);

    const action = await askFinalAction();
    if (action === 'cancel') {
      return undefined;
    }
    if (action !== 'restart') {
      return { ...inputs, runContainers: action === 'run' };
    }
  }
}

function findInstalledServices(): Set<ServiceName> {
  const serviceNames = Object.keys(SERVICE_LABELS) as ServiceName[];
  const found = serviceNames
    .map((serviceName) => ({ serviceName, containers: findInstalledContainers(serviceName) }))
    .filter(({ containers }) => containers.length > 0);

  if (found.length === serviceNames.length) {
    const details = found.flatMap(({ containers }) => containers.map((container) => `- ${container}`)).join('\n');
    throw new CliError(`모든 항목이 이미 설치되어 있습니다.\n${details}`);
  }
  return new Set(found.map(({ serviceName }) => serviceName));
}

async function collectInputs(installed: ReadonlySet<ServiceName>): Promise<WizardInputs> {
  const paths = resolveInstallPaths(await askInstallRoot());
  const selection = await selectServices(installed);
  const selectedPorts = new Set<number>();

  return {
    paths,
    selection,
    postgresConfig: selection.postgres
      ? await collectPostgresInputs(selectedPorts, await askSetupMode('postgres'))
      : undefined,
    mongoConfig: selection.mongodb
      ? await collectMongoInputs(selectedPorts, await askSetupMode('mongodb'))
      : undefined,
    redisConfig: selection.redis
      ? await collectRedisInputs(selectedPorts, await askSetupMode('redis'))
      : undefined,
    rabbitmqConfig: selection.rabbitmq
      ? await collectRabbitmqInputs(selectedPorts, await askSetupMode('rabbitmq'))
      : undefined,
  };
}

function printReview(inputs: WizardInputs): void {
  const { paths, postgresConfig, mongoConfig, redisConfig, rabbitmqConfig } = inputs;

  logger.section('최종 확인');
  logger.info(`설치 위치: ${paths.root}`);
  if (postgresConfig) {
    const { containerName, hostPort, user, database } = postgresConfig;
    logger.info(`PostgreSQL: 컨테이너 ${containerName} / 포트 ${hostPort} / 계정 ${user} / DB ${database}`);
  }
  if (mongoConfig) {
    const { containerName, hostPort, rootUsername } = mongoConfig;
    logger.info(`MongoDB: 컨테이너 ${containerName} / 포트 ${hostPort} / 계정 ${rootUsername}`);
  }
  if (redisConfig) {
    const { containerName, hostPort, bindMode, aofEnabled } = redisConfig;
    const access = bindMode === 'external' ? '외부 접근 허용' : '이 컴퓨터에서만 접근';
    logger.info(`Redis: 컨테이너 ${containerName} / 포트 ${hostPort} / ${access} / AOF ${aofEnabled ? '사용' : '안 함'}`);
  }
  if (rabbitmqConfig) {
    const { containerName, amqpPort, managementPort, stomp, user } = rabbitmqConfig;
    const stompPorts = stomp ? `, STOMP ${stomp.stompPort}, Web-STOMP ${stomp.webStompPort}` : '';
    logger.info(
      `RabbitMQ: 컨테이너 ${containerName} / AMQP ${amqpPort}, 관리 UI ${managementPort}${stompPorts} / 계정 ${user}`,
    );
  }
  logger.info('');
}
