import { accessSync, constants, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { InstallPaths } from './types.js';

export const DEFAULT_INSTALL_ROOT = path.join(os.homedir(), 'ContainerData');

export function resolveInstallPaths(root: string): InstallPaths {
  return {
    root,
    composeRoot: path.join(root, 'docker-compose'),
    volumeRoot: path.join(root, 'volumes'),
  };
}

export function expandInstallRoot(value: string): string {
  const trimmed = value.trim();
  const expanded = /^~(?=$|[\\/])/.test(trimmed) ? path.join(os.homedir(), trimmed.slice(1)) : trimmed;
  // path.resolve는 끝의 구분자를 지우면서 D:\ 같은 드라이브 루트는 유지한다.
  return path.isAbsolute(expanded) ? path.resolve(expanded) : expanded;
}

// 이름이 너무 길거나 접근할 수 없는 경로는 '없음'으로 보지 않고 오류를 그대로 던진다.
function pathExists(target: string): boolean {
  try {
    statSync(target);
    return true;
  } catch (error) {
    if (['ENOENT', 'ENOTDIR'].includes((error as NodeJS.ErrnoException).code ?? '')) {
      return false;
    }
    throw error;
  }
}

function findNearestExisting(target: string): string {
  let current = target;
  while (!pathExists(current) && path.dirname(current) !== current) {
    current = path.dirname(current);
  }
  return current;
}

// 폴더를 만들지 않고, 만들 수 있는 위치인지만 확인한다.
export function validateInstallRoot(value: string): true | string {
  const root = expandInstallRoot(value);
  if (!path.isAbsolute(root)) {
    return '절대 경로나 ~로 시작하는 경로를 입력하세요. 예: /volume1/docker, ~/my-data';
  }

  const { composeRoot, volumeRoot } = resolveInstallPaths(root);
  for (const target of [composeRoot, volumeRoot]) {
    let existing = target;
    try {
      existing = findNearestExisting(target);
      if (!statSync(existing).isDirectory()) {
        return `폴더가 아니라 파일입니다: ${existing}`;
      }
      accessSync(existing, constants.W_OK | constants.X_OK);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENAMETOOLONG') {
        return '경로나 폴더 이름이 너무 깁니다. 더 짧은 경로를 입력하세요.';
      }
      return `쓰기 권한이 없습니다: ${existing}`;
    }
  }
  return true;
}
