import pc from 'picocolors';

function line(text: string): void {
  process.stdout.write(`${text}\n`);
}

export const logger = {
  section(title: string): void {
    line('');
    line(pc.cyan('='.repeat(60)));
    line(pc.cyan(title));
    line(pc.cyan('='.repeat(60)));
  },
  info(message: string): void {
    line(message);
  },
  success(message: string): void {
    line(pc.green(message));
  },
  warn(message: string): void {
    line(pc.yellow(message));
  },
  error(message: string): void {
    line(pc.red(`ERROR: ${message}`));
  },
};
