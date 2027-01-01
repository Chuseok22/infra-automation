import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { KEY, findFreePort, isDockerAvailable, runInteractiveCli } from './helpers.js';
import { detectDockerCompose, waitForContainerHealthy } from '../../src/lib/docker.js';

const PASSWORD = "p$ss'w#rd";
const TEST_TIMEOUT_MS = 240_000;

describe.runIf(isDockerAvailable())('docker-db rabbitmq end-to-end', () => {
  const containerName = `infra-automation-test-rabbitmq-${process.pid}`;
  let tmpHome: string;
  let composeDirectory: string;

  beforeAll(() => {
    tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'infra-automation-home-'));
    composeDirectory = path.join(tmpHome, 'custom root', 'docker-compose', 'rabbitmq');
  });

  afterAll(() => {
    spawnSync('docker', ['rm', '-f', containerName], { stdio: 'ignore' });
    spawnSync('docker', ['network', 'rm', `${containerName}_default`], { stdio: 'ignore' });
    try {
      fs.rmSync(tmpHome, { recursive: true, force: true });
    } catch (error) {
      // Linux에서는 컨테이너 사용자가 만든 파일을 호스트 사용자가 지우지 못할 수 있다.
      console.warn(`임시 홈 디렉터리 정리 실패(무시): ${tmpHome}`, error);
    }
  });

  // 프로젝트명을 지정하지 않으면 폴더명(rabbitmq)이 쓰여 같은 이름의 실제 스택을 건드릴 수 있다.
  const composeEnv = { ...process.env, COMPOSE_PROJECT_NAME: containerName };

  function compose(...args: string[]): void {
    const [command, ...baseArgs] = detectDockerCompose();
    const result = spawnSync(command, [...baseArgs, ...args], {
      cwd: composeDirectory,
      env: composeEnv,
      encoding: 'utf8',
    });
    expect(result.status, result.stderr).toBe(0);
  }

  it('keeps queues and messages after the container is recreated', async () => {
    const ports: number[] = [];
    while (ports.length < 4) {
      const port = await findFreePort();
      if (!ports.includes(port)) {
        ports.push(port);
      }
    }
    const [amqpPort, managementPort, stompPort, webStompPort] = ports;

    const result = await runInteractiveCli(path.join(process.cwd(), 'dist', 'index.js'), ['docker-db'], { ...composeEnv, HOME: tmpHome, USERPROFILE: tmpHome }, [
      { waitFor: '어디에 설치할까요', answer: [KEY.down, KEY.enter] },
      { waitFor: '설치할 경로', answer: '~/custom root/' },
      // 전체 선택을 해제한 뒤 네 번째 항목인 RabbitMQ만 고른다.
      { waitFor: '설치할 항목을 선택하세요', answer: ['a', KEY.down, KEY.down, KEY.down, KEY.space, KEY.enter] },
      { waitFor: 'RabbitMQ 설정 방식', answer: [KEY.down, KEY.enter] },
      { waitFor: 'RabbitMQ username', answer: '' },
      { waitFor: 'RabbitMQ password', answer: PASSWORD },
      { waitFor: 'RabbitMQ AMQP host port', answer: String(amqpPort) },
      { waitFor: 'RabbitMQ 관리 UI host port', answer: String(managementPort) },
      { waitFor: 'STOMP/Web-STOMP를 사용할까요', answer: '' },
      { waitFor: 'RabbitMQ STOMP host port', answer: String(stompPort) },
      { waitFor: 'RabbitMQ Web-STOMP host port', answer: String(webStompPort) },
      { waitFor: 'RabbitMQ image name', answer: '' },
      { waitFor: 'RabbitMQ container name', answer: containerName },
      { waitFor: '이대로 진행할까요', answer: [KEY.enter] },
    ]);
    expect(result.code, result.stderr).toBe(0);
    await waitForContainerHealthy(containerName, 60);

    const api = (route: string, method: string, body: object) =>
      fetch(`http://127.0.0.1:${managementPort}/api/${route}`, {
        method,
        headers: {
          authorization: `Basic ${Buffer.from(`root:${PASSWORD}`).toString('base64')}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify(body),
      });

    expect((await api('queues/%2F/persisted', 'PUT', { durable: true })).status).toBe(201);
    const published = await api('exchanges/%2F/amq.default/publish', 'POST', {
      properties: { delivery_mode: 2 },
      routing_key: 'persisted',
      payload: 'hello',
      payload_encoding: 'string',
    });
    await expect(published.json()).resolves.toEqual({ routed: true });

    compose('down');
    compose('up', '-d');
    await waitForContainerHealthy(containerName, 60);

    const queues = spawnSync('docker', ['exec', containerName, 'rabbitmqctl', '-q', 'list_queues', 'name', 'messages'], {
      encoding: 'utf8',
    });
    expect(queues.stdout).toMatch(/persisted\s+1/);

    const listeners = spawnSync('docker', ['exec', containerName, 'rabbitmq-diagnostics', '-q', 'listeners'], {
      encoding: 'utf8',
    });
    expect(listeners.stdout).toContain('port: 61613');
    expect(listeners.stdout).toContain('port: 15674');
  }, TEST_TIMEOUT_MS);
});
