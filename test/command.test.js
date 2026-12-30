import test from 'node:test';
import assert from 'node:assert/strict';
import { MessageFlags, MessagePayload, Client, PermissionFlagsBits } from 'discord.js';
import { command, createHandler, results } from '../src/command.js';

const heads = Array.from({ length: 6 }, (_, i) => ({
  name: 'Apple ' + i, search: 'apple ' + i, id: 100 + i, texture: 'a'.repeat(64),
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

test('a page serializes through discord.js with four attachments and safe links', async () => {
  const message = await results(options);
  const client = new Client({ intents: [] });
  try {
    const payload = MessagePayload.create({ client }, message).resolveBody();
    await payload.resolveFiles();
    assert.equal(payload.body.embeds.length, 4);
    assert.equal(payload.files.length, 4);
    assert.equal(payload.body.attachments.length, 4);
    assert.equal(payload.body.embeds[0].thumbnail.url, 'attachment://head-1.png');
    assert.match(payload.body.embeds[0].description, /custom-heads\/head\/100/);
    assert.doesNotMatch(JSON.stringify(payload.body), /aaaaaaa|\/give|Base64/);
    assert.equal(payload.body.components[0].components[0].disabled, true);
    assert.equal(payload.body.components[1].components.length, 2);
  } finally {
    client.destroy();
  }
});

test('player searches go straight to the Player Heads website, without custom previews', async () => {
  const result = await results({ ...options, catalog: 'player', query: 'apple & red' });
  assert.equal(result.embeds.length, 0);
  const buttons = result.components[0].toJSON().components;
  assert.equal(buttons.length, 1);
  assert.equal(buttons[0].url, 'https://minecraft-heads.com/player-heads/search?searchterm=apple+%26+red');
});

test('empty and unmatched catalogues still offer search links, with mentions off', async () => {
  for (const catalogue of [{ heads: [] }, { heads }]) {
    const result = await results({ ...options, catalogue, query: '[click](https://foo.test) @everyone' });
    assert.deepEqual(result.allowedMentions.parse, []);
    assert.doesNotMatch(result.content, /\[click\]|@everyone/);
    assert.equal(result.components[0].toJSON().components.length, 2);
  }
});

test('private replies, cooldown, button ownership and last page', async () => {
  const handle = createHandler({ heads }, options.preview);
  const input = interaction();
  await handle(input);
  assert.equal(input.responses[0].flags, MessageFlags.Ephemeral);
  const next = input.responses[1].components[0].toJSON().components[1].custom_id;
  await handle(input);
  assert.match(input.responses[2].content, /wait/);
  const stranger = interaction({ isButton: () => true, customId: next, user: { id: '9' } });
  await handle(stranger);
  assert.match(stranger.responses[0].content, /Only/);
  const owner = interaction({ isButton: () => true, customId: next });
  await handle(owner);
  assert.equal(owner.responses[0], 'updating');
  const page = owner.responses[1];
  assert.equal(page.embeds.length, 2);
  assert.match(page.content, /5–6 of 6/);
  assert.equal(page.components[0].toJSON().components[1].disabled, true);
});

test('no Attach Files or Embed Links still gives useful results', async () => {
  for (const embed of [true, false]) {
    const input = interaction({ appPermissions: { has: bit => embed && bit === PermissionFlagsBits.EmbedLinks } });
    await createHandler({ heads }, () => assert.fail('unexpected preview'))(input);
    const reply = input.responses[1];
    assert.equal(reply.files.length, 0);
    assert.equal(reply.embeds.length, embed ? 4 : 0);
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
  assert.match(blank.responses[0].content, /letter/);
});
