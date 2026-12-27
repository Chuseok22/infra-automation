// src/commands/docker-db/templates/rabbitmq.ts
import { composeEnvValue } from '../../../lib/yaml.js';
import type { RabbitmqConfig } from '../../../lib/types.js';

export function renderRabbitmqEnabledPlugins(): string {
  return '[rabbitmq_management, rabbitmq_stomp, rabbitmq_web_stomp].\n';
}

export function renderRabbitmqCompose(config: RabbitmqConfig): string {
  const stompPorts = config.stomp
    ? `
      - "${config.stomp.stompPort}:61613"
      - "${config.stomp.webStompPort}:15674"`
    : '';
  const pluginsMount = config.stomp
    ? `
      - ./enabled_plugins:/etc/rabbitmq/enabled_plugins:ro`
    : '';

  // RabbitMQ 데이터 폴더 이름은 rabbit@<hostname>이다. hostname을 고정하지 않으면
  // 컨테이너를 재생성할 때마다 새 폴더를 사용해 기존 큐와 메시지가 보이지 않는다.
  return `services:
  rabbitmq:
    image: ${config.imageName}
    container_name: ${config.containerName}
    hostname: rabbitmq
    restart: unless-stopped

    environment:
      TZ: Asia/Seoul
      RABBITMQ_DEFAULT_USER: ${composeEnvValue(config.user)}
      RABBITMQ_DEFAULT_PASS: ${composeEnvValue(config.password)}

    ports:
      - "${config.amqpPort}:5672"
      - "${config.managementPort}:15672"${stompPorts}

    volumes:
      - ../../volumes/rabbitmq:/var/lib/rabbitmq${pluginsMount}

    healthcheck:
      test: ["CMD", "rabbitmq-diagnostics", "-q", "check_port_connectivity"]
      interval: 30s
      timeout: 10s
      retries: 5
      start_period: 30s
`;
}
