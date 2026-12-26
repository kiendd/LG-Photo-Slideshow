import { resolve, join } from 'node:path';
import { createAppServer } from './app.js';
import { DiskLruCache } from './cache.js';
import { DEFAULT_DISCOVERY_PORT, DiscoveryServer } from './discovery.js';
import { SseHub } from './events.js';
import { FocalAnalyzer } from './focal-analyzer.js';
import { LocationResolver } from './geocoder.js';
import { getLanIpv4Addresses } from './network.js';
import { LivePhotoProcessor } from './live-photo.js';
import { ImageResizer } from './resizer.js';
import { CachePrewarmer } from './prewarmer.js';
import { SettingsStore } from './settings-store.js';
import { UsbWatcher } from './watcher.js';

async function main(): Promise<void> {
  const rawUsbRoot = (process.env.USB_ROOT ?? 'auto').trim();
  const usbRoot =
    !rawUsbRoot || rawUsbRoot.toLowerCase() === 'auto' ? 'auto' : resolve(rawUsbRoot);
  const dataDir = resolve(process.env.DATA_DIR ?? './data');
  const port = Number(process.env.PORT ?? 3456);
  const discoveryPort = Number(process.env.DISCOVERY_PORT ?? DEFAULT_DISCOVERY_PORT);
  const cacheMaxMb = Number(process.env.CACHE_MAX_MB ?? 512);
  const maxConcurrency = Number(process.env.MAX_CONCURRENCY ?? 1);
  const tvDistDir = resolve(process.env.TV_DIST_DIR ?? join(process.cwd(), 'dist/tv-app'));
  const mobileDistDir = resolve(
    process.env.MOBILE_DIST_DIR ?? join(process.cwd(), 'dist/mobile-ui')
  );

  const settingsStore = new SettingsStore(dataDir);
  await settingsStore.load();

  const cache = new DiskLruCache(join(dataDir, 'cache'), cacheMaxMb * 1024 * 1024);
  await cache.init();

  const resizer = new ImageResizer({
    cache,
    maxConcurrency,
    backend: 'auto'
  });

  const livePhotoProcessor = new LivePhotoProcessor({
    cache,
    maxConcurrency: 1
  });

  const watcher = new UsbWatcher(usbRoot, {
    pollIntervalMs: 3000,
    debounceMs: 500
  });
  await watcher.start();

  const sseHub = new SseHub(10000);
  const locationResolver = new LocationResolver({
    dataDir,
    enableOnline: process.env.DISABLE_ONLINE_GEOCODE !== '1',
    onResolved: () => {
      const snap = watcher.getSnapshot();
      sseHub.broadcast('library:updated', {
        photoCount: snap.photos.length,
        folderCount: snap.folders.length,
        updatedAt: new Date().toISOString()
      });
    }
  });
  await locationResolver.load();

  const focalAnalyzer = new FocalAnalyzer({
    dataDir,
    yieldMs: 120
  });
  await focalAnalyzer.load();

  const prewarmer = new CachePrewarmer({
    watcher,
    settingsStore,
    resizer,
    yieldMs: 150,
    onProgress: (progress) => {
      sseHub.broadcast('source:status', {
        ...watcher.getStatus(),
        cacheProgress: progress
      });
    }
  });
  prewarmer.start();

  const server = createAppServer({
    watcher,
    settingsStore,
    resizer,
    livePhotoProcessor,
    sseHub,
    prewarmer,
    locationResolver,
    focalAnalyzer,
    tvDistDir,
    mobileDistDir
  });

  const discoveryServer = new DiscoveryServer({
    httpPort: port,
    discoveryPort,
    getStatus: () => {
      const s = watcher.getStatus();
      return { state: s.state, photoCount: s.photoCount };
    }
  });
  await discoveryServer.start().catch((err) => {
    console.warn('UDP discovery disabled:', err instanceof Error ? err.message : String(err));
  });

  server.listen(port, '0.0.0.0', () => {
    const ips = getLanIpv4Addresses();
    const currentStatus = watcher.getStatus();
    console.log('==============================================');
    console.log('  LG Slideshow Companion Server is running');
    if (usbRoot === 'auto') {
      const detected = currentStatus.state === 'ready' ? currentStatus.usbRoot : 'waiting for USB...';
      console.log(`  USB_ROOT : auto (${detected})`);
    } else {
      console.log(`  USB_ROOT : ${usbRoot}`);
    }
    console.log(`  DATA_DIR : ${dataDir}`);
    console.log(`  Cache    : max ${cacheMaxMb} MB (concurrency=${maxConcurrency})`);
    for (const ip of ips) {
      console.log(`  TV URL   : http://${ip}:${port}`);
      console.log(`  Config   : http://${ip}:${port}/config`);
    }
    console.log('==============================================');
  });

  const shutdown = () => {
    console.log('\nShutting down...');
    void discoveryServer.stop();
    focalAnalyzer.stop();
    locationResolver.stop();
    prewarmer.stop();
    sseHub.closeAll();
    watcher.stop();
    server.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 2000).unref();
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('Fatal startup error:', err);
  process.exit(1);
});
