// Registers the bot's slash commands with Discord. Run it from your machine
// once, and again after changing a command:
//   DISCORD_APPLICATION_ID=... DISCORD_BOT_TOKEN=... npm run register
// The bot token is only needed here; the deployed endpoint needs only the
// public key.
const { DISCORD_APPLICATION_ID: appId, DISCORD_BOT_TOKEN: token } = process.env;
if (!appId || !token) {
  console.error('Set DISCORD_APPLICATION_ID and DISCORD_BOT_TOKEN.');
  process.exit(1);
}

const commands = [{ name: 'ping', type: 1, description: 'Replies with pong' }];

// PUT replaces the app's global commands with this list.
const res = await fetch(`https://discord.com/api/v10/applications/${appId}/commands`, {
  method: 'PUT',
  headers: { authorization: `Bot ${token}`, 'content-type': 'application/json' },
  body: JSON.stringify(commands),
});
if (!res.ok) {
  console.error(`Discord answered ${res.status}: ${await res.text()}`);
  process.exit(1);
}
console.log(`Registered: ${(await res.json()).map((c) => `/${c.name}`).join(', ')}`);
