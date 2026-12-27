import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { CliError } from './errors.js';
import { logger } from './logger.js';
import { isValidExtensionName } from './validators.js';
import type { ComposeCommand } from './types.js';

// 데몬 감지/상태 조회처럼 즉시 응답해야 하는 호출에만 적용한다.
// runComposeUp(이미지 빌드/pull 포함)은 정상적으로 수 분이 걸릴 수 있어 별도 타임아웃을 두지 않는다.
const QUICK_COMMAND_TIMEOUT_MS = 30_000;

export function detectDockerCompose(): ComposeCommand {
  const dockerCheck = spawnSync('docker', ['info'], { stdio: 'ignore', timeout: QUICK_COMMAND_TIMEOUT_MS });
  if (dockerCheck.error && (dockerCheck.error as NodeJS.ErrnoException).code === 'ENOENT') {
    throw new CliError('docker 명령어를 찾을 수 없습니다. 먼저 설치 후 다시 실행하세요.');
  }
  if (dockerCheck.error || dockerCheck.status !== 0) {
    throw new CliError(
      'Docker daemon에 접근할 수 없습니다. Docker Desktop 또는 Docker Engine이 실행 중인지 확인하세요.',
    );
  }

  const v2Check = spawnSync('docker', ['compose', 'version'], {
    stdio: 'ignore',
    timeout: QUICK_COMMAND_TIMEOUT_MS,
  });
  if (!v2Check.error && v2Check.status === 0) {
    return ['docker', 'compose'];
  }

  const v1Check = spawnSync('docker-compose', ['version'], {
    stdio: 'ignore',
    timeout: QUICK_COMMAND_TIMEOUT_MS,
  });
  if (!v1Check.error && v1Check.status === 0) {
    return ['docker-compose'];
  }

  throw new CliError('Docker Compose를 찾을 수 없습니다. docker compose 또는 docker-compose를 설치하세요.');
}

export function containerExists(name: string): boolean {
  const result = spawnSync('docker', ['ps', '-a', '--format', '{{.Names}}'], {
    encoding: 'utf8',
    timeout: QUICK_COMMAND_TIMEOUT_MS,
  });
  if (result.error || result.status !== 0) {
    return false;
  }
  return result.stdout
    .split('\n')
    .map((entry) => entry.trim())
    .includes(name);
}

// 충돌 검사와 실제 실행이 같은 프로젝트를 보도록 이름을 한곳에서 정한다.
// 실행할 때 -p로 넘기므로 폴더의 .env에 있는 COMPOSE_PROJECT_NAME은 쓰이지 않는다.
function resolveComposeProjectName(serviceName: string): string {
  return process.env.COMPOSE_PROJECT_NAME || serviceName;
}

function findComposeContainers(serviceName: string): string[] {
  const projectName = resolveComposeProjectName(serviceName);
  const result = spawnSync(
    'docker',
    [
      'ps', '-a',
      '--filter', `label=com.docker.compose.project=${projectName}`,
      '--filter', `label=com.docker.compose.service=${serviceName}`,
      '--format', '{{.Names}} ({{.Label "com.docker.compose.project.working_dir"}})',
    ],
    { encoding: 'utf8', timeout: QUICK_COMMAND_TIMEOUT_MS },
  );
  if (result.error || result.status !== 0) {
    throw new CliError(`기존 ${serviceName} 컨테이너를 확인하지 못해 중단합니다.`);
  }
  return result.stdout.split('\n').map((entry) => entry.trim()).filter(Boolean);
}

// compose는 프로젝트명과 서비스명이 같으면 다른 폴더에서 만든 컨테이너도 교체한다.
// container_name을 다르게 입력해도 막을 수 없으므로 실행 전에 확인한다.
export function assertNoComposeConflicts(serviceNames: string[]): void {
  const conflicts = serviceNames.flatMap(findComposeContainers);
  if (conflicts.length > 0) {
    throw new CliError(
      `계속하면 기존 컨테이너가 교체될 수 있어 중단합니다.\n${conflicts.map((entry) => `- ${entry}`).join('\n')}\n` +
        '이 항목을 빼고 다시 실행하거나, 데이터 보관 위치를 확인한 뒤 기존 컨테이너를 직접 정리하세요.',
    );
  }
}

export function runComposeUp(composeCommand: ComposeCommand, cwd: string, build: boolean): void {
  logger.section(`${path.basename(cwd)} 컨테이너 실행`);

  const [command, ...baseArgs] = composeCommand;
  const args = [...baseArgs, '-p', resolveComposeProjectName(path.basename(cwd)), 'up', '-d', ...(build ? ['--build'] : [])];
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
    ], { encoding: 'utf8', timeout: QUICK_COMMAND_TIMEOUT_MS });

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
  // 호출부(maybeCreatePostgresExtensions)가 이미 검증하지만, 이 함수가 검증 없이 단독 호출되는
  // 경로가 생기더라도 SQL 인젝션으로 이어지지 않도록 여기서도 다시 한번 방어한다.
  if (!isValidExtensionName(extensionName)) {
    throw new CliError(`유효하지 않은 extension 이름입니다: ${extensionName}`);
  }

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
