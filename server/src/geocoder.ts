import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { PhotoItem } from '../../shared/types.js';

type GazetteerEntry = readonly [lat: number, lon: number, label: string, radiusKm: number];

// Embedded offline gazetteer: Vietnamese tourist hubs + 63 provinces/municipalities + major world cities
const GAZETTEER: readonly GazetteerEntry[] = [
  // Key Vietnamese tourist destinations (tighter radius takes precedence naturally when closer)
  [11.9404, 108.4583, 'Đà Lạt, Lâm Đồng', 30],
  [10.2899, 103.9840, 'Phú Quốc, Kiên Giang', 35],
  [15.8801, 108.3380, 'Hội An, Quảng Nam', 20],
  [22.3364, 103.8438, 'Sa Pa, Lào Cai', 25],
  [20.9599, 107.0425, 'Hạ Long, Quảng Ninh', 35],
  [12.2388, 109.1967, 'Nha Trang, Khánh Hòa', 30],
  [13.7830, 109.2197, 'Quy Nhơn, Bình Định', 30],
  [10.9333, 108.2872, 'Mũi Né, Bình Thuận', 22],
  [8.6833, 106.6000, 'Côn Đảo, Bà Rịa - Vũng Tàu', 20],
  [21.4567, 105.6431, 'Tam Đảo, Vĩnh Phúc', 18],
  [20.8400, 104.6400, 'Mộc Châu, Sơn La', 28],
  [20.7278, 107.0482, 'Cát Bà, Hải Phòng', 18],
  [17.5900, 106.2833, 'Phong Nha, Quảng Bình', 25],
  [20.2144, 105.9157, 'Tam Cốc, Ninh Bình', 18],
  [11.9255, 109.1591, 'Cam Ranh, Khánh Hòa', 25],
  [16.2500, 108.0000, 'Bà Nà Hills, Đà Nẵng', 16],
  [23.2761, 105.3600, 'Đồng Văn, Hà Giang', 30],
  [21.8490, 104.1322, 'Mù Cang Chải, Yên Bái', 28],
  [15.3833, 109.1167, 'Lý Sơn, Quảng Ngãi', 18],
  [13.0955, 109.3209, 'Tuy Hòa, Phú Yên', 30],
  [10.7000, 107.5167, 'Hồ Tràm, Bà Rịa - Vũng Tàu', 20],
  [11.3100, 106.1000, 'Tây Ninh', 45],
  // 5 centrally governed municipalities + remaining provinces of Vietnam
  [21.0285, 105.8542, 'Hà Nội', 45],
  [10.8231, 106.6297, 'TP. Hồ Chí Minh', 45],
  [16.0544, 108.2022, 'Đà Nẵng', 35],
  [20.8449, 106.6881, 'Hải Phòng', 35],
  [10.0452, 105.7469, 'Cần Thơ', 40],
  [16.4637, 107.5909, 'Huế, Thừa Thiên Huế', 40],
  [10.3460, 107.0843, 'Vũng Tàu, Bà Rịa - Vũng Tàu', 35],
  [20.2506, 105.9745, 'Ninh Bình', 35],
  [22.8233, 104.9836, 'Hà Giang', 50],
  [22.6667, 106.2500, 'Cao Bằng', 55],
  [22.1470, 105.8348, 'Bắc Kạn', 50],
  [21.8236, 105.2142, 'Tuyên Quang', 50],
  [22.4856, 103.9707, 'Lào Cai', 45],
  [21.3860, 103.0230, 'Điện Biên', 60],
  [22.3864, 103.4703, 'Lai Châu', 55],
  [21.3256, 103.9188, 'Sơn La', 55],
  [21.7168, 104.8986, 'Yên Bái', 50],
  [20.8172, 105.3376, 'Hòa Bình', 45],
  [21.5942, 105.8482, 'Thái Nguyên', 40],
  [21.8537, 106.7615, 'Lạng Sơn', 50],
  [20.9505, 107.0734, 'Quảng Ninh', 50],
  [21.2731, 106.1946, 'Bắc Giang', 40],
  [21.3228, 105.4020, 'Phú Thọ', 40],
  [21.3089, 105.6049, 'Vĩnh Phúc', 35],
  [21.1861, 106.0763, 'Bắc Ninh', 28],
  [20.9373, 106.3146, 'Hải Dương', 32],
  [20.6464, 106.0511, 'Hưng Yên', 28],
  [20.4463, 106.3366, 'Thái Bình', 32],
  [20.5453, 105.9122, 'Hà Nam', 28],
  [20.4388, 106.1621, 'Nam Định', 35],
  [19.8067, 105.7852, 'Thanh Hóa', 55],
  [18.6796, 105.6813, 'Vinh, Nghệ An', 60],
  [18.3559, 105.8877, 'Hà Tĩnh', 48],
  [17.4689, 106.6223, 'Đồng Hới, Quảng Bình', 50],
  [16.8163, 107.1003, 'Quảng Trị', 45],
  [15.5736, 108.4740, 'Tam Kỳ, Quảng Nam', 40],
  [15.1214, 108.8044, 'Quảng Ngãi', 45],
  [12.6662, 108.0378, 'Buôn Ma Thuột, Đắk Lắk', 55],
  [13.9833, 108.0000, 'Pleiku, Gia Lai', 55],
  [14.3545, 108.0076, 'Kon Tum', 55],
  [12.0042, 107.6907, 'Đắk Nông', 50],
  [11.5480, 107.8077, 'Bảo Lộc, Lâm Đồng', 30],
  [11.5643, 108.9886, 'Phan Rang, Ninh Thuận', 40],
  [10.9289, 108.1021, 'Phan Thiết, Bình Thuận', 40],
  [11.7512, 106.7235, 'Bình Phước', 50],
  [11.1667, 106.6667, 'Bình Dương', 32],
  [10.9574, 106.8427, 'Biên Hòa, Đồng Nai', 38],
  [10.5333, 106.4167, 'Long An', 38],
  [10.3600, 106.3600, 'Mỹ Tho, Tiền Giang', 35],
  [10.2434, 106.3756, 'Bến Tre', 35],
  [9.9347, 106.3453, 'Trà Vinh', 35],
  [10.2537, 105.9722, 'Vĩnh Long', 32],
  [10.4596, 105.6329, 'Đồng Tháp', 40],
  [10.3864, 105.4352, 'Long Xuyên, An Giang', 45],
  [10.0125, 105.0809, 'Rạch Giá, Kiên Giang', 45],
  [9.7845, 105.4701, 'Hậu Giang', 32],
  [9.6037, 105.9800, 'Sóc Trăng', 38],
  [9.2941, 105.7278, 'Bạc Liêu', 38],
  [9.1768, 105.1524, 'Cà Mau', 50],
  // Major international destinations
  [35.6762, 139.6503, 'Tokyo, Nhật Bản', 55],
  [34.6937, 135.5023, 'Osaka, Nhật Bản', 45],
  [35.0116, 135.7681, 'Kyoto, Nhật Bản', 35],
  [43.0618, 141.3545, 'Sapporo, Nhật Bản', 45],
  [33.5902, 130.4017, 'Fukuoka, Nhật Bản', 40],
  [37.5665, 126.9780, 'Seoul, Hàn Quốc', 50],
  [35.1796, 129.0756, 'Busan, Hàn Quốc', 40],
  [33.4996, 126.5312, 'Jeju, Hàn Quốc', 35],
  [13.7563, 100.5018, 'Bangkok, Thái Lan', 50],
  [18.7883, 98.9853, 'Chiang Mai, Thái Lan', 45],
  [7.8804, 98.3923, 'Phuket, Thái Lan', 35],
  [12.9236, 100.8825, 'Pattaya, Thái Lan', 30],
  [1.3521, 103.8198, 'Singapore', 30],
  [3.1390, 101.6869, 'Kuala Lumpur, Malaysia', 45],
  [5.4164, 100.3327, 'Penang, Malaysia', 30],
  [-8.4095, 115.1889, 'Bali, Indonesia', 45],
  [-6.2088, 106.8456, 'Jakarta, Indonesia', 50],
  [14.5995, 120.9842, 'Manila, Philippines', 45],
  [13.4125, 103.8670, 'Siem Reap, Campuchia', 35],
  [11.5564, 104.9282, 'Phnom Penh, Campuchia', 40],
  [17.9757, 102.6331, 'Viêng Chăn, Lào', 40],
  [19.8833, 102.1347, 'Luang Prabang, Lào', 35],
  [25.0330, 121.5654, 'Đài Bắc, Đài Loan', 40],
  [24.1477, 120.6736, 'Đài Trung, Đài Loan', 35],
  [22.6273, 120.3014, 'Cao Hùng, Đài Loan', 35],
  [22.3193, 114.1694, 'Hồng Kông', 30],
  [22.1987, 113.5439, 'Ma Cao', 15],
  [31.2304, 121.4737, 'Thượng Hải, Trung Quốc', 55],
  [39.9042, 116.4074, 'Bắc Kinh, Trung Quốc', 60],
  [23.1291, 113.2644, 'Quảng Châu, Trung Quốc', 50],
  [22.5431, 114.0579, 'Thâm Quyến, Trung Quốc', 45],
  [30.5728, 104.0668, 'Thành Đô, Trung Quốc', 55],
  [26.8721, 100.2298, 'Lệ Giang, Trung Quốc', 45],
  [28.6139, 77.2090, 'New Delhi, Ấn Độ', 55],
  [19.0760, 72.8777, 'Mumbai, Ấn Độ', 50],
  [25.2048, 55.2708, 'Dubai, UAE', 50],
  [41.0082, 28.9784, 'Istanbul, Thổ Nhĩ Kỳ', 50],
  [48.8566, 2.3522, 'Paris, Pháp', 50],
  [51.5072, -0.1276, 'London, Anh', 55],
  [52.5200, 13.4050, 'Berlin, Đức', 50],
  [48.1351, 11.5820, 'Munich, Đức', 45],
  [41.9028, 12.4964, 'Rome, Ý', 45],
  [45.4408, 12.3155, 'Venice, Ý', 30],
  [45.4642, 9.1900, 'Milan, Ý', 45],
  [43.7696, 11.2558, 'Florence, Ý', 35],
  [40.4168, -3.7038, 'Madrid, Tây Ban Nha', 50],
  [41.3874, 2.1686, 'Barcelona, Tây Ban Nha', 45],
  [52.3676, 4.9041, 'Amsterdam, Hà Lan', 40],
  [50.0755, 14.4378, 'Prague, Séc', 40],
  [48.2082, 16.3738, 'Vienna, Áo', 40],
  [47.3769, 8.5417, 'Zurich, Thụy Sĩ', 40],
  [46.5197, 6.6323, 'Lausanne, Thụy Sĩ', 30],
  [46.6863, 7.8632, 'Interlaken, Thụy Sĩ', 30],
  [55.6761, 12.5683, 'Copenhagen, Đan Mạch', 40],
  [59.3293, 18.0686, 'Stockholm, Thụy Điển', 45],
  [37.9838, 23.7275, 'Athens, Hy Lạp', 40],
  [36.3932, 25.4615, 'Santorini, Hy Lạp', 25],
  [55.7558, 37.6173, 'Moscow, Nga', 60],
  [-33.8688, 151.2093, 'Sydney, Úc', 55],
  [-37.8136, 144.9631, 'Melbourne, Úc', 55],
  [-27.4705, 153.0260, 'Brisbane, Úc', 50],
  [-36.8509, 174.7645, 'Auckland, New Zealand', 45],
  [40.7128, -74.0060, 'New York, Mỹ', 60],
  [34.0522, -118.2437, 'Los Angeles, Mỹ', 60],
  [37.7749, -122.4194, 'San Francisco, Mỹ', 50],
  [36.1699, -115.1398, 'Las Vegas, Mỹ', 45],
  [47.6062, -122.3321, 'Seattle, Mỹ', 50],
  [41.8781, -87.6298, 'Chicago, Mỹ', 55],
  [21.3099, -157.8581, 'Honolulu, Mỹ', 40],
  [43.6532, -79.3832, 'Toronto, Canada', 55],
  [49.2827, -123.1207, 'Vancouver, Canada', 50],
  [-22.9068, -43.1729, 'Rio de Janeiro, Brazil', 50]
];

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function lookupOfflineLocation(lat: number, lon: number): string | undefined {
  let bestLabel: string | undefined;
  let bestDist = Infinity;
  for (let i = 0; i < GAZETTEER.length; i++) {
    const [eLat, eLon, label, radiusKm] = GAZETTEER[i];
    const dist = haversineKm(lat, lon, eLat, eLon);
    if (dist <= radiusKm && dist < bestDist) {
      bestDist = dist;
      bestLabel = label;
    }
  }
  return bestLabel;
}

function gridKey(lat: number, lon: number): string {
  return `${lat.toFixed(2)},${lon.toFixed(2)}`;
}

function formatNominatimAddress(payload: unknown): string | undefined {
  if (!payload || typeof payload !== 'object') return undefined;
  const obj = payload as { address?: Record<string, string | undefined>; display_name?: string };
  const addr = obj.address;
  if (addr) {
    const local = addr.suburb || addr.quarter || addr.neighbourhood || addr.town || addr.village;
    const area = addr.city || addr.city_district || addr.county || addr.state;
    const parts: string[] = [];
    if (local) parts.push(local);
    if (area && area !== local) parts.push(area);
    if (parts.length > 0) return parts.join(', ');
    if (addr.country) return addr.country;
  }
  return undefined;
}

export interface LocationResolverOptions {
  dataDir: string;
  enableOnline?: boolean;
  minIntervalMs?: number;
  fetchImpl?: typeof fetch;
  onResolved?: (key: string, label: string) => void;
}

export class LocationResolver {
  private readonly cachePath: string;
  private readonly dataDir: string;
  private readonly enableOnline: boolean;
  private readonly minIntervalMs: number;
  private readonly fetchImpl: typeof fetch;
  private readonly onResolved?: (key: string, label: string) => void;

  private cache: Record<string, string> = {};
  private revision = 0;
  private queue: Array<{ key: string; lat: number; lon: number }> = [];
  private queuedOrAttempted = new Set<string>();
  private working = false;
  private stopped = false;
  private lastRequestMs = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(options: LocationResolverOptions) {
    this.dataDir = options.dataDir;
    this.cachePath = join(options.dataDir, 'geocode-cache.json');
    this.enableOnline = options.enableOnline ?? true;
    this.minIntervalMs = options.minIntervalMs ?? 1100;
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch.bind(globalThis);
    this.onResolved = options.onResolved;
  }

  getRevision(): number {
    return this.revision;
  }

  async load(): Promise<void> {
    try {
      const raw = await readFile(this.cachePath, 'utf8');
      const parsed = JSON.parse(raw) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const next: Record<string, string> = {};
        for (const [k, v] of Object.entries(parsed)) {
          if (typeof v === 'string' && v.trim()) {
            next[k] = v;
          }
        }
        this.cache = next;
      }
    } catch {
      this.cache = {};
    }
  }

  private async persist(): Promise<void> {
    try {
      await mkdir(this.dataDir, { recursive: true });
      const tmp = `${this.cachePath}.tmp`;
      await writeFile(tmp, JSON.stringify(this.cache, null, 2), 'utf8');
      await rename(tmp, this.cachePath);
    } catch {
      // Ignore transient disk errors
    }
  }

  stop(): void {
    this.stopped = true;
    this.queue = [];
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  resolveImmediate(lat: number, lon: number): string | undefined {
    const key = gridKey(lat, lon);
    if (key in this.cache) {
      return this.cache[key];
    }

    if (this.enableOnline && !this.stopped && !this.queuedOrAttempted.has(key)) {
      this.queuedOrAttempted.add(key);
      this.queue.push({ key, lat, lon });
      this.scheduleNext();
    }

    return lookupOfflineLocation(lat, lon);
  }

  enrichPhoto(photo: PhotoItem): PhotoItem {
    if (!photo.gps) return photo;
    const loc = this.resolveImmediate(photo.gps.lat, photo.gps.lon);
    if (!loc) return photo;
    return { ...photo, location: loc };
  }

  private scheduleNext(): void {
    if (this.stopped || this.working || this.queue.length === 0 || this.timer) return;
    const elapsed = Date.now() - this.lastRequestMs;
    const waitMs = Math.max(0, this.minIntervalMs - elapsed);
    this.timer = setTimeout(() => {
      this.timer = null;
      void this.processNext();
    }, waitMs);
    if (typeof this.timer.unref === 'function') {
      this.timer.unref();
    }
  }

  private async processNext(): Promise<void> {
    if (this.stopped || this.working || this.queue.length === 0) return;
    const item = this.queue.shift()!;
    this.working = true;
    this.lastRequestMs = Date.now();
    try {
      const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
        String(item.lat)
      )}&lon=${encodeURIComponent(String(item.lon))}&zoom=14&accept-language=vi`;
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      try {
        const res = await this.fetchImpl(url, {
          headers: { 'User-Agent': 'LG-Photo-Slideshow/1.0' },
          signal: controller.signal
        });
        if (res.ok) {
          const data = await res.json();
          const label = formatNominatimAddress(data);
          if (label && !this.stopped) {
            this.cache[item.key] = label;
            this.revision += 1;
            await this.persist();
            this.onResolved?.(item.key, label);
          }
        }
      } finally {
        clearTimeout(timeout);
      }
    } catch {
      // Offline or rate-limited: keep offline gazetteer label silently
    } finally {
      this.working = false;
      this.scheduleNext();
    }
  }
}
