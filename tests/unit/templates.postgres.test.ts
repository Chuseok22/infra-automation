// tests/unit/templates.postgres.test.ts
import { describe, it, expect } from 'vitest';
import { renderPostgresDockerfile, renderPostgresCompose } from '../../src/commands/docker-db/templates/postgres.js';

describe('renderPostgresDockerfile', () => {
  it('builds from postgres:17-bookworm and installs pgvector + PostGIS', () => {
    const dockerfile = renderPostgresDockerfile();
    expect(dockerfile).toContain('FROM postgres:17-bookworm');
    expect(dockerfile).toContain('ARG PGVECTOR_VERSION=v0.8.2');
    expect(dockerfile).toContain('git clone --depth 1 --branch "${PGVECTOR_VERSION}" https://github.com/pgvector/pgvector.git /tmp/pgvector');
    expect(dockerfile).toContain('postgresql-17-postgis-3');
  });
});

describe('renderPostgresCompose', () => {
  const config = {
    user: 'root',
    password: "o'brien",
    database: 'postgres',
    hostPort: 5432,
    imageName: 'postgres-chuseok22:17-pgvector-postgis',
    containerName: 'postgres',
  };

  it('embeds config values and single-quote-escapes the password', () => {
    const compose = renderPostgresCompose(config);
    expect(compose).toContain('image: postgres-chuseok22:17-pgvector-postgis');
    expect(compose).toContain('container_name: postgres');
    expect(compose).toContain("POSTGRES_PASSWORD: 'o''brien'");
    expect(compose).toContain('PGDATA: /var/lib/postgresql/data/pgdata');
    expect(compose).toContain('- "5432:5432"');
    expect(compose).toContain('- ../../volumes/postgres:/var/lib/postgresql/data');
    expect(compose).toContain('test: ["CMD-SHELL", "pg_isready -U root -d postgres"]');
  });
});
