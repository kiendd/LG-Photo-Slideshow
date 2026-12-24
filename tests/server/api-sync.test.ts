import { EventEmitter } from 'node:events';
import type { ServerResponse } from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SseHub } from '../../server/src/events.js';
import { SettingsStore } from '../../server/src/settings-store.js';
import { DEFAULT_SETTINGS } from '../../shared/settings-schema.js';

function createMockSseResponse(): ServerResponse & { chunks: string[]; ended: boolean } {
  const emitter = new EventEmitter();
  const res = Object.assign(emitter, {
    chunks: [] as string[],
    ended: false,
    headers: {} as Record<string, string>,
    statusCode: 0,
    writeHead(code: number, headers: Record<string, string>) {
      this.statusCode = code;
      this.headers = headers;
      return this;
    },
    write(chunk: string) {
      this.chunks.push(chunk);
      return true;
    },
    end() {
      this.ended = true;
      this.emit('close');
      return this;
    },
    flushHeaders() {
      // noop
    }
  });
  return res as unknown as ServerResponse & { chunks: string[]; ended: boolean };
}

describe('settings store and sse', () => {
  it('persists normalized settings across store re-instantiation', async () => {
    const dataDir = await mkdtemp(join(tmpdir(), 'lg-settings-'));
    try {
      const store1 = new SettingsStore(dataDir);
      const initial = await store1.load();
      expect(initial).toEqual(DEFAULT_SETTINGS);

      const updated = await store1.update({
        folders: ['Family/2025'],
        slideDurationSec: 20,
        transitionDurationSec: 1.5,
        layoutMode: 'grid4',
        kenBurns: true,
        overlay: { showClock: false }
      });

      expect(updated.folders).toEqual(['Family/2025']);
      expect(updated.overlay).toEqual({ showClock: false, showDate: true, showAlbum: true });

      const store2 = new SettingsStore(dataDir);
      const reloaded = await store2.load();
      expect(reloaded).toEqual(updated);
    } finally {
      await rm(dataDir, { recursive: true, force: true });
    }
  });

  it('broadcasts settings, library, and source status events to connected SSE clients', () => {
    const hub = new SseHub(60000);
    const client1 = createMockSseResponse();
    const client2 = createMockSseResponse();

    hub.addClient(client1);
    hub.addClient(client2);
    expect(hub.getClientCount()).toBe(2);

    hub.broadcast('settings:updated', { slideDurationSec: 15 });
    hub.broadcast('library:updated', { photoCount: 12 });
    hub.broadcast('source:status', { state: 'ready' });

    const out1 = client1.chunks.join('');
    expect(out1).toContain('event: settings:updated');
    expect(out1).toContain('"slideDurationSec":15');
    expect(out1).toContain('event: library:updated');
    expect(out1).toContain('event: source:status');

    client1.emit('close');
    expect(hub.getClientCount()).toBe(1);
    hub.closeAll();
    expect(hub.getClientCount()).toBe(0);
  });
});
