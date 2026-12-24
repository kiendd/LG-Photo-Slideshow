import { networkInterfaces } from 'node:os';
import QRCode from 'qrcode';

function isPrivateIpv4(addr: string): boolean {
  return (
    addr.startsWith('192.168.') ||
    addr.startsWith('10.') ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(addr)
  );
}

export function getLanIpv4Addresses(): string[] {
  const nets = networkInterfaces();
  const privateIps: string[] = [];
  const otherIps: string[] = [];

  for (const entries of Object.values(nets)) {
    if (!entries) continue;
    for (const entry of entries) {
      const family = entry.family as string | number;
      if ((family !== 'IPv4' && family !== 4) || entry.internal) continue;
      if (isPrivateIpv4(entry.address)) {
        privateIps.push(entry.address);
      } else {
        otherIps.push(entry.address);
      }
    }
  }

  const combined = [...privateIps, ...otherIps];
  return combined.length > 0 ? combined : ['127.0.0.1'];
}

export async function generateQrSvg(url: string): Promise<string> {
  return QRCode.toString(url, {
    type: 'svg',
    margin: 2,
    width: 280,
    color: {
      dark: '#111827',
      light: '#ffffff'
    }
  });
}
