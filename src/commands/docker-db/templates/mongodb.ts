// src/commands/docker-db/templates/mongodb.ts
import { yamlSingleQuote } from '../../../lib/yaml.js';
import type { MongoConfig } from '../../../lib/types.js';

export function renderMongoCompose(config: MongoConfig): string {
  const passwordYaml = yamlSingleQuote(config.rootPassword);

  return `services:
  mongodb:
    image: ${config.imageName}
    container_name: ${config.containerName}
    restart: unless-stopped

    environment:
      TZ: Asia/Seoul
      MONGO_INITDB_ROOT_USERNAME: ${config.rootUsername}
      MONGO_INITDB_ROOT_PASSWORD: ${passwordYaml}

    ports:
      - "${config.hostPort}:27017"

    volumes:
      - ../../volumes/mongodb/db:/data/db
      - ../../volumes/mongodb/configdb:/data/configdb

    healthcheck:
      test:
        [
          "CMD-SHELL",
          "mongosh --quiet --username \\"$\${MONGO_INITDB_ROOT_USERNAME}\\" --password \\"$\${MONGO_INITDB_ROOT_PASSWORD}\\" --authenticationDatabase admin --eval 'db.adminCommand({ ping: 1 }).ok' | grep -x 1"
        ]
      interval: 10s
      timeout: 5s
      retries: 5
`;
}
