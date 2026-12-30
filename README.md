# Minecraft Heads for Discord

[![Minecraft Heads](https://images.minecraft-heads.com/banners/minecraft-heads.webp)](https://minecraft-heads.com/)

Run `/head query:creeper` to open matching Player Heads and Custom Heads on Minecraft Heads. With API access, the same command also shows up to four Custom Head previews per page. Select a head name to open its page and choose the right Minecraft command there.

| Try in Discord | What you get |
| --- | --- |
| `/head query:creeper` | Both website searches and any available custom previews |
| `/head query:creeper catalog:Player Heads` | The Player Heads search on the site |
| `/head query:red apple catalog:Custom Heads private:True` | A custom search only you can see |

The [API v2 catalogue](https://minecraft-heads.com/api/documentation) covers **Custom Heads**. The separate **Player Heads** directory is searched via its website. The bot doesn't scrape pages or send give commands, skin URLs or texture codes to Discord.

## Start in VS Code

1. Open this folder in VS Code. The Desktop installation already includes the npm dependencies and a blank `.env`. For a fresh checkout use Node.js 20.16 or newer, run `npm ci` and copy `.env.example` to `.env`.
2. Create or select an application in the [Discord Developer Portal](https://discord.com/developers/applications). On **Bot**, get your bot token. Set `DISCORD_TOKEN` in the local `.env` file. Keep it private. No privileged intents are needed.
3. Under **Installation**, enable Guild Install with the `bot` and `applications.commands` scopes. Grant View Channels, Send Messages, Embed Links and Attach Files. Use the installation link to add the app to your test server. Leave the Interactions Endpoint URL empty because this bot receives interactions over the Gateway.
4. For a test server, turn on Discord's Developer Mode, right-click the server and choose **Copy Server ID**. Set `DISCORD_GUILD_ID` to that number. A blank value registers globally.
5. In the VS Code terminal, run these commands from the project folder.

```powershell
npm run deploy
npm start
```

Alternatively, select **Register /head** in Run and Debug and press F5 once. Then select **Run Minecraft Heads bot** and press F5. Keep the process running while using the bot. Press Ctrl+C in the terminal to stop it.

Registration creates or updates only `/head` in the selected scope. Repeat it if the command definition changes. Ordinary restarts only need `npm start`. Changing scopes leaves the old registration in place.

## Enable custom previews

The default setup works with Discord alone. Before using the API for a Discord bot, confirm that the written permission from Minecraft Heads covers your deployment. Their [terms](https://minecraft-heads.com/terms-of-use) require prior written approval for use outside Minecraft plugins and mods. Keep the linked [credit banner](https://minecraft-heads.com/support-us) on any project web pages.

1. [Register the app](https://minecraft-heads.com/apps/register) and enter its `MCH_APP_UUID` in `.env`.
2. Add your own free API key from [API Settings](https://minecraft-heads.com/settings/api) as `MCH_API_KEY` for exact head IDs. When IDs are unavailable the bot labels links **Search by name**. For the small development sample, set `MCH_DEMO=true`.
3. Restart the bot. The console reports how many custom heads loaded and whether the catalogue is limited. Try typing two or more letters in `query` for suggestions. Only the search author can change pages. Everyone who sees the message can open the links.

## Operation and troubleshooting

- Searches and suggestions run locally. The bot requests catalogue pages sequentially at startup when the cache is absent or at least 24 hours old. There is no background polling. For an intentional reload, stop the bot, run `npm run refresh` and restart. Avoid repeated refreshes.
- The cache contains names, IDs and texture references. Keep `.cache` and `.env` out of Git and shared archives. No catalogue ships with this project.
- If the API is offline, the bot uses an older matching cache or offers search links. Check your app status and API settings if the dataset is limited. See the [developer guide](https://minecraft-heads.com/wiki/minecraft-heads/api-v2-for-developers).
- Previews use Mojang's texture host and are rendered locally. Missing textures or channel permissions leave the links usable. Check Attach Files and Embed Links if previews are missing.
- If `/head` is missing, verify your server ID and installation, rerun `npm run deploy` and check the bot is online. An invalid token needs to be corrected in `.env`.
- Run `npm test` for offline tests of the API client, search, rendering and Discord interactions. They use synthetic data and do not register a bot.
