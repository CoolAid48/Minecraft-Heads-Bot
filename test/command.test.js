import test from 'node:test';
import assert from 'node:assert/strict';
import { MessageFlags, MessagePayload, Client, PermissionFlagsBits } from 'discord.js';
import { command, createHandler, results } from '../src/command.js';

const heads = Array.from({ length: 6 }, (_, i) => ({
  name: 'Apple ' + i, search: 'apple ' + i, id: 100 + i, texture: (10 + i).toString(16).repeat(64),
}));
const user = '123456789012345678';
const options = {
  catalogue: { heads }, user, page: 0, catalog: 'both', query: 'Apple',
  embeds: true, images: true, preview: async () => Buffer.from('png'),
};

function interaction(overrides = {}) {
  const responses = [];
  return {
    user: { id: user }, commandName: 'head', responses,
    isButton: () => false, isChatInputCommand: () => true, isAutocomplete: () => false,
    options: {
      getString: key => key === 'query' ? 'Apple' : null, getBoolean: () => true, getFocused: () => 'app',
    },
    reply: x => responses.push(x), editReply: x => responses.push(x),
    deferReply: x => responses.push(x), deferUpdate: () => responses.push('updating'),
    respond: x => responses.push(x), ...overrides,
  };
}

test('slash command schema serializes with named options', () => {
  assert.equal(command.toJSON().name, 'head');
  assert.deepEqual(command.toJSON().options.map(x => x.name), ['query', 'catalog', 'private']);
});

test('discord.js serializes all results and searches in one embed with only the first thumbnail', async () => {
  const requested = [];
  const message = await results({ ...options, preview: async texture => {
    requested.push(texture);
    return options.preview();
  } });
  assert.deepEqual(requested, [heads[0].texture]);
  const client = new Client({ intents: [] });
  try {
    const payload = MessagePayload.create({ client }, message).resolveBody();
    await payload.resolveFiles();
    assert.equal(payload.body.content, '');
    assert.equal(payload.body.embeds.length, 1);
    assert.equal(payload.files.length, 1);
    assert.equal(payload.body.attachments.length, 1);
    const [embed] = payload.body.embeds;
    assert.match(embed.title, /Apple/);
    assert.match(embed.footer.text, /1–4 of 6/);
    assert.equal(embed.thumbnail.url, 'attachment://' + payload.files[0].name);
    assert.equal(payload.body.attachments[0].description, 'Apple 0');
    for (const head of heads.slice(0, 4)) assert.ok(embed.description.includes('/custom-heads/head/' + head.id));
    assert.match(embed.description, /player-heads\/search\?searchterm=Apple/);
    assert.match(embed.description, /custom-heads\/search\?searchterm=Apple/);
    assert.doesNotMatch(JSON.stringify(payload.body), /aaaaaaa|\/give|Base64/);
    assert.equal(payload.body.components[0].components[0].disabled, true);
    assert.equal(payload.body.components.length, 1);
  } finally {
    client.destroy();
  }
});

test('player searches go straight to the Player Heads website, without custom previews', async () => {
  const result = await results({ ...options, catalog: 'player', query: 'apple & red' });
  assert.equal(result.embeds.length, 1);
  const embed = result.embeds[0].toJSON();
  assert.equal(embed.thumbnail, undefined);
  assert.equal(result.files.length, 0);
  assert.equal(result.components.length, 0);
  assert.ok(embed.description.includes('https://minecraft-heads.com/player-heads/search?searchterm=apple+%26+red'));
  assert.doesNotMatch(embed.description, /custom-heads/);
});

test('empty and unmatched catalogues still offer search links, with mentions off', async () => {
  for (const catalogue of [{ heads: [] }, { heads }]) {
    const result = await results({ ...options, catalogue, query: '[click](https://foo.test) @everyone' });
    assert.deepEqual(result.allowedMentions.parse, []);
    assert.equal(result.content, null);
    const embed = result.embeds[0].toJSON();
    assert.doesNotMatch(embed.title, /\[click\]|@everyone/);
    assert.match(embed.description, /Player Heads/);
    assert.match(embed.description, /Custom Heads/);
    assert.equal(embed.thumbnail, undefined);
  }
});

test('private replies, cooldown, button ownership and last page', async () => {
  const handle = createHandler({ heads }, options.preview);
  const input = interaction();
  await handle(input);
  assert.equal(input.responses[0].flags, MessageFlags.Ephemeral);
  const next = input.responses[1].components[0].toJSON().components[1].custom_id;
  await handle(input);
  assert.match(input.responses[2].embeds[0].toJSON().description, /wait/);
  const stranger = interaction({ isButton: () => true, customId: next, user: { id: '9' } });
  await handle(stranger);
  assert.match(stranger.responses[0].embeds[0].toJSON().description, /Only/);
  const owner = interaction({ isButton: () => true, customId: next });
  await handle(owner);
  assert.equal(owner.responses[0], 'updating');
  const page = owner.responses[1];
  assert.equal(page.embeds.length, 1);
  const embed = page.embeds[0].toJSON();
  assert.match(embed.footer.text, /5–6 of 6/);
  assert.match(embed.description, /Apple 5/);
  assert.equal(embed.thumbnail.url, 'attachment://head-5.png');
  assert.equal(page.files[0].description, 'Apple 4');
  assert.deepEqual(page.attachments, []);
  assert.equal(page.components[0].toJSON().components[1].disabled, true);
});

test('no Attach Files or Embed Links still gives useful results', async () => {
  for (const embed of [true, false]) {
    const input = interaction({ appPermissions: { has: bit => embed && bit === PermissionFlagsBits.EmbedLinks } });
    await createHandler({ heads }, () => assert.fail('unexpected preview'))(input);
    const reply = input.responses[1];
    assert.equal(reply.files.length, 0);
    assert.equal(reply.embeds.length, embed ? 1 : 0);
    assert.match(JSON.stringify(reply), /custom-heads\/head\/100/);
  }
});

test('autocomplete deduplicates matching names and validation rejects blank queries', async () => {
  const handle = createHandler({ heads: [...heads, ...heads] });
  const auto = interaction({ isAutocomplete: () => true });
  await handle(auto);
  assert.equal(auto.responses[0].length, 6);
  const blank = interaction({ options: { getString: () => '   ' } });
  await handle(blank);
  assert.match(blank.responses[0].embeds[0].toJSON().description, /letter/);
});

test('a missing first image clears old attachments without substituting a different result', async () => {
  const seen = [];
  const result = await results({ ...options, page: 1, preview: texture => { seen.push(texture); return null; } });
  assert.deepEqual(seen, [heads[4].texture]);
  assert.deepEqual(result.files, []);
  assert.deepEqual(result.attachments, []);
  assert.equal(result.embeds[0].toJSON().thumbnail, undefined);
  assert.match(result.embeds[0].toJSON().description, /Apple 4/);
});

test('the preview follows ranked results, even when an exact match appears late in the catalogue', async () => {
  const result = await results({ ...options, query: 'Apple 5', preview: texture => {
    assert.equal(texture, heads[5].texture);
    return options.preview();
  } });
  assert.equal(result.files[0].description, 'Apple 5');
  assert.equal(result.components.length, 0);
});

test('long encoded queries and name-only results fit inside Discord limits', async () => {
  const query = '森'.repeat(50);
  const catalogue = { heads: heads.map(h => ({ ...h, id: null, name: query.repeat(4), search: query })) };
  const result = await results({ ...options, query, catalogue });
  assert.ok(result.embeds[0].toJSON().description.length <= 4096);
  const plain = await results({ ...options, query, catalogue, embeds: false });
  assert.ok(plain.content.length <= 2000);
});
