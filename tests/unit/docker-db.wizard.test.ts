import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../../src/commands/docker-db/prompts.js', () => ({
  SERVICE_LABELS: { postgres: 'PostgreSQL', mongodb: 'MongoDB', redis: 'Redis', rabbitmq: 'RabbitMQ' },
  askFinalAction: vi.fn(),
  askInstallRoot: vi.fn(),
  askSetupMode: vi.fn(),
  selectServices: vi.fn(),
}));
vi.mock('../../src/commands/docker-db/postgres.js', () => ({ collectPostgresInputs: vi.fn() }));
vi.mock('../../src/commands/docker-db/mongodb.js', () => ({ collectMongoInputs: vi.fn() }));
vi.mock('../../src/commands/docker-db/redis.js', () => ({ collectRedisInputs: vi.fn() }));
vi.mock('../../src/commands/docker-db/rabbitmq.js', () => ({ collectRabbitmqInputs: vi.fn() }));
vi.mock('../../src/lib/docker.js', () => ({ findInstalledContainers: vi.fn() }));

import { askFinalAction, askInstallRoot, askSetupMode, selectServices } from '../../src/commands/docker-db/prompts.js';
import { collectRedisInputs } from '../../src/commands/docker-db/redis.js';
import { runWizard } from '../../src/commands/docker-db/wizard.js';
import { findInstalledContainers } from '../../src/lib/docker.js';
import { resolveInstallPaths } from '../../src/lib/install-root.js';

const redisConfig = {
  password: 'secret-value', hostPort: 6379, imageName: 'redis:8.0-alpine',
  containerName: 'redis', bindMode: 'local' as const, aofEnabled: true,
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(findInstalledContainers).mockReturnValue([]);
  vi.mocked(askInstallRoot).mockResolvedValue('/srv/data');
  vi.mocked(selectServices).mockResolvedValue({ postgres: false, mongodb: false, redis: true, rabbitmq: false });
  vi.mocked(askSetupMode).mockResolvedValue('quick');
  vi.mocked(collectRedisInputs).mockResolvedValue(redisConfig);
});

describe('runWizard', () => {
  it.each([['run', true], ['files', false]] as const)('returns the plan for %s', async (action, runContainers) => {
    vi.mocked(askFinalAction).mockResolvedValue(action);
    await expect(runWizard()).resolves.toMatchObject({
      paths: resolveInstallPaths('/srv/data'), redisConfig, runContainers,
    });
    expect(vi.mocked(collectRedisInputs)).toHaveBeenCalledWith(expect.any(Set), 'quick');
  });

  it('returns undefined when cancelled', async () => {
    vi.mocked(askFinalAction).mockResolvedValue('cancel');
    await expect(runWizard()).resolves.toBeUndefined();
  });

  it('starts over with no ports reserved when the user restarts', async () => {
    const portsAtStart: number[] = [];
    vi.mocked(collectRedisInputs).mockImplementation(async (ports) => {
      portsAtStart.push(ports.size);
      ports.add(6379);
      return redisConfig;
    });
    vi.mocked(askFinalAction).mockResolvedValueOnce('restart').mockResolvedValueOnce('run');
    await runWizard();
    expect(vi.mocked(askInstallRoot)).toHaveBeenCalledTimes(2);
    expect(portsAtStart).toEqual([0, 0]);
  });

  it('passes installed services to the selection and stops when everything is installed', async () => {
    vi.mocked(askFinalAction).mockResolvedValue('files');
    vi.mocked(findInstalledContainers).mockImplementation((name) => (name === 'postgres' ? ['postgres (/a)'] : []));
    await runWizard();
    expect(vi.mocked(selectServices)).toHaveBeenCalledWith(new Set(['postgres']));

    vi.mocked(findInstalledContainers).mockReturnValue(['x (/a)']);
    await expect(runWizard()).rejects.toThrow('모든 항목이 이미 설치되어 있습니다');
  });

  it('shows the review without the password', async () => {
    const output = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    vi.mocked(askFinalAction).mockResolvedValue('files');
    await runWizard();
    const printed = output.mock.calls.map((call) => call[0]).join('');
    output.mockRestore();
    expect(printed).toContain('/srv/data');
    expect(printed).toContain('6379');
    expect(printed).not.toContain('secret-value');
  });
});
