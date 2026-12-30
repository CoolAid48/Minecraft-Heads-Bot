import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { discordConfig, headsConfig } from '../src/config.js';
import { findHeads, headUrl, loadCatalogue, parsePage, searchUrl } from '../src/catalogue.js';

const config = { app: '01234567-1234-1234-1234-123456789abc', key: 'example-key', demo: false };
const row = { n: 'Red Apple', id: 43, u: 'a'.repeat(64), v: 'never-display' };
async function temp(t) {
  const dir = await mkdtemp(join(tmpdir(), 'head-test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

test('missing credentials fail clearly and website-only mode needs no MCH account', async () => {
  assert.throws(() => discordConfig({}), /DISCORD_TOKEN/);
  assert.throws(() => discordConfig({ DISCORD_TOKEN: 'example', DISCORD_GUILD_ID: 'xyz' }), /server ID/);
  assert.throws(() => headsConfig({ MCH_APP_UUID: 'invalid' }), /UUID/);
  assert.equal(headsConfig({}), null);
  const result = await loadCatalogue(null, { request: () => assert.fail('unexpected request') });
  assert.deepEqual(result.heads, []);
});

test('v2 flat and nested records, broken data and URLs', () => {
  const head = { id: 43, name: row.n, texture: row.u };
  assert.deepEqual(parsePage({ data: [[row]] }).items, [head]);
  assert.deepEqual(parsePage({ data: [row] }).items, [head]);
  assert.throws(() => parsePage({ data: [{ ...row, u: '../x' }] }), /usable/);
  assert.equal(headUrl(head), 'https://minecraft-heads.com/custom-heads/head/43');
  assert.equal(headUrl({ name: 'Red & Blue' }), 'https://minecraft-heads.com/custom-heads/search?searchterm=Red+%26+Blue');
  assert.equal(searchUrl('a+b', 'player'), 'https://minecraft-heads.com/player-heads/search?searchterm=a%2Bb');
});

test('search ranks exact then prefix, substring and reordered words', () => {
  const heads = ['apple red', 'a red apple', 'red apple pie', 'red apple', 'pear'].map(search => ({ search }));
  assert.deepEqual(findHeads(heads, 'Réd-Apple'), [heads[3], heads[2], heads[1], heads[0]]);
  assert.deepEqual(findHeads(heads, '   '), []);
});

test('startup loads each page once and reuses a secret-free cache on restart', async t => {
  const dir = await temp(t);
  let calls = 0;
  async function request(url, options) {
    calls++;
    assert.equal(url.origin + url.pathname, 'https://minecraft-heads.com/api/heads/custom-heads');
    assert.equal(url.searchParams.get('app_uuid'), config.app);
    assert.equal(url.searchParams.get('page'), String(calls));
    assert.equal(url.searchParams.get('id'), 'true');
    assert.equal(url.searchParams.has('value'), false);
    assert.equal(options.headers['api-key'], config.key);
    const data = calls === 1 ? Array.from({ length: 10000 }, (_, i) => ({ ...row, id: i + 1 })) :
      [row, { ...row, id: 10001, n: 'Pear' }];
    return Response.json({ data });
  }
  const first = await loadCatalogue(config, { dir, request });
  assert.equal(first.heads.length, 10001);
  assert.equal(first.heads.at(-1).search, 'pear');
  const second = await loadCatalogue(config, { dir, request });
  assert.equal(second.source, 'cache');
  assert.equal(calls, 2);
  const text = await readFile(join(dir, 'heads.json'), 'utf8');
  for (const secret of [config.app, config.key, row.v]) assert.equal(text.includes(secret), false);
});

test('a failed refresh keeps the last good cache and will not mix license scopes', async t => {
  const dir = await temp(t);
  const path = join(dir, 'heads.json');
  const ok = async () => Response.json({ data: [row] });
  const request = async () => new Response('', { status: 503 });
  await loadCatalogue(config, { dir, request: ok });
  const saved = JSON.parse(await readFile(path, 'utf8'));
  await writeFile(path, JSON.stringify({ ...saved, savedAt: 0 }));
  assert.equal((await loadCatalogue(config, { dir, request })).source, 'offline cache');
  await assert.rejects(loadCatalogue(config, { dir, request, force: true }), /503/);
  await assert.rejects(loadCatalogue({ ...config, demo: true }, { dir, request }), /503/);
});

test('demo requests include the app ID and omit the API key when blank', async t => {
  const dir = await temp(t);
  const request = async (url, options) => {
    assert.equal(url.searchParams.get('app_uuid'), config.app);
    assert.equal(url.searchParams.get('demo'), 'true');
    assert.equal(options.headers['api-key'], undefined);
    return Response.json({ data: [[row]], meta: { demo_mode: true } });
  };
  assert.equal((await loadCatalogue({ ...config, demo: true, key: '' }, { dir, request })).limited, true);
});
