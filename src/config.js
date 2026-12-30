import { existsSync } from 'node:fs';
import { loadEnvFile } from 'node:process';

if (existsSync('.env')) loadEnvFile();

export function discordConfig(env = process.env) {
  const token = env.DISCORD_TOKEN?.trim();
  const guild = env.DISCORD_GUILD_ID?.trim();
  if (!token) throw new Error('Set DISCORD_TOKEN in .env first. See README.md.');
  if (guild && !/^\d{17,20}$/.test(guild)) {
    throw new Error('DISCORD_GUILD_ID must be a numeric server ID or blank.');
  }
  return { token, guild };
}

export function headsConfig(env = process.env) {
  const app = env.MCH_APP_UUID?.trim();
  const key = env.MCH_API_KEY?.trim();
  const demo = env.MCH_DEMO?.trim().toLowerCase() || 'false';
  if (!app) {
    if (key || demo === 'true') throw new Error('Set MCH_APP_UUID to use the API.');
    return null;
  }
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(app)) {
    throw new Error('Check MCH_APP_UUID in .env. Expected a hyphenated UUID.');
  }
  if (!['true', 'false'].includes(demo)) throw new Error('Set MCH_DEMO to true or false.');
  return { app, key, demo: demo === 'true' };
}
