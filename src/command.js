import {
  ActionRowBuilder, AttachmentBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder,
  escapeMarkdown, MessageFlags, PermissionFlagsBits, SlashCommandBuilder,
} from 'discord.js';
import { findHeads, headUrl, searchUrl, site } from './catalogue.js';
import { createPreviewer } from './preview.js';

const perPage = 4;
// Leave space in pagination button IDs for the user, catalogue and page.
const maxQuery = 50;
export const command = new SlashCommandBuilder()
  .setName('head')
  .setDescription('Search Minecraft Heads for player heads and custom decorations.')
  .addStringOption(option => option.setName('query').setDescription('Head name, e.g. creeper or red apple')
    .setRequired(true).setMinLength(1).setMaxLength(maxQuery).setAutocomplete(true))
  .addStringOption(option => option.setName('catalog').setDescription('Choose which catalogue to search')
    .addChoices({ name: 'Both', value: 'both' }, { name: 'Player Heads', value: 'player' },
      { name: 'Custom Heads', value: 'custom' }))
  .addBooleanOption(option => option.setName('private').setDescription('Only show these results to you'));

function clean(text) {
  return text.replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/\s+/g, ' ').trim();
}

function display(text) {
  // Keep user text out of Discord link and mention syntax.
  return escapeMarkdown(clean(text).replace(/[\[\]<>]/g, ' ').replaceAll('@', '@\u200b'))
    .replace(/https?:\/\//gi, match => match + '\u200b');
}

function searchButtons(query, catalog) {
  const row = new ActionRowBuilder();
  for (const type of ['player', 'custom']) {
    if (catalog !== 'both' && catalog !== type) continue;
    row.addComponents(new ButtonBuilder()
      .setStyle(ButtonStyle.Link)
      .setLabel(type === 'player' ? 'Player Heads' : 'Custom Heads')
      .setURL(searchUrl(query, type)));
  }
  return row;
}

function card() {
  return new EmbedBuilder().setColor(0x65b847).setAuthor({ name: 'Minecraft Heads', url: site });
}

function canEmbed(interaction) {
  return interaction.appPermissions?.has(PermissionFlagsBits.EmbedLinks) ?? true;
}

export function noticePayload(interaction, text) {
  return canEmbed(interaction) ? { embeds: [card().setDescription(text)] } : { content: text };
}

export async function results({ catalogue, query, catalog, user, page, embeds, images, preview }) {
  const hits = catalog === 'player' ? [] : findHeads(catalogue.heads, query);
  const pages = Math.ceil(hits.length / perPage);
  page = Math.max(0, Math.min(page, pages - 1));
  const start = page * perPage;
  const current = hits.slice(start, start + perPage);
  const title = (hits.length ? 'Custom heads for “' : 'Search for “') + display(query) + '”';
  const lines = current.map((head, i) => {
    const label = display(head.name).slice(0, 100);
    // Bound long encoded name searches so all four links fit in the embed.
    const url = headUrl(head);
    const link = '**[' + label + '](' + (url.length <= 580 ? url : searchUrl(head.name.slice(0, maxQuery))) + ')**';
    return (start + i + 1) + '. ' + link + (head.id ? '' : ' · Search by name');
  });
  if (!hits.length && catalog !== 'player' && catalogue.heads.length) {
    lines.push('No matching custom heads in this catalogue. Try the full search below.');
  } else if (!hits.length) {
    lines.push('Open the results below to preview heads on Minecraft-Heads.com.');
  }
  const footer = hits.length ? [
    (start + 1) + '–' + (start + current.length) + ' of ' + hits.length.toLocaleString('en-US'),
    'Page ' + (page + 1) + ' of ' + pages,
    ...(catalogue.limited ? ['Limited catalogue'] : []),
  ].join('  ·  ') : '';

  // Clear the old page's text and file when editing, even if this preview fails.
  const response = {
    content: null, components: [searchButtons(query, catalog)], embeds: [], files: [], attachments: [],
    allowedMentions: { parse: [] },
  };
  if (pages > 1) {
    const button = (label, target) => new ButtonBuilder().setStyle(ButtonStyle.Secondary)
      .setLabel(label).setDisabled(target < 0 || target >= pages)
      .setCustomId(['head', user, catalog, target, query].join(':'));
    response.components.push(new ActionRowBuilder().addComponents(
      button('Previous', page - 1), button('Next', page + 1)));
  }

  if (!embeds) {
    const text = ['**Minecraft Heads**  ·  ' + title, ...lines, footer].filter(Boolean).join('\n');
    response.content = text.length <= 2000 ? text : title;
    return response;
  }

  const embed = card().setTitle(title).setDescription(lines.join('\n'));
  if (footer) embed.setFooter({ text: footer });

  const first = current[0];
  const thumbnail = first && images ? await preview(first.texture) : null;
  if (thumbnail) {
    const name = 'head-' + (start + 1) + '.png';
    response.files.push(new AttachmentBuilder(thumbnail, { name, description: clean(first.name) }));
    embed.setThumbnail('attachment://' + name);
  }
  response.embeds.push(embed);
  return response;
}

function notice(interaction, content) {
  return interaction.reply({ ...noticePayload(interaction, content), flags: MessageFlags.Ephemeral });
}

export function createHandler(catalogue, preview = createPreviewer()) {
  const cooldown = new Map();
  const busy = new Set();
  function throttled(key, duration) {
    const now = Date.now();
    if (cooldown.get(key) > now) return true;
    cooldown.set(key, now + duration);
    if (cooldown.size > 1000) {
      for (const [id, until] of cooldown) if (until <= now) cooldown.delete(id);
    }
    return false;
  }

  return async interaction => {
    const user = interaction.user.id;
    let query, catalog, page = 0;
    const paging = interaction.isButton();
    if (paging) {
      if (!interaction.customId.startsWith('head:')) return;
      const match = /^head:(\d+):(custom|both):(\d{1,6}):(.+)$/u.exec(interaction.customId);
      if (!match) return notice(interaction, 'Run /head again to start a new search.');
      if (match[1] !== user) return notice(interaction, 'Only the person who searched can change pages. Try /head.');
      [, , catalog, page, query] = match;
      page = Number(page);
    } else {
      if (interaction.commandName !== 'head') return;
      catalog = interaction.options.getString('catalog') ?? 'both';
      if (interaction.isAutocomplete()) {
        const input = clean(interaction.options.getFocused());
        if (catalog === 'player' || input.length < 2 || input.length > maxQuery ||
            throttled('suggest:' + user, 200)) return interaction.respond([]);
        const names = new Set();
        for (const item of findHeads(catalogue.heads, input)) {
          const name = clean(item.name);
          if (name && name.length <= maxQuery) names.add(name);
          if (names.size >= 10) break;
        }
        return interaction.respond([...names].map(name => ({ name, value: name })));
      }
      if (!interaction.isChatInputCommand()) return;
      query = clean(interaction.options.getString('query', true));
    }
    if (query.length > maxQuery || !/[\p{L}\p{N}]/u.test(query)) {
      return notice(interaction, 'Enter a head name with at least one letter or number.');
    }
    if (busy.has(user) || throttled((paging ? 'page:' : 'search:') + user, paging ? 900 : 3000)) {
      return notice(interaction, 'Please wait a moment before trying again.');
    }
    busy.add(user);
    try {
      if (paging) await interaction.deferUpdate();
      else await interaction.deferReply(interaction.options.getBoolean('private') ?
        { flags: MessageFlags.Ephemeral } : {});
      const permissions = interaction.appPermissions;
      const payload = await results({
        catalogue, query, catalog, page, user, preview,
        embeds: canEmbed(interaction),
        images: !permissions || permissions.has(PermissionFlagsBits.AttachFiles),
      });
      await interaction.editReply(payload);
    } finally {
      busy.delete(user);
    }
  };
}
