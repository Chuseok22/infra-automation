import { input, confirm } from '@inquirer/prompts';
import { containerExists } from '../../lib/docker.js';
import { isPortAvailable } from '../../lib/port-check.js';
import { isValidIdentifier, isValidContainerName, isValidImageName, isValidPort } from '../../lib/validators.js';
import { CliError } from '../../lib/errors.js';
import { logger } from '../../lib/logger.js';
import type { DbSelection } from '../../lib/types.js';

export async function selectDatabases(): Promise<DbSelection> {
  logger.section('설치 대상 선택');
  logger.info('선택 가능 값: all, postgres, mongodb, redis, rabbitmq');
  logger.info('여러 개는 comma로 구분할 수 있습니다. 예: postgres,redis');

  const raw = await input({ message: '설치할 DB', default: 'all' });
  const normalized = raw.toLowerCase().replace(/\s+/g, '') || 'all';
  const tokens = normalized.split(',').filter(Boolean);

  if (tokens.includes('all')) {
    return { postgres: true, mongodb: true, redis: true, rabbitmq: true };
  }

  const selection: DbSelection = {
    postgres: tokens.includes('postgres'),
    mongodb: tokens.includes('mongodb'),
    redis: tokens.includes('redis'),
    rabbitmq: tokens.includes('rabbitmq'),
  };

  if (!selection.postgres && !selection.mongodb && !selection.redis && !selection.rabbitmq) {
    throw new CliError('설치할 DB 선택값이 올바르지 않습니다.');
  }

  return selection;
}

export async function askIdentifier(message: string, defaultValue: string): Promise<string> {
  return input({
    message,
    default: defaultValue,
    validate: (value) =>
      isValidIdentifier(value) || '영문, 숫자, underscore만 사용할 수 있으며 첫 글자는 숫자가 될 수 없습니다.',
  });
}

export async function askRequiredText(message: string, defaultValue: string): Promise<string> {
  return input({
    message,
    default: defaultValue,
    validate: (value) => (value.length > 0 ? true : '값을 비워둘 수 없습니다.'),
  });
}

export async function askImageName(message: string, defaultValue: string): Promise<string> {
  return input({
    message,
    default: defaultValue,
    validate: (value) =>
      isValidImageName(value) || '이미지 이름 형식이 올바르지 않습니다. 예: postgres-chuseok22:17-pgvector-postgis',
  });
}

export async function askContainerName(message: string, defaultValue: string): Promise<string> {
  const value = await input({
    message,
    default: defaultValue,
    validate: (candidate) =>
      isValidContainerName(candidate) ||
      '컨테이너 이름은 영문/숫자로 시작하고 영문, 숫자, dot, underscore, hyphen만 사용할 수 있습니다.',
  });

  if (containerExists(value)) {
    throw new CliError(
      `이미 '${value}' 컨테이너가 존재합니다. 기존 컨테이너를 삭제하거나 다른 이름으로 다시 실행하세요.`,
    );
  }

  return value;
}

export async function askHostPort(
  message: string,
  defaultValue: string,
  selectedPorts: Set<number>,
): Promise<number> {
  const value = await input({
    message,
    default: defaultValue,
    validate: async (candidate) => {
      if (!isValidPort(candidate)) {
        return '포트는 1부터 65535 사이의 숫자여야 합니다.';
      }
      const port = Number(candidate);
      if (selectedPorts.has(port)) {
        return '이번 설정에서 이미 선택한 포트입니다. 다른 포트를 입력하세요.';
      }
      const available = await isPortAvailable(port);
      if (!available) {
        return `포트 ${port} 는 이미 사용 중입니다. 다른 포트를 입력하세요.`;
      }
      return true;
    },
  });

  const port = Number(value);
  selectedPorts.add(port);
  return port;
}

export async function askYesNo(message: string, defaultValue: boolean): Promise<boolean> {
  return confirm({ message, default: defaultValue });
}
