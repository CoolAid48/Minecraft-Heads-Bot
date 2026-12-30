import { headsConfig } from './config.js';
import { describeCatalogue, loadCatalogue } from './catalogue.js';

try {
  const config = headsConfig();
  if (!config) throw new Error('Set MCH_APP_UUID in .env before refreshing.');
  describeCatalogue(await loadCatalogue(config, { force: true }));
  console.log('Restart the bot to load the refreshed catalogue.');
} catch (error) {
  console.error('Refresh failed:', error.message);
  process.exitCode = 1;
}
