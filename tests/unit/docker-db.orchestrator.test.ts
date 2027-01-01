import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../src/commands/docker-db/wizard.js', () => ({ runWizard: vi.fn() }));
vi.mock('../../src/commands/docker-db/postgres.js', () => ({
  writePostgresFiles: vi.fn(),
  maybeCreatePostgresExtensions: vi.fn(),
}));
vi.mock('../../src/commands/docker-db/mongodb.js', () => ({ writeMongoCompose: vi.fn() }));
vi.mock('../../src/commands/docker-db/redis.js', () => ({ writeRedisCompose: vi.fn() }));
vi.mock('../../src/commands/docker-db/rabbitmq.js', () => ({ writeRabbitmqFiles: vi.fn() }));
vi.mock('../../src/lib/docker.js', () => ({ detectDockerCompose: vi.fn(), runComposeUp: vi.fn() }));
vi.mock('../../src/lib/fs-utils.js', () => ({ ensureDirectories: vi.fn() }));

import path from 'node:path';
import { runDockerDbCommand } from '../../src/commands/docker-db/index.js';
import { maybeCreatePostgresExtensions, writePostgresFiles } from '../../src/commands/docker-db/postgres.js';
import { writeMongoCompose } from '../../src/commands/docker-db/mongodb.js';
import { writeRedisCompose } from '../../src/commands/docker-db/redis.js';
import { writeRabbitmqFiles } from '../../src/commands/docker-db/rabbitmq.js';
import { runWizard, type InstallPlan } from '../../src/commands/docker-db/wizard.js';
import { detectDockerCompose, runComposeUp } from '../../src/lib/docker.js';
import { ensureDirectories } from '../../src/lib/fs-utils.js';
import { resolveInstallPaths } from '../../src/lib/install-root.js';

const paths = resolveInstallPaths('/srv/data');
const fullPlan: InstallPlan = {
  paths,
  selection: { postgres: true, mongodb: true, redis: true, rabbitmq: true },
  postgresConfig: {
    user: 'root', password: 'p', database: 'postgres', hostPort: 5999, imageName: 'pg', containerName: 'postgres',
  },
  mongoConfig: { rootUsername: 'root', rootPassword: 'p', hostPort: 27017, imageName: 'mongo', containerName: 'mongodb' },
  redisConfig: {
    password: 'p', hostPort: 6999, imageName: 'redis', containerName: 'redis', bindMode: 'local', aofEnabled: true,
  },
  rabbitmqConfig: {
    user: 'root', password: 'p', amqpPort: 5672, managementPort: 15672, imageName: 'rabbitmq', containerName: 'rabbitmq',
  },
  runContainers: true,
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(detectDockerCompose).mockReturnValue(['docker', 'compose']);
  for (const write of [writePostgresFiles, writeMongoCompose, writeRedisCompose, writeRabbitmqFiles]) {
    vi.mocked(write as typeof writePostgresFiles).mockResolvedValue(true);
  }
});

describe('runDockerDbCommand', () => {
  it('creates nothing when the wizard is cancelled', async () => {
    vi.mocked(runWizard).mockResolvedValue(undefined);
    await runDockerDbCommand();
    expect(vi.mocked(ensureDirectories)).not.toHaveBeenCalled();
    expect(vi.mocked(writeRedisCompose)).not.toHaveBeenCalled();
    expect(vi.mocked(runComposeUp)).not.toHaveBeenCalled();
  });

  it('writes and runs every service under the chosen root, building only postgres', async () => {
    vi.mocked(runWizard).mockResolvedValue(fullPlan);
    await runDockerDbCommand();

    expect(vi.mocked(ensureDirectories)).toHaveBeenCalledWith(fullPlan.selection, paths);
    expect(vi.mocked(writeRabbitmqFiles)).toHaveBeenCalledWith(fullPlan.rabbitmqConfig, paths);
    expect(vi.mocked(runComposeUp).mock.calls).toEqual(
      ['postgres', 'mongodb', 'redis', 'rabbitmq'].map((name) => [
        ['docker', 'compose'], path.join(paths.composeRoot, name), name === 'postgres',
      ]),
    );
    expect(vi.mocked(maybeCreatePostgresExtensions)).toHaveBeenCalledWith(fullPlan.postgresConfig);
  });

  it('only writes files when the user chose not to run containers', async () => {
    vi.mocked(runWizard).mockResolvedValue({ ...fullPlan, runContainers: false });
    await runDockerDbCommand();
    expect(vi.mocked(writePostgresFiles)).toHaveBeenCalled();
    expect(vi.mocked(runComposeUp)).not.toHaveBeenCalled();
    expect(vi.mocked(maybeCreatePostgresExtensions)).not.toHaveBeenCalled();
  });

  it('runs the kept compose file but does not use or print the new inputs when overwriting is declined', async () => {
    const output = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    vi.mocked(runWizard).mockResolvedValue(fullPlan);
    vi.mocked(writePostgresFiles).mockResolvedValue(false);
    await runDockerDbCommand();
    const printed = output.mock.calls.map((call) => call[0]).join('');
    output.mockRestore();

    expect(vi.mocked(runComposeUp)).toHaveBeenCalledTimes(4);
    expect(vi.mocked(maybeCreatePostgresExtensions)).not.toHaveBeenCalled();
    expect(printed).not.toContain('5999');
    expect(printed).toContain('기존 docker-compose.yml을 유지했습니다');
    expect(printed).toContain(path.join(paths.composeRoot, 'postgres', 'docker-compose.yml'));
    expect(printed).toContain('6999');
  });
});
