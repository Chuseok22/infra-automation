import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expandInstallRoot, resolveInstallPaths, validateInstallRoot } from '../../src/lib/install-root.js';

let tmp: string;
beforeAll(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'infra-root-'));
});
afterAll(() => {
  fs.rmSync(tmp, { recursive: true });
});

describe('expandInstallRoot', () => {
  it('expands ~ and removes surrounding spaces and trailing separators', () => {
    expect(expandInstallRoot(' ~/my data/ ')).toBe(path.join(os.homedir(), 'my data'));
    expect(expandInstallRoot('~')).toBe(os.homedir());
    expect(expandInstallRoot(tmp + path.sep)).toBe(tmp);
  });

  it('keeps the filesystem root as an absolute path', () => {
    const { root } = path.parse(tmp);
    expect(expandInstallRoot(root)).toBe(root);
  });
});

describe('resolveInstallPaths', () => {
  it('keeps the docker-compose and volumes layout under the root', () => {
    expect(resolveInstallPaths(tmp)).toEqual({
      root: tmp,
      composeRoot: path.join(tmp, 'docker-compose'),
      volumeRoot: path.join(tmp, 'volumes'),
    });
  });
});

describe('validateInstallRoot', () => {
  it('accepts a folder that does not exist yet without creating it', () => {
    const target = path.join(tmp, 'new', 'nested');
    expect(validateInstallRoot(target)).toBe(true);
    expect(fs.existsSync(path.join(tmp, 'new'))).toBe(false);
  });

  it.each(['', 'relative/path', './data', '~someone/data'])('rejects %j', (value) => {
    expect(validateInstallRoot(value)).toContain('절대 경로');
  });

  it('rejects a path that is a file or is below a file', () => {
    const file = path.join(tmp, 'file');
    fs.writeFileSync(file, '');
    expect(validateInstallRoot(file)).toContain('파일');
    expect(validateInstallRoot(path.join(file, 'child'))).toContain('파일');
  });

  it.skipIf(process.platform === 'win32')('rejects a folder name the filesystem cannot create', () => {
    expect(validateInstallRoot(path.join(tmp, 'a'.repeat(256)))).toContain('너무 깁니다');
  });

  it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)('rejects a folder without write permission', () => {
    const locked = path.join(tmp, 'locked');
    fs.mkdirSync(locked, { mode: 0o555 });
    expect(validateInstallRoot(path.join(locked, 'data'))).toContain('쓰기 권한');
  });
});
