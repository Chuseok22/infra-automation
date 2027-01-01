import { checkbox, confirm, input, select } from '@inquirer/prompts';
import { containerExists } from '../../lib/docker.js';
import { isPortAvailable } from '../../lib/port-check.js';
import { isValidIdentifier, isValidContainerName, isValidImageName, isValidPort } from '../../lib/validators.js';
import { DEFAULT_INSTALL_ROOT, expandInstallRoot, validateInstallRoot } from '../../lib/install-root.js';
import { logger } from '../../lib/logger.js';
import type { DbSelection, ServiceName, SetupMode } from '../../lib/types.js';

export const SERVICE_LABELS: Record<ServiceName, string> = {
  postgres: 'PostgreSQL',
  mongodb: 'MongoDB',
  redis: 'Redis',
  rabbitmq: 'RabbitMQ',
};

export type FinalAction = 'run' | 'files' | 'restart' | 'cancel';

const SELECT_THEME = { helpMode: 'always' as const, style: { help: () => '(↑↓ 이동, 엔터 선택)' } };

export async function askInstallRoot(): Promise<string> {
  const useDefault = await select({
    message: '어디에 설치할까요?',
    choices: [
      { name: '~/ContainerData (기본)', short: '~/ContainerData', value: true },
      { name: '직접 입력', value: false },
    ],
    theme: SELECT_THEME,
  });

  if (useDefault) {
    const result = validateInstallRoot(DEFAULT_INSTALL_ROOT);
    if (result === true) {
      return DEFAULT_INSTALL_ROOT;
    }
    logger.warn(`기본 위치를 사용할 수 없습니다. ${result}`);
  }

  const value = await input({ message: '설치할 경로 (예: /volume1/docker)', validate: validateInstallRoot });
  return expandInstallRoot(value);
}

export async function selectServices(installed: ReadonlySet<ServiceName>): Promise<DbSelection> {
  const names = Object.keys(SERVICE_LABELS) as ServiceName[];
  const ordered = [...names.filter((name) => !installed.has(name)), ...names.filter((name) => installed.has(name))];

  const selected = await checkbox<ServiceName>({
    message: '설치할 항목을 선택하세요',
    instructions: ' (↑↓ 이동, 스페이스 선택/해제, a 전체, 엔터 다음)',
    theme: { helpMode: 'always' },
    choices: ordered.map((name) => ({
      name: SERVICE_LABELS[name],
      value: name,
      checked: !installed.has(name),
      disabled: installed.has(name) ? '(이미 설치됨)' : false,
    })),
    validate: (items) => items.length > 0 || '하나 이상 선택하세요. 스페이스로 선택할 수 있습니다.',
  });

  return {
    postgres: selected.includes('postgres'),
    mongodb: selected.includes('mongodb'),
    redis: selected.includes('redis'),
    rabbitmq: selected.includes('rabbitmq'),
  };
}

export async function askSetupMode(serviceName: ServiceName): Promise<SetupMode> {
  return select<SetupMode>({
    message: `${SERVICE_LABELS[serviceName]} 설정 방식`,
    choices: [
      { name: '기본값으로 빠르게 (비밀번호만 입력)', short: '기본값', value: 'quick' },
      { name: '직접 설정', value: 'custom' },
    ],
    theme: SELECT_THEME,
  });
}

export async function askFinalAction(): Promise<FinalAction> {
  return select<FinalAction>({
    message: '이대로 진행할까요?',
    choices: [
      { name: '파일 생성 후 컨테이너 실행', value: 'run' },
      { name: '파일만 생성', value: 'files' },
      { name: '처음부터 다시 입력', value: 'restart' },
      { name: '취소', value: 'cancel' },
    ],
    theme: SELECT_THEME,
  });
}

type Validate = (value: string) => true | string | Promise<true | string>;

async function askValue(message: string, defaultValue: string, validate: Validate, mode: SetupMode): Promise<string> {
  if (mode === 'quick') {
    const result = await validate(defaultValue);
    if (result === true) {
      return defaultValue;
    }
    logger.warn(`${message} 기본값(${defaultValue})을 사용할 수 없습니다. ${result}`);
  }
  return input({ message, default: defaultValue, validate });
}

export async function askIdentifier(message: string, defaultValue: string, mode: SetupMode): Promise<string> {
  return askValue(
    message,
    defaultValue,
    (value) =>
      isValidIdentifier(value) || '영문, 숫자, underscore만 사용할 수 있으며 첫 글자는 숫자가 될 수 없습니다.',
    mode,
  );
}

export async function askRequiredText(message: string, defaultValue: string): Promise<string> {
  return input({
    message,
    default: defaultValue,
    validate: (value) => (value.length > 0 ? true : '값을 비워둘 수 없습니다.'),
  });
}

export async function askImageName(message: string, defaultValue: string, mode: SetupMode): Promise<string> {
  return askValue(
    message,
    defaultValue,
    (value) =>
      isValidImageName(value) || '이미지 이름 형식이 올바르지 않습니다. 예: postgres-chuseok22:17-pgvector-postgis',
    mode,
  );
}

export async function askContainerName(message: string, defaultValue: string, mode: SetupMode): Promise<string> {
  return askValue(
    message,
    defaultValue,
    (value) => {
      if (!isValidContainerName(value)) {
        return '컨테이너 이름은 영문/숫자로 시작하고 영문, 숫자, dot, underscore, hyphen만 사용할 수 있습니다.';
      }
      return containerExists(value) ? `이미 '${value}' 컨테이너가 있습니다. 다른 이름을 입력하세요.` : true;
    },
    mode,
  );
}

export async function askHostPort(
  message: string,
  defaultValue: string,
  selectedPorts: Set<number>,
  mode: SetupMode,
): Promise<number> {
  const value = await askValue(
    message,
    defaultValue,
    async (candidate) => {
      if (!isValidPort(candidate)) {
        return '포트는 1부터 65535 사이의 숫자여야 합니다.';
      }
      const port = Number(candidate);
      if (selectedPorts.has(port)) {
        return '이번 설정에서 이미 선택한 포트입니다. 다른 포트를 입력하세요.';
      }
      const available = await isPortAvailable(port);
      return available || `포트 ${port} 는 이미 사용 중입니다. 다른 포트를 입력하세요.`;
    },
    mode,
  );

  const port = Number(value);
  selectedPorts.add(port);
  return port;
}

export async function askYesNo(message: string, defaultValue: boolean, mode: SetupMode = 'custom'): Promise<boolean> {
  return mode === 'quick' ? defaultValue : confirm({ message, default: defaultValue });
}
