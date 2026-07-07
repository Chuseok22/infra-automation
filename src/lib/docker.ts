import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { CliError } from './errors.js';
import { logger } from './logger.js';
import type { ComposeCommand } from './types.js';

export function detectDockerCompose(): ComposeCommand {
  const dockerCheck = spawnSync('docker', ['info'], { stdio: 'ignore' });
  if (dockerCheck.error && (dockerCheck.error as NodeJS.ErrnoException).code === 'ENOENT') {
    throw new CliError('docker 명령어를 찾을 수 없습니다. 먼저 설치 후 다시 실행하세요.');
  }
  if (dockerCheck.error || dockerCheck.status !== 0) {
    throw new CliError(
      'Docker daemon에 접근할 수 없습니다. Docker Desktop 또는 Docker Engine이 실행 중인지 확인하세요.',
    );
  }

  const v2Check = spawnSync('docker', ['compose', 'version'], { stdio: 'ignore' });
  if (!v2Check.error && v2Check.status === 0) {
    return ['docker', 'compose'];
  }

  const v1Check = spawnSync('docker-compose', ['version'], { stdio: 'ignore' });
  if (!v1Check.error && v1Check.status === 0) {
    return ['docker-compose'];
  }

  throw new CliError('Docker Compose를 찾을 수 없습니다. docker compose 또는 docker-compose를 설치하세요.');
}

export function containerExists(name: string): boolean {
  const result = spawnSync('docker', ['ps', '-a', '--format', '{{.Names}}'], { encoding: 'utf8' });
  if (result.error || result.status !== 0) {
    return false;
  }
  return result.stdout
    .split('\n')
    .map((entry) => entry.trim())
    .includes(name);
}

export function runComposeUp(composeCommand: ComposeCommand, cwd: string, build: boolean): void {
  logger.section(`${path.basename(cwd)} 컨테이너 실행`);

  const [command, ...baseArgs] = composeCommand;
  const args = [...baseArgs, 'up', '-d', ...(build ? ['--build'] : [])];
  const result = spawnSync(command, args, { cwd, stdio: 'inherit' });
  if (result.error || result.status !== 0) {
    throw new CliError(`컨테이너 실행에 실패했습니다: ${cwd}`);
  }
}

export async function waitForContainerHealthy(
  containerName: string,
  maxAttempts = 30,
  intervalMs = 2000,
): Promise<void> {
  logger.info(`컨테이너 상태 확인 중: ${containerName}`);

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const result = spawnSync('docker', [
      'inspect',
      '--format={{if .State.Health}}{{.State.Health.Status}}{{else}}no-healthcheck:{{.State.Status}}{{end}}',
      containerName,
    ], { encoding: 'utf8' });

    if (result.error || result.status !== 0) {
      throw new CliError(`${containerName} 컨테이너 상태 확인에 실패했습니다.`);
    }

    const status = (result.stdout ?? '').trim();

    if (status === 'healthy') {
      logger.info(`컨테이너 준비 완료: ${containerName}`);
      return;
    }

    if (['unhealthy', 'exited', 'dead', 'no-healthcheck:exited', 'no-healthcheck:dead'].includes(status)) {
      throw new CliError(`${containerName} 상태가 비정상입니다: ${status}`);
    }

    if (status === 'no-healthcheck:running') {
      throw new CliError(
        `${containerName}에는 healthcheck가 정의되어 있지 않아 준비 완료 상태를 판단할 수 없습니다.`,
      );
    }

    await new Promise((resolve) => setTimeout(resolve, intervalMs));
  }

  throw new CliError(`${containerName} 컨테이너가 제한 시간 내에 준비되지 않았습니다.`);
}

export function createPostgresExtension(
  containerName: string,
  user: string,
  database: string,
  password: string,
  extensionName: string,
): void {
  const result = spawnSync(
    'docker',
    [
      'exec', '-e', `PGPASSWORD=${password}`, containerName,
      'psql', '-U', user, '-d', database, '-v', 'ON_ERROR_STOP=1',
      '-c', `CREATE EXTENSION IF NOT EXISTS "${extensionName}";`,
    ],
    { stdio: 'inherit' },
  );

  if (result.error || result.status !== 0) {
    throw new CliError(`extension 생성에 실패했습니다: ${extensionName}`);
  }
}
