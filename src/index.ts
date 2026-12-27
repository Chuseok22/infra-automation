#!/usr/bin/env node
import { Command } from 'commander';
import { runDockerDbCommand } from './commands/docker-db/index.js';
import { CliError } from './lib/errors.js';
import { logger } from './lib/logger.js';

const program = new Command();

program.name('infra-automation').description('인프라 자동화 CLI');

program
  .command('docker-db')
  .description('PostgreSQL/MongoDB/Redis/RabbitMQ Docker 컨테이너 자동 세팅')
  .action(async () => {
    await runDockerDbCommand();
  });

async function main(): Promise<void> {
  try {
    await program.parseAsync(process.argv);
  } catch (error) {
    if (error instanceof Error && error.name === 'ExitPromptError') {
      logger.info('취소되었습니다.');
      process.exitCode = 0;
      return;
    }
    if (error instanceof CliError) {
      logger.error(error.message);
      process.exitCode = 1;
      return;
    }
    throw error;
  }
}

void main();
