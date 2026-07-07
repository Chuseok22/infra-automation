import { describe, it, expect, vi, afterEach } from 'vitest';
import { logger } from '../../src/lib/logger.js';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('logger', () => {
  it('info writes the message followed by a newline', () => {
    const spy = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    logger.info('hello');
    expect(spy).toHaveBeenCalledWith('hello\n');
  });

  it('section prints a banner containing the title', () => {
    const spy = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    logger.section('설치할 DB');
    const output = spy.mock.calls.map((call) => call[0]).join('');
    expect(output).toContain('설치할 DB');
  });
});
