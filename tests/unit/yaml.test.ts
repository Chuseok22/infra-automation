import { describe, it, expect } from 'vitest';
import { composeEnvValue, yamlSingleQuote } from '../../src/lib/yaml.js';

describe('yamlSingleQuote', () => {
  it('wraps a plain value in single quotes', () => {
    expect(yamlSingleQuote('postgres_password')).toBe("'postgres_password'");
  });

  it('escapes embedded single quotes by doubling them', () => {
    expect(yamlSingleQuote("o'brien's")).toBe("'o''brien''s'");
  });
});

describe('composeEnvValue', () => {
  it('doubles dollar signs so docker compose does not interpolate them', () => {
    expect(composeEnvValue("a$b$'c")).toBe("'a$$b$$''c'");
  });
});
