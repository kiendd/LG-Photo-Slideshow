import { createSocket, type Socket } from 'node:dgram';
import type { SourceStatusState } from '../../shared/types.js';
import { getLanIpv4Addresses } from './network.js';

export const DISCOVERY_MAGIC = 'LG_SLIDESHOW_DISCOVER_V1';
export const DEFAULT_DISCOVERY_PORT = 41234;

export interface DiscoveryServerOptions {
  httpPort: number;
  discoveryPort?: number;
  getStatus: () => { state: SourceStatusState; photoCount: number };
  onWarn?: (message: string) => void;
}

export class DiscoveryServer {
  private readonly httpPort: number;
  private readonly requestedPort: number;
  private readonly getStatus: () => { state: SourceStatusState; photoCount: number };
  private readonly onWarn: (message: string) => void;
  private socket: Socket | null = null;
  private boundPort = 0;

  constructor(options: DiscoveryServerOptions) {
    this.httpPort = options.httpPort;
    this.requestedPort = options.discoveryPort ?? DEFAULT_DISCOVERY_PORT;
    this.getStatus = options.getStatus;
    this.onWarn = options.onWarn ?? ((msg: string) => console.warn(msg));
  }

  getPort(): number {
    return this.boundPort;
  }

  async start(): Promise<void> {
    if (this.socket) return;
    const sock = createSocket({ type: 'udp4', reuseAddr: true });

    sock.on('error', (err) => {
      this.onWarn(`UDP discovery socket error: ${err.message}`);
    });

    sock.on('message', (msg, rinfo) => {
      const text = msg.toString('utf8').trim();
      if (text !== DISCOVERY_MAGIC) return;

      const status = this.getStatus();
      const ip = getLanIpv4Addresses()[0] ?? '127.0.0.1';
      const payload = JSON.stringify({
        service: 'lg-slideshow',
        version: '1',
        url: `http://${ip}:${this.httpPort}`,
        port: this.httpPort,
        state: status.state,
        photoCount: status.photoCount
      });
      sock.send(Buffer.from(payload, 'utf8'), rinfo.port, rinfo.address, () => {});
    });

    await new Promise<void>((resolve, reject) => {
      const onErr = (err: Error) => {
        sock.off('listening', onListen);
        reject(err);
      };
      const onListen = () => {
        sock.off('error', onErr);
        const addr = sock.address();
        this.boundPort = typeof addr === 'object' && addr ? addr.port : 0;
        resolve();
      };
      sock.once('error', onErr);
      sock.once('listening', onListen);
      sock.bind(this.requestedPort, '0.0.0.0');
    });

    this.socket = sock;
  }

  async stop(): Promise<void> {
    const sock = this.socket;
    this.socket = null;
    this.boundPort = 0;
    if (!sock) return;
    await new Promise<void>((resolve) => {
      sock.close(() => resolve());
    });
  }
}
