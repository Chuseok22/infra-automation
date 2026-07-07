// src/commands/docker-db/templates/postgres.ts
import { yamlSingleQuote } from '../../../lib/yaml.js';
import type { PostgresConfig } from '../../../lib/types.js';

export function renderPostgresDockerfile(): string {
  return `FROM postgres:17-bookworm

ENV TZ=Asia/Seoul

ARG PGVECTOR_VERSION=v0.8.2

# PostgreSQL 17 기반 로컬 개발용 이미지
# - pgvector: 소스 빌드 방식으로 설치
# - PostGIS: PostgreSQL 17용 Debian 패키지로 설치
# - postgis: shp2pgsql, raster2pgsql 등 CLI 도구 사용 목적
# - make OPTFLAGS="": 다른 CPU 환경에서 Illegal instruction 가능성 감소
# - 빌드 후 불필요한 빌드 도구 제거
RUN apt-get update && \\
    apt-get install -y --no-install-recommends \\
        ca-certificates \\
        git \\
        build-essential \\
        postgresql-server-dev-17 \\
        postgresql-17-postgis-3 \\
        postgresql-17-postgis-3-scripts \\
        postgis && \\
    update-ca-certificates && \\
    git clone --depth 1 --branch "\${PGVECTOR_VERSION}" https://github.com/pgvector/pgvector.git /tmp/pgvector && \\
    cd /tmp/pgvector && \\
    make OPTFLAGS="" && \\
    make install && \\
    rm -rf /tmp/pgvector && \\
    apt-get remove --purge -y \\
        build-essential \\
        git \\
        postgresql-server-dev-17 && \\
    apt-get autoremove -y && \\
    apt-get clean && \\
    rm -rf /var/lib/apt/lists/*
`;
}

export function renderPostgresCompose(config: PostgresConfig): string {
  const passwordYaml = yamlSingleQuote(config.password);

  return `services:
  postgres:
    build:
      context: .
      dockerfile: Dockerfile

    image: ${config.imageName}
    container_name: ${config.containerName}
    restart: unless-stopped

    environment:
      TZ: Asia/Seoul
      POSTGRES_USER: ${config.user}
      POSTGRES_PASSWORD: ${passwordYaml}
      POSTGRES_DB: ${config.database}
      PGDATA: /var/lib/postgresql/data/pgdata

    ports:
      - "${config.hostPort}:5432"

    volumes:
      - ../../volumes/postgres:/var/lib/postgresql/data

    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U ${config.user} -d ${config.database}"]
      interval: 10s
      timeout: 5s
      retries: 5
`;
}
