import { describe, it, expect } from 'vitest';
import {
  renderRabbitmqCompose,
  renderRabbitmqEnabledPlugins,
} from '../../src/commands/docker-db/templates/rabbitmq.js';

describe('renderRabbitmqCompose', () => {
  const baseConfig = {
    user: 'root',
    password: 'rabbitmq_password',
    amqpPort: 5672,
    managementPort: 15672,
    imageName: 'rabbitmq:3.13-management-alpine',
    containerName: 'my-rabbit',
  };

  it('persists data and pins the hostname regardless of the container name', () => {
    const compose = renderRabbitmqCompose(baseConfig);
    expect(compose).toContain('container_name: my-rabbit');
    expect(compose).toContain('hostname: rabbitmq\n');
    expect(compose).toContain('- ../../volumes/rabbitmq:/var/lib/rabbitmq');
  });

  it('exposes only AMQP and management when STOMP is disabled', () => {
    const compose = renderRabbitmqCompose({ ...baseConfig, amqpPort: 5673, managementPort: 15673 });
    expect(compose).toContain('- "5673:5672"');
    expect(compose).toContain('- "15673:15672"');
    expect(compose).not.toContain('61613');
    expect(compose).not.toContain('15674');
    expect(compose).not.toContain('enabled_plugins');
  });

  it('exposes STOMP ports and mounts the plugin file when STOMP is enabled', () => {
    const compose = renderRabbitmqCompose({ ...baseConfig, stomp: { stompPort: 61614, webStompPort: 15675 } });
    expect(compose).toContain('- "61614:61613"');
    expect(compose).toContain('- "15675:15674"');
    expect(compose).toContain('- ./enabled_plugins:/etc/rabbitmq/enabled_plugins:ro');
  });

  it('escapes quotes and dollar signs in the password', () => {
    const compose = renderRabbitmqCompose({ ...baseConfig, password: "a$b'c" });
    expect(compose).toContain("RABBITMQ_DEFAULT_PASS: 'a$$b''c'");
  });
});

describe('renderRabbitmqEnabledPlugins', () => {
  it('enables management, STOMP and Web-STOMP', () => {
    expect(renderRabbitmqEnabledPlugins()).toBe('[rabbitmq_management, rabbitmq_stomp, rabbitmq_web_stomp].\n');
  });
});
