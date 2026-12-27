import path from 'node:path';
import { askIdentifier, askRequiredText, askHostPort, askImageName, askContainerName, askYesNo } from './prompts.js';
import { renderRabbitmqCompose, renderRabbitmqEnabledPlugins } from './templates/rabbitmq.js';
import { writeFileWithConfirmation, DOCKER_COMPOSE_ROOT } from '../../lib/fs-utils.js';
import { logger } from '../../lib/logger.js';
import type { RabbitmqConfig, RabbitmqStompConfig } from '../../lib/types.js';

export async function collectRabbitmqInputs(selectedPorts: Set<number>): Promise<RabbitmqConfig> {
  logger.section('RabbitMQ 설정');

  const user = await askIdentifier('RabbitMQ username', 'root');
  const password = await askRequiredText('RabbitMQ password', 'rabbitmq_password');
  const amqpPort = await askHostPort('RabbitMQ AMQP host port', '5672', selectedPorts);
  const managementPort = await askHostPort('RabbitMQ 관리 UI host port', '15672', selectedPorts);
  const useStomp = await askYesNo('RabbitMQ STOMP/Web-STOMP를 사용할까요?', true);
  const stomp = useStomp ? await collectStompPorts(selectedPorts) : undefined;
  const imageName = await askImageName('RabbitMQ image name', 'rabbitmq:3.13-management-alpine');
  const containerName = await askContainerName('RabbitMQ container name', 'rabbitmq');

  return { user, password, amqpPort, managementPort, stomp, imageName, containerName };
}

async function collectStompPorts(selectedPorts: Set<number>): Promise<RabbitmqStompConfig> {
  const stompPort = await askHostPort('RabbitMQ STOMP host port', '61613', selectedPorts);
  const webStompPort = await askHostPort('RabbitMQ Web-STOMP host port', '15674', selectedPorts);
  return { stompPort, webStompPort };
}

// compose 파일을 새로 썼으면 true, 사용자가 덮어쓰기를 거부해 기존 파일을 유지했으면 false
export async function writeRabbitmqFiles(config: RabbitmqConfig): Promise<boolean> {
  const directory = path.join(DOCKER_COMPOSE_ROOT, 'rabbitmq');

  if (config.stomp) {
    await writeFileWithConfirmation(path.join(directory, 'enabled_plugins'), renderRabbitmqEnabledPlugins());
  }
  return writeFileWithConfirmation(path.join(directory, 'docker-compose.yml'), renderRabbitmqCompose(config));
}
