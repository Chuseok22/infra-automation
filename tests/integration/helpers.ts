import { spawn, spawnSync } from 'node:child_process';
import net from 'node:net';

export function isDockerAvailable(): boolean {
  // Windows/일부 macOS hosted 러너는 docker CLI 자체는 설치돼 있어도 Linux 컨테이너를
  // 실행하지 못한다(OSType이 "windows"). OSType까지 확인해야 실제로 이 테스트를 돌릴 수
  // 있는 환경인지 안전하게 판단할 수 있다.
  const result = spawnSync('docker', ['info', '--format', '{{.OSType}}'], { encoding: 'utf8' });
  return !result.error && result.status === 0 && result.stdout.trim() === 'linux';
}

export function findFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.listen(0, '0.0.0.0', () => {
      const port = (server.address() as net.AddressInfo).port;
      server.close((error) => (error ? reject(error) : resolve(port)));
    });
  });
}

export interface PromptStep {
  waitFor: string;
  // 문자열은 입력 후 엔터, 배열은 키를 하나씩 그대로 보낸다.
  answer: string | string[];
  // Ctrl+C로 중단한 상황을 재현한다.
  signal?: 'SIGINT';
}

export const KEY = { down: '\u001b[B', space: ' ', enter: '\r' };

export interface CliRunResult {
  code: number | null;
  stdout: string;
  stderr: string;
}

export function runInteractiveCli(cliPath: string, args: string[], env: NodeJS.ProcessEnv, steps: PromptStep[]): Promise<CliRunResult> {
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
        const { answer, signal } = steps[stepIndex];
        if (signal) {
          child.kill(signal);
        }
        for (const key of Array.isArray(answer) ? answer : [`${answer}\n`]) {
          child.stdin.write(key);
        }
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
