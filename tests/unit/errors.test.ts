import { describe, it, expect } from 'vitest';
import { CliError } from '../../src/lib/errors.js';

describe('CliError', () => {
  it('carries the given message and a distinct name', () => {
    const error = new CliError('boom');
    expect(error.message).toBe('boom');
    expect(error.name).toBe('CliError');
    expect(error).toBeInstanceOf(Error);
  });
});
