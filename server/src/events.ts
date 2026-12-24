import type { ServerResponse } from 'node:http';
import type { SseEventName } from '../../shared/types.js';

export class SseHub {
  private clients = new Set<ServerResponse>();
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private readonly heartbeatMs: number;

  constructor(heartbeatMs = 10000) {
    this.heartbeatMs = heartbeatMs;
  }

  private ensureHeartbeat(): void {
    if (this.heartbeatTimer || this.heartbeatMs <= 0) return;
    this.heartbeatTimer = setInterval(() => {
      if (this.clients.size === 0) {
        this.stopHeartbeat();
        return;
      }
      this.broadcast('ping', { ts: Date.now() });
    }, this.heartbeatMs);
    if (typeof this.heartbeatTimer.unref === 'function') {
      this.heartbeatTimer.unref();
    }
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  getClientCount(): number {
    return this.clients.size;
  }

  addClient(res: ServerResponse): void {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'Access-Control-Allow-Origin': '*',
      'X-Accel-Buffering': 'no'
    });
    if (typeof res.flushHeaders === 'function') {
      res.flushHeaders();
    }
    res.write(': connected\n\n');

    this.clients.add(res);
    this.ensureHeartbeat();

    const cleanup = () => {
      this.clients.delete(res);
      if (this.clients.size === 0) {
        this.stopHeartbeat();
      }
    };
    res.on('close', cleanup);
    res.on('error', cleanup);
  }

  sendTo(res: ServerResponse, event: SseEventName, payload: unknown): void {
    try {
      res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
    } catch {
      this.clients.delete(res);
    }
  }

  broadcast(event: SseEventName, payload: unknown): void {
    const frame = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const client of Array.from(this.clients)) {
      try {
        client.write(frame);
      } catch {
        this.clients.delete(client);
      }
    }
  }

  closeAll(): void {
    this.stopHeartbeat();
    for (const client of Array.from(this.clients)) {
      this.clients.delete(client);
      try {
        client.end();
      } catch {
        // Ignore close errors
      }
    }
  }
}
