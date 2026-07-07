import { describe, it, expect } from 'vitest';
import {
  isValidIdentifier,
  isValidContainerName,
  isValidImageName,
  isValidExtensionName,
  isValidPort,
} from '../../src/lib/validators.js';

describe('isValidIdentifier', () => {
  it('accepts letters, digits, underscore not starting with a digit', () => {
    expect(isValidIdentifier('root')).toBe(true);
    expect(isValidIdentifier('_private')).toBe(true);
    expect(isValidIdentifier('db_1')).toBe(true);
  });

  it('rejects values starting with a digit or containing invalid characters', () => {
    expect(isValidIdentifier('1db')).toBe(false);
    expect(isValidIdentifier('my-db')).toBe(false);
    expect(isValidIdentifier('')).toBe(false);
  });
});

describe('isValidContainerName', () => {
  it('accepts alphanumeric-start names with dot/underscore/hyphen', () => {
    expect(isValidContainerName('postgres')).toBe(true);
    expect(isValidContainerName('postgres-1.local_db')).toBe(true);
  });

  it('rejects names starting with a symbol', () => {
    expect(isValidContainerName('-postgres')).toBe(false);
    expect(isValidContainerName('.postgres')).toBe(false);
  });
});

describe('isValidImageName', () => {
  it('accepts registry/name:tag style values', () => {
    expect(isValidImageName('postgres-chuseok22:17-pgvector-postgis')).toBe(true);
    expect(isValidImageName('mongo:8.0')).toBe(true);
  });

  it('rejects values starting with a symbol', () => {
    expect(isValidImageName(':mongo')).toBe(false);
  });
});

describe('isValidExtensionName', () => {
  it('accepts letters, digits, underscore, hyphen not starting with a digit', () => {
    expect(isValidExtensionName('vector')).toBe(true);
    expect(isValidExtensionName('uuid-ossp')).toBe(true);
  });

  it('rejects values starting with a digit', () => {
    expect(isValidExtensionName('1vector')).toBe(false);
  });
});

describe('isValidPort', () => {
  it('accepts integers between 1 and 65535', () => {
    expect(isValidPort('1')).toBe(true);
    expect(isValidPort('5432')).toBe(true);
    expect(isValidPort('65535')).toBe(true);
  });

  it('rejects non-numeric values and out-of-range ports', () => {
    expect(isValidPort('0')).toBe(false);
    expect(isValidPort('65536')).toBe(false);
    expect(isValidPort('abc')).toBe(false);
    expect(isValidPort('54.32')).toBe(false);
  });
});
