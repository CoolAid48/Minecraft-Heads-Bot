import test from 'node:test';
import assert from 'node:assert/strict';
import { PNG } from 'pngjs';
import { createPreviewer, renderHead } from '../src/preview.js';

function skin() {
  const image = new PNG({ width: 64, height: 64 });
  for (let y = 8; y < 16; y++) {
    for (let x = 40; x < 48; x++) {
      const i = (y * 64 + x) * 4;
      image.data[i] = 230;
      image.data[i + 3] = 255;
    }
  }
  return PNG.sync.write(image);
}

test('renders a transparent 3D preview with the outer skin layer', () => {
  const image = PNG.sync.read(renderHead(skin()));
  assert.equal(image.data[3], 0);
  assert.equal(image.data[(90 * image.width + 85) * 4], 230);
  assert.throws(() => renderHead(Buffer.from('error')), /dimensions/);
});

test('only valid textures are fetched and concurrent previews share one request', async () => {
  const texture = 'b'.repeat(64);
  let calls = 0;
  const preview = createPreviewer(async url => {
    calls++;
    assert.equal(url, 'https://textures.minecraft.net/texture/' + texture);
    return new Response(skin());
  });
  assert.equal(await preview('../bad'), null);
  const [a, b] = await Promise.all([preview(texture), preview(texture)]);
  assert.ok(Buffer.isBuffer(a));
  assert.equal(a, b);
  assert.equal(calls, 1);
});

test('an image failure does not throw or poison the cache', async () => {
  let n = 0;
  const preview = createPreviewer(async () => ++n === 1 ? new Response('', { status: 404 }) : new Response(skin()));
  assert.equal(await preview('f'.repeat(64)), null);
  assert.ok(await preview('f'.repeat(64)));
});
