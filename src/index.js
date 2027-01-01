import { Client, Events, GatewayIntentBits, MessageFlags } from 'discord.js';
import { discordConfig, headsConfig } from './config.js';
import { describeCatalogue, loadCatalogue } from './catalogue.js';
import { createHandler, noticePayload } from './command.js';

async function main() {
  const { token } = discordConfig();
  const config = headsConfig();
  if (!config) {
    console.warn('Head previews are off. Set MCH_APP_UUID in .env and restart to load the Custom Heads catalogue.');
  }
  const catalogue = await loadCatalogue(config).catch(error => {
    console.warn('Custom catalogue unavailable:', error.message);
    return { heads: [], source: 'links only' };
  });
  describeCatalogue(catalogue);
  const client = new Client({ intents: [GatewayIntentBits.Guilds], allowedMentions: { parse: [] } });
  const handle = createHandler(catalogue);
  client.once(Events.ClientReady, bot => console.log('Online as ' + bot.user.tag + '. Try /head.'));
  client.on(Events.Error, error => console.error('Discord connection error:', error.message));
  client.on(Events.InteractionCreate, async interaction => {
    try {
      await handle(interaction);
    } catch (error) {
      console.error('Interaction failed:', error.code ?? error.name);
      if (interaction.isAutocomplete() || !interaction.isRepliable()) return;
      const notice = noticePayload(interaction, 'I could not show these results. Please try /head again.');
      if (interaction.deferred && !interaction.isButton()) {
        await interaction.editReply(notice).catch(() => {});
      } else {
        const method = interaction.replied || interaction.deferred ? 'followUp' : 'reply';
        await interaction[method]({ ...notice, flags: MessageFlags.Ephemeral }).catch(() => {});
      }
    }
  });
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => client.destroy());
  await client.login(token);
}

main().catch(error => {
  console.error('Startup failed:', error.message);
  process.exitCode = 1;
});
