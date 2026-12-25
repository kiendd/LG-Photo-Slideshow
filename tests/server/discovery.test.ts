import { createSocket } from 'node:dgram';
import { describe, expect, it } from 'vitest';
import { DISCOVERY_MAGIC, DiscoveryServer } from '../../server/src/discovery.js';

describe('UDP LAN discovery server', () => {
  it('responds with JSON metadata to LG_SLIDESHOW_DISCOVER_V1 and ignores unknown packets', async () => {
    const server = new DiscoveryServer({
      httpPort: 3456,
      discoveryPort: 0,
      getStatus: () => ({ state: 'ready', photoCount: 42 })
    });
    await server.start();
    const port = server.getPort();
    expect(port).toBeGreaterThan(0);

    const client = createSocket('udp4');
    try {
      const response = await new Promise<string>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Discovery timeout')), 1500);
        client.on('message', (msg) => {
          clearTimeout(timer);
          resolve(msg.toString('utf8'));
        });
        client.send(Buffer.from('UNKNOWN_PACKET', 'utf8'), port, '127.0.0.1');
        client.send(Buffer.from(DISCOVERY_MAGIC, 'utf8'), port, '127.0.0.1');
      });

      const parsed = JSON.parse(response) as {
        service: string;
        version: string;
        url: string;
        port: number;
        state: string;
        photoCount: number;
      };
      expect(parsed.service).toBe('lg-slideshow');
      expect(parsed.version).toBe('1');
      expect(parsed.url).toMatch(/^http:\/\/.+:3456$/);
      expect(parsed.port).toBe(3456);
      expect(parsed.state).toBe('ready');
      expect(parsed.photoCount).toBe(42);
    } finally {
      client.close();
      await server.stop();
      expect(server.getPort()).toBe(0);
    }
  });
});
