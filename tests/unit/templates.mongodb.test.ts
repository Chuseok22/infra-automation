// tests/unit/templates.mongodb.test.ts
import { describe, it, expect } from 'vitest';
import { renderMongoCompose } from '../../src/commands/docker-db/templates/mongodb.js';

describe('renderMongoCompose', () => {
  const config = {
    rootUsername: 'root',
    rootPassword: 'mongodb_password',
    hostPort: 27017,
    imageName: 'mongo:8.0',
    containerName: 'mongodb',
  };

  it('embeds config values and the double-dollar-escaped healthcheck', () => {
    const compose = renderMongoCompose(config);
    expect(compose).toContain('image: mongo:8.0');
    expect(compose).toContain("MONGO_INITDB_ROOT_PASSWORD: 'mongodb_password'");
    expect(compose).toContain('- "27017:27017"');
    expect(compose).toContain('- ../../volumes/mongodb/db:/data/db');
    expect(compose).toContain('- ../../volumes/mongodb/configdb:/data/configdb');
    expect(compose).toContain(
      'mongosh --quiet --username \\"$${MONGO_INITDB_ROOT_USERNAME}\\" --password \\"$${MONGO_INITDB_ROOT_PASSWORD}\\"',
    );
  });
});
