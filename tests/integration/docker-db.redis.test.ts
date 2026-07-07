// tests/integration/docker-db.redis.test.ts
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';

function isDockerAvailable(): boolean {
  // Windows/일부 macOS hosted 러너는 docker CLI 자체는 설치돼 있어도 Linux 컨테이너를
  // 실행하지 못한다(OSType이 "windows"). OSType까지 확인해야 실제로 이 테스트를 돌릴 수
  // 있는 환경인지 안전하게 판단할 수 있다.
  const result = spawnSync('docker', ['info', '--format', '{{.OSType}}'], { encoding: 'utf8' });
  return !result.error && result.status === 0 && result.stdout.trim() === 'linux';
}

function findFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.listen(0, '0.0.0.0', () => {
      const port = (server.address() as net.AddressInfo).port;
      server.close((error) => (error ? reject(error) : resolve(port)));
    });
  });
}

interface PromptStep {
  waitFor: string;
  answer: string;
}

interface CliRunResult {
  code: number | null;
  stdout: string;
  stderr: string;
}

function runInteractiveCli(cliPath: string, args: string[], env: NodeJS.ProcessEnv, steps: PromptStep[]): Promise<CliRunResult> {
  return new Promise((resolve, reject) => {
    const child = spawn('node', [cliPath, ...args], { env });
    let stdout = '';
    let stderr = '';
    let stepIndex = 0;

    const timeoutId = setTimeout(() => {
      child.kill();
      reject(new Error(`CLI timed out waiting for prompt: ${steps[stepIndex]?.waitFor ?? '(none left)'}`));
    }, 120_000);

    const tryAdvance = () => {
      while (stepIndex < steps.length && stdout.includes(steps[stepIndex].waitFor)) {
        child.stdin.write(`${steps[stepIndex].answer}\n`);
        stepIndex += 1;
      }
    };

    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString();
      tryAdvance();
    });
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    child.on('error', (error) => {
      clearTimeout(timeoutId);
      reject(error);
    });
    child.on('close', (code) => {
      clearTimeout(timeoutId);
      resolve({ code, stdout, stderr });
    });
  });
}

async function waitForRedisPong(containerName: string, password: string, attempts = 15, intervalMs = 1000): Promise<string> {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const ping = spawnSync('docker', ['exec', containerName, 'redis-cli', '-a', password, 'ping'], {
      encoding: 'utf8',
    });
    const output = ping.stdout.trim();
    if (output === 'PONG') {
      return output;
    }
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }
  throw new Error(`Redis container ${containerName} never responded with PONG`);
}

const dockerAvailable = isDockerAvailable();

describe.runIf(dockerAvailable)('docker-db redis end-to-end', () => {
  let tmpHome: string;
  let redisPort: number;
  const containerName = `infra-automation-test-redis-${process.pid}`;

  beforeAll(async () => {
    tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'infra-automation-home-'));
    redisPort = await findFreePort();
  });

  afterAll(() => {
    spawnSync('docker', ['rm', '-f', containerName], { stdio: 'ignore' });
    if (tmpHome) {
      try {
        fs.rmSync(tmpHome, { recursive: true, force: true });
      } catch (error) {
        // 컨테이너가 root 권한으로 /data(AOF 파일 등)에 쓴 경우, 호스트의 일반 사용자
        // 권한으로 삭제되지 않을 수 있다. 정리 실패로 테스트 자체가 실패 처리되지 않도록 무시한다.
        console.warn(`임시 홈 디렉터리 정리 실패(무시): ${tmpHome}`, error);
      }
    }
  });

  it('generates a compose file and starts a working Redis container', async () => {
    const cliPath = path.join(process.cwd(), 'dist', 'index.js');

    const result = await runInteractiveCli(cliPath, ['docker-db'], { ...process.env, HOME: tmpHome, USERPROFILE: tmpHome }, [
      { waitFor: '설치할 DB', answer: 'redis' },
      { waitFor: 'Redis password', answer: '' },
      { waitFor: 'Redis host port', answer: String(redisPort) },
      { waitFor: 'Redis image name', answer: '' },
      { waitFor: 'Redis container name', answer: containerName },
      { waitFor: '외부 접근을 허용할까요', answer: '' },
      { waitFor: 'AOF 영속성을 활성화할까요', answer: '' },
      { waitFor: 'docker compose up -d까지 실행할까요', answer: 'y' },
    ]);

    expect(result.code).toBe(0);

    const composePath = path.join(tmpHome, 'ContainerData', 'docker-compose', 'redis', 'docker-compose.yml');
    expect(fs.existsSync(composePath)).toBe(true);
    expect(fs.readFileSync(composePath, 'utf8')).toContain(`container_name: ${containerName}`);

    await expect(waitForRedisPong(containerName, 'redis_password')).resolves.toBe('PONG');
  });
});
