// tests/integration/docker-db.redis.test.ts
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { findFreePort, isDockerAvailable, runInteractiveCli } from './helpers.js';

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

// CI에서는 이미지를 새로 받으므로 기본 제한 시간(5초)으로는 부족하다.
const TEST_TIMEOUT_MS = 240_000;
const dockerAvailable = isDockerAvailable();

describe.runIf(dockerAvailable)('docker-db redis end-to-end', () => {
  let tmpHome: string;
  let redisPort: number;
  let cliEnv: NodeJS.ProcessEnv;
  const containerName = `infra-automation-test-redis-${process.pid}`;
  const cliPath = path.join(process.cwd(), 'dist', 'index.js');

  beforeAll(async () => {
    tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'infra-automation-home-'));
    redisPort = await findFreePort();
    // 프로젝트명을 지정하지 않으면 폴더명(redis)이 쓰여, 개발 PC에서 실행 중인 redis 컨테이너와 충돌한다.
    cliEnv = { ...process.env, HOME: tmpHome, USERPROFILE: tmpHome, COMPOSE_PROJECT_NAME: containerName };
  });

  afterAll(() => {
    spawnSync('docker', ['rm', '-f', containerName], { stdio: 'ignore' });
    spawnSync('docker', ['network', 'rm', `${containerName}_default`], { stdio: 'ignore' });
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

  it('generates a compose file and starts a working Redis container, then refuses to replace it', async () => {
    const result = await runInteractiveCli(cliPath, ['docker-db'], cliEnv, [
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

    const containerId = () =>
      spawnSync('docker', ['inspect', '-f', '{{.Id}} {{.State.Status}}', containerName], { encoding: 'utf8' }).stdout;
    const before = containerId();
    expect(before).toContain('running');

    const rerun = await runInteractiveCli(cliPath, ['docker-db'], cliEnv, [{ waitFor: '설치할 DB', answer: 'redis' }]);

    expect(rerun.code).toBe(1);
    expect(rerun.stdout + rerun.stderr).toContain(containerName);
    expect(containerId()).toBe(before);
  }, TEST_TIMEOUT_MS);
});
