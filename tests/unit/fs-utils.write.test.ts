import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

vi.mock('@inquirer/prompts', () => ({
  confirm: vi.fn(),
}));

import { confirm } from '@inquirer/prompts';
import { backupTimestamp, writeFileWithConfirmation } from '../../src/lib/fs-utils.js';

const mockedConfirm = vi.mocked(confirm);

describe('backupTimestamp', () => {
  it('formats a date as YYYYMMDD_HHMMSS', () => {
    const date = new Date(2026, 6, 7, 9, 5, 3);
    expect(backupTimestamp(date)).toBe('20260707_090503');
  });
});

describe('writeFileWithConfirmation', () => {
  let tmpDir: string;

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'infra-automation-'));
    mockedConfirm.mockReset();
  });

  afterEach(() => {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('writes the file directly when it does not already exist', async () => {
    const target = path.join(tmpDir, 'docker-compose.yml');

    const created = await writeFileWithConfirmation(target, 'content-a');

    expect(created).toBe(true);
    expect(fs.readFileSync(target, 'utf8')).toBe('content-a');
    expect(mockedConfirm).not.toHaveBeenCalled();
  });

  it('skips writing when the user declines to overwrite an existing file', async () => {
    const target = path.join(tmpDir, 'docker-compose.yml');
    fs.writeFileSync(target, 'original');
    mockedConfirm.mockResolvedValueOnce(false);

    const created = await writeFileWithConfirmation(target, 'content-b');

    expect(created).toBe(false);
    expect(fs.readFileSync(target, 'utf8')).toBe('original');
  });

  it('backs up the existing file before overwriting when confirmed', async () => {
    const target = path.join(tmpDir, 'docker-compose.yml');
    fs.writeFileSync(target, 'original');
    mockedConfirm.mockResolvedValueOnce(true).mockResolvedValueOnce(true);

    const created = await writeFileWithConfirmation(target, 'content-c');

    expect(created).toBe(true);
    expect(fs.readFileSync(target, 'utf8')).toBe('content-c');

    const backupFiles = fs.readdirSync(tmpDir).filter((name) => name.includes('.bak.'));
    expect(backupFiles).toHaveLength(1);
    expect(fs.readFileSync(path.join(tmpDir, backupFiles[0]), 'utf8')).toBe('original');
  });

  it('overwrites without a backup when the user declines to back up', async () => {
    const target = path.join(tmpDir, 'docker-compose.yml');
    fs.writeFileSync(target, 'original');
    mockedConfirm.mockResolvedValueOnce(true).mockResolvedValueOnce(false);

    const created = await writeFileWithConfirmation(target, 'content-d');

    expect(created).toBe(true);
    expect(fs.readFileSync(target, 'utf8')).toBe('content-d');

    const backupFiles = fs.readdirSync(tmpDir).filter((name) => name.includes('.bak.'));
    expect(backupFiles).toHaveLength(0);
  });
});
