import { PNG } from 'pngjs';

// Project the top, right cheek and front of an 8x8 head onto a transparent canvas.
// Each face is defined by its origin, two edge vectors, skin UV origin and lighting.
const faces = [
  [8, 32, 84, -24, 52, 36, 8, 0, 1.06],
  [8, 32, 52, 36, 0, 88, 0, 8, 0.73],
  [60, 68, 84, -24, 0, 88, 8, 8, 1],
];

export function renderHead(bytes) {
  if (bytes.length < 24 || bytes.length > 128 * 1024 || bytes.readUInt32BE(16) !== 64 ||
      ![32, 64].includes(bytes.readUInt32BE(20))) throw new Error('Invalid skin dimensions.');
  const skin = PNG.sync.read(bytes);
  const out = new PNG({ width: 152, height: 164 });
  for (const [x0, y0, ax, ay, bx, by, u, v, light] of faces) {
    const det = ax * by - ay * bx;
    for (let y = 0; y < out.height; y++) {
      for (let x = 0; x < out.width; x++) {
        const dx = x + 0.5 - x0, dy = y + 0.5 - y0;
        const s = (dx * by - dy * bx) / det;
        const t = (dy * ax - dx * ay) / det;
        if (s < 0 || s >= 1 || t < 0 || t >= 1) continue;
        const base = 4 * ((v + Math.floor(t * 8)) * 64 + u + Math.floor(s * 8));
        const hat = base + 32 * 4;
        const alpha = skin.data[hat + 3] / 255;
        const pixel = 4 * (y * out.width + x);
        for (let c = 0; c < 3; c++) {
          const color = skin.data[base + c] * (1 - alpha) + skin.data[hat + c] * alpha;
          out.data[pixel + c] = Math.min(255, Math.round(color * light));
        }
        out.data[pixel + 3] = 255;
      }
    }
  }
  return PNG.sync.write(out);
}

export function createPreviewer(request = fetch) {
  const cache = new Map();
  let active = 0;
  async function download(texture) {
    active++;
    try {
      const response = await request('https://textures.minecraft.net/texture/' + texture, {
        signal: AbortSignal.timeout(5000), redirect: 'error',
      });
      if (!response.ok) throw new Error('Texture unavailable.');
      return renderHead(Buffer.from(await response.arrayBuffer()));
    } finally {
      active--;
    }
  }
  return function preview(texture) {
    if (!/^[a-f0-9]{32,64}$/i.test(texture)) return null;
    if (cache.has(texture)) return cache.get(texture);
    if (active >= 16) return null;
    if (cache.size >= 512) cache.delete(cache.keys().next().value);
    // Share pending requests. A failed image must never hide a working head link.
    const pending = download(texture).catch(() => {
      cache.delete(texture);
      return null;
    });
    cache.set(texture, pending);
    return pending;
  };
}
