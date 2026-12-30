import { createHash } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export const site = 'https://minecraft-heads.com';
const pageSize = 10_000;
const cacheLifetime = 24 * 60 * 60 * 1000;

export function searchUrl(query, type = 'custom') {
  const url = new URL('/' + type + '-heads/search', site);
  url.searchParams.set('searchterm', query);
  return url.href;
}

export function headUrl(head) {
  return head.id ? site + '/custom-heads/head/' + head.id : searchUrl(head.name);
}

function normalize(text) {
  return text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

export function findHeads(heads, query) {
  const term = normalize(query);
  if (!term) return [];
  const words = term.split(' ');
  const groups = [[], [], [], []];
  for (const head of heads) {
    const name = head.search;
    if (name === term) groups[0].push(head);
    else if (name.startsWith(term)) groups[1].push(head);
    else if (name.includes(term)) groups[2].push(head);
    else if (words.every(word => name.includes(word))) groups[3].push(head);
  }
  return groups.flat();
}

// Keep only what is needed to search, link and render. Never request item values.
export function parsePage(body) {
  if (!Array.isArray(body?.data)) throw new Error('Unexpected Minecraft Heads response.');
  const rows = body.data.flat();
  const items = [];
  for (const row of rows) {
    const name = typeof row?.n === 'string' ? row.n.trim() : '';
    if (!name || name.length > 200 || !/^[a-f0-9]{32,64}$/i.test(row.u)) continue;
    const id = Number(row.id);
    items.push({ name, texture: row.u, id: Number.isSafeInteger(id) && id > 0 ? id : null });
  }
  if (rows.length && !items.length) throw new Error('No usable heads on this API page.');
  return { count: rows.length, items };
}

async function download({ app, key, demo }, request) {
  const headers = { Accept: 'application/json' };
  if (key) headers['api-key'] = key;
  const heads = [];
  const seen = new Set();
  let limited = false;
  for (let page = 1; page <= 50; page++) {
    const url = new URL('/api/heads/custom-heads', site);
    url.searchParams.set('app_uuid', app);
    url.searchParams.set('page', String(page));
    if (key || demo) url.searchParams.set('id', 'true');
    if (demo) url.searchParams.set('demo', 'true');
    const response = await request(url, { headers, redirect: 'error', signal: AbortSignal.timeout(30_000) });
    if (!response.ok) throw new Error('Minecraft Heads returned HTTP ' + response.status + '.');
    const body = await response.json();
    const { count, items } = parsePage(body);
    const prev = heads.length;
    for (const item of items) {
      const identity = item.id ?? item.texture + ':' + item.name;
      if (seen.has(identity)) continue;
      seen.add(identity);
      heads.push(item);
    }
    limited ||= Boolean(body.meta?.demo_mode || body.meta?.data_limited);
    if (!heads.length) throw new Error('Empty catalogue. Check your Minecraft Heads settings.');
    if (count && prev === heads.length) throw new Error('The API repeated a page.');
    const last = Number(body.meta?.last_page ?? body.meta?.pagination?.last_page);
    if (demo || body.meta?.demo_mode || !count || (last > 0 ? page >= last : count < pageSize)) {
      return { heads, limited };
    }
  }
  throw new Error('Unexpected number of catalogue pages. Check API pagination.');
}

// Only called at startup or by the explicit refresh command.
export async function loadCatalogue(config, { dir = '.cache', request = fetch, force = false } = {}) {
  if (!config) return { heads: [], source: 'links only' };
  const path = join(dir, 'heads.json');
  const scope = createHash('sha256').update(JSON.stringify(config)).digest('hex');
  let cached;
  try {
    const saved = JSON.parse(await readFile(path, 'utf8'));
    if (saved.scope === scope && saved.heads?.length && saved.heads.every(h =>
      typeof h.name === 'string' && /^[a-f0-9]{32,64}$/i.test(h.texture) &&
      (h.id === null || Number.isSafeInteger(h.id)))) cached = saved;
  } catch (error) {
    if (error.code !== 'ENOENT') console.warn('Ignoring unreadable catalogue cache.');
  }

  let data = cached;
  let source = 'cache';
  if (force || !cached || Date.now() - cached.savedAt >= cacheLifetime) {
    try {
      data = await download(config, request);
      source = 'API';
    } catch (error) {
      if (force || !cached) throw error;
      source = 'offline cache';
    }
    if (source === 'API') {
      await mkdir(dir, { recursive: true });
      const temp = path + '.' + process.pid + '.tmp';
      await writeFile(temp, JSON.stringify({ ...data, scope, savedAt: Date.now() }));
      await rename(temp, path);
    }
  }
  for (const head of data.heads) head.search = normalize(head.name);
  return { heads: data.heads, limited: data.limited, source };
}

export function describeCatalogue(catalogue) {
  const { heads, source, limited } = catalogue;
  console.log('Custom heads: ' + heads.length + ' (' + source + (limited ? ', limited' : '') + ').');
  if (heads.some(h => !h.id)) {
    console.log('Some results lack IDs. Add a free MCH_API_KEY for exact links.');
  }
}
