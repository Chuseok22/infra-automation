import { mkdirSync, existsSync, copyFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { confirm } from '@inquirer/prompts';
import { logger } from './logger.js';
import type { DbSelection, InstallPaths } from './types.js';

export function ensureDirectories(selection: DbSelection, { composeRoot, volumeRoot }: InstallPaths): void {
  if (selection.postgres) {
    mkdirSync(path.join(composeRoot, 'postgres'), { recursive: true });
    mkdirSync(path.join(volumeRoot, 'postgres'), { recursive: true });
  }
  if (selection.mongodb) {
    mkdirSync(path.join(composeRoot, 'mongodb'), { recursive: true });
    mkdirSync(path.join(volumeRoot, 'mongodb', 'db'), { recursive: true });
    mkdirSync(path.join(volumeRoot, 'mongodb', 'configdb'), { recursive: true });
  }
  if (selection.redis) {
    mkdirSync(path.join(composeRoot, 'redis'), { recursive: true });
    mkdirSync(path.join(volumeRoot, 'redis'), { recursive: true });
  }
  if (selection.rabbitmq) {
    mkdirSync(path.join(composeRoot, 'rabbitmq'), { recursive: true });
    mkdirSync(path.join(volumeRoot, 'rabbitmq'), { recursive: true });
  }
}

export function backupTimestamp(date: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}_` +
    `${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
  );
}

export async function writeFileWithConfirmation(targetFile: string, content: string): Promise<boolean> {
  mkdirSync(path.dirname(targetFile), { recursive: true });

  if (existsSync(targetFile)) {
    logger.warn(`이미 파일이 존재합니다: ${targetFile}`);
    const overwrite = await confirm({ message: '이 파일을 덮어쓸까요?', default: false });
    if (!overwrite) {
      logger.info(`파일 생성을 건너뜁니다: ${targetFile}`);
      return false;
    }

    const doBackup = await confirm({ message: '덮어쓰기 전에 백업할까요?', default: true });
    if (doBackup) {
      const backupPath = `${targetFile}.bak.${backupTimestamp()}`;
      copyFileSync(targetFile, backupPath);
      logger.info(`백업 생성: ${backupPath}`);
    }
  }

  writeFileSync(targetFile, content, 'utf8');
  logger.success(`생성 완료: ${targetFile}`);
  return true;
}
