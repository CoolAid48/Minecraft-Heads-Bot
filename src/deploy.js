import { REST, Routes } from 'discord.js';
import { discordConfig } from './config.js';
import { command } from './command.js';

try {
  const { token, guild } = discordConfig();
  const rest = new REST({ version: '10' }).setToken(token);
  const { id } = await rest.get(Routes.oauth2CurrentApplication());
  const route = guild ? Routes.applicationGuildCommands(id, guild) : Routes.applicationCommands(id);
  // POST upserts just /head, leaving the application's other commands in place.
  await rest.post(route, { body: command.toJSON() });
  console.log('Registered /head ' + (guild ? 'in server ' + guild : 'globally') + '.');
} catch (error) {
  console.error('Registration failed:', error.message);
  process.exitCode = 1;
}
