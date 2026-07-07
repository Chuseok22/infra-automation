import { describe, it, expect, afterEach } from 'vitest';
import net from 'node:net';
import { isPortAvailable } from '../../src/lib/port-check.js';

describe('isPortAvailable', () => {
  let server: net.Server | undefined;

  afterEach(async () => {
    if (server) {
      await new Promise<void>((resolve) => server!.close(() => resolve()));
      server = undefined;
    }
  });

  it('returns true for a port nothing is listening on', async () => {
    const temp = net.createServer();
    const port = await new Promise<number>((resolve) => {
      temp.listen(0, '0.0.0.0', () => resolve((temp.address() as net.AddressInfo).port));
    });
    await new Promise<void>((resolve) => temp.close(() => resolve()));

    await expect(isPortAvailable(port)).resolves.toBe(true);
  });

  it('returns false for a port that is already in use', async () => {
    server = net.createServer();
    const port = await new Promise<number>((resolve) => {
      server!.listen(0, '0.0.0.0', () => resolve((server!.address() as net.AddressInfo).port));
    });

    await expect(isPortAvailable(port)).resolves.toBe(false);
  });
});
