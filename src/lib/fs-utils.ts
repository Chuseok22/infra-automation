import { mkdirSync, existsSync, copyFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { confirm } from '@inquirer/prompts';
import { logger } from './logger.js';
import type { DbSelection } from './types.js';

export const CONTAINER_DATA_DIR = path.join(os.homedir(), 'ContainerData');
export const DOCKER_COMPOSE_ROOT = path.join(CONTAINER_DATA_DIR, 'docker-compose');
export const VOLUME_ROOT = path.join(CONTAINER_DATA_DIR, 'volumes');

export function ensureDirectories(selection: DbSelection): void {
  if (selection.postgres) {
    mkdirSync(path.join(DOCKER_COMPOSE_ROOT, 'postgres'), { recursive: true });
    mkdirSync(path.join(VOLUME_ROOT, 'postgres'), { recursive: true });
  }
  if (selection.mongodb) {
    mkdirSync(path.join(DOCKER_COMPOSE_ROOT, 'mongodb'), { recursive: true });
    mkdirSync(path.join(VOLUME_ROOT, 'mongodb', 'db'), { recursive: true });
    mkdirSync(path.join(VOLUME_ROOT, 'mongodb', 'configdb'), { recursive: true });
  }
  if (selection.redis) {
    mkdirSync(path.join(DOCKER_COMPOSE_ROOT, 'redis'), { recursive: true });
    mkdirSync(path.join(VOLUME_ROOT, 'redis'), { recursive: true });
  }
  if (selection.rabbitmq) {
    mkdirSync(path.join(DOCKER_COMPOSE_ROOT, 'rabbitmq'), { recursive: true });
    mkdirSync(path.join(VOLUME_ROOT, 'rabbitmq'), { recursive: true });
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
