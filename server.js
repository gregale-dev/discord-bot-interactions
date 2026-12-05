// A Discord bot that answers slash commands through an Interactions Endpoint
// URL, so nothing has to run between commands. No dependencies: Node's
// built-in Ed25519 support checks Discord's signatures.
import { createServer } from 'node:http';
import { createPublicKey, verify } from 'node:crypto';

const hexKey = process.env.DISCORD_PUBLIC_KEY ?? '';
if (!/^[0-9a-f]{64}$/i.test(hexKey)) {
  console.error(
    'DISCORD_PUBLIC_KEY must be your Discord app\'s Public Key (64 hex characters), ' +
      'from the General Information page of the Developer Portal.',
  );
  process.exit(1);
}

const publicKey = createPublicKey({
  key: { kty: 'OKP', crv: 'Ed25519', x: Buffer.from(hexKey, 'hex').toString('base64url') },
  format: 'jwk',
});

// Discord signs the timestamp followed by the raw body. A request that fails
// this check must get 401; Discord sends some invalid ones on purpose.
// The timestamp is in Unix seconds. The signature stops anyone changing it,
// so refusing one more than 5 minutes from this server's clock stops a
// captured request from being replayed later.
const MAX_AGE_SECONDS = 300;

function signed(req, body) {
  const signature = req.headers['x-signature-ed25519'];
  const timestamp = req.headers['x-signature-timestamp'];
  if (!signature || !timestamp) return false;
  const age = Math.abs(Date.now() / 1000 - Number(timestamp));
  if (!Number.isFinite(age) || age > MAX_AGE_SECONDS) return false;
  try {
    const message = Buffer.concat([Buffer.from(timestamp), body]);
    return verify(null, message, publicKey, Buffer.from(signature, 'hex'));
  } catch {
    return false;
  }
}

function json(res, value) {
  res.writeHead(200, { 'content-type': 'application/json' });
  res.end(JSON.stringify(value));
}

// Interaction and response types:
// https://docs.discord.com/developers/interactions/receiving-and-responding
const PING = 1;
const APPLICATION_COMMAND = 2;
const PONG = 1;
const CHANNEL_MESSAGE_WITH_SOURCE = 4;

// Answer within 3 seconds. For slower work, reply with type 5 first and edit
// the message afterwards (see the README).
const commands = {
  ping: () => ({ type: CHANNEL_MESSAGE_WITH_SOURCE, data: { content: 'pong' } }),
};

createServer(async (req, res) => {
  if (req.method === 'GET' && req.url === '/healthz') return res.end('ok');
  if (req.method !== 'POST' || req.url !== '/interactions') {
    return res.writeHead(404).end();
  }

  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const body = Buffer.concat(chunks);
  if (!signed(req, body)) return res.writeHead(401).end('invalid request signature');

  let interaction;
  try {
    interaction = JSON.parse(body);
  } catch {
    return res.writeHead(400).end();
  }
  if (interaction.type === PING) return json(res, { type: PONG });

  const command = interaction.type === APPLICATION_COMMAND && commands[interaction.data?.name];
  if (command) return json(res, command(interaction));
  res.writeHead(400).end();
}).listen(Number(process.env.PORT ?? 8080), '0.0.0.0');
