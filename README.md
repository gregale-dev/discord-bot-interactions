# Discord bot without an always-on server

A Discord bot that answers slash commands through an **Interactions Endpoint
URL** instead of the Gateway. Discord sends each command to the bot as an
HTTPS `POST`, so nothing has to run between commands: the bot can scale to
zero and still answer within Discord's 3 seconds.

- **No dependencies.** `server.js` checks Discord's Ed25519 signatures with
  Node's built-in `crypto` and answers with Node's `http` server.
- **Does what Discord requires of an endpoint:** rejects any request whose
  signature doesn't match with `401`, answers `PING` with `PONG`, and
  replies to `/ping` with `pong`.
- **Refuses replays:** a correctly signed request whose timestamp is more
  than 5 minutes from the server's clock also gets `401`, so a captured
  request can't be sent again later.
- **`npm test`** signs interactions with a key pair it makes itself, so it
  needs no Discord account.

It runs anywhere that runs Node.js 22 or later. On
[Gregale](https://gregale.dev) it pauses about a second after each command
and isn't billed while paused or parked, so a bot that answers a few
hundred commands a month fits the Free plan.

A bot that reacts to messages, presence or voice needs the Gateway and has
to run all the time; see [If you need the Gateway](#if-you-need-the-gateway).

## Run it locally

```sh
DISCORD_PUBLIC_KEY=<your app's public key> npm start
curl -s localhost:8080/healthz
```

Discord can't reach `localhost`, so test the endpoint with `npm test`, or
deploy it and use its public URL.

## Configuration

| Variable | What it is |
|---|---|
| `DISCORD_PUBLIC_KEY` | Your Discord app's **Public Key**, from **General Information** in the [Developer Portal](https://discord.com/developers/applications). 64 hex characters. The server exits at startup without it. |
| `PORT` | The port to listen on. Defaults to `8080`. |

## Deploy to Gregale

```sh
echo "DISCORD_PUBLIC_KEY=<public key>" > ../discord.secrets
gregale deploy --name my-discord-bot --secrets-file ../discord.secrets
```

Gregale starts the app with `npm start` and checks `/healthz`.
`access: public` in `gregale.yaml` matters: Discord can't send a Gregale API
key, and without it an app on Hobby and above asks every caller for one
before the request reaches your code.

## Connect Discord

1. On your app's **General Information** page, set **Interactions Endpoint
   URL** to `https://my-discord-bot.gregale.app/interactions` and save.
   Discord sends a `PING` and some badly signed requests first; it accepts
   the URL only if the bot answers both correctly.
2. Register the commands once, from your machine, with your application ID
   and bot token. The bot token is only needed here, never on the server:

   ```sh
   DISCORD_APPLICATION_ID=<application id> DISCORD_BOT_TOKEN=<bot token> npm run register
   ```

3. On the app's **Installation** page, under **Default Install Settings**,
   give **Guild Install** only the `applications.commands` scope. Slash
   commands don't need a bot user in the server, so there are no bot
   permissions to grant. Then install the app in a server and run `/ping`.

To add a command, add it to `commands` in `server.js` and to the list in
`scripts/register-commands.mjs`, deploy, and run `npm run register` again.

## Commands that take longer than 3 seconds

Answer with type `5` (`DEFERRED_CHANNEL_MESSAGE_WITH_SOURCE`), which shows
the user a loading state, then finish the work and edit the reply with
`PATCH /webhooks/<application_id>/<interaction_token>/messages/@original`.
The interaction token is valid for 15 minutes. On Gregale the instance keeps
running while that work is in flight, after the response is sent.

## If you need the Gateway

A Gateway bot holds a WebSocket open, so it runs all the time. On Gregale
that is a background worker, billed for every hour it runs. You can split
the two: this endpoint for commands, scaling to zero, and a small worker
only for the Gateway events you need.

## What we measured

We deployed this repository on Gregale on 2026-11-28 at 256 MB, the Free
plan's size, and sent it interactions signed with our own key pair:

- **Deploy:** 46 seconds from `gregale deploy` to a verified release.
- **Answers:** `PING` got `PONG`, `/ping` got `pong`, and requests signed
  with another key or without signature headers got `401`.
- **Waking from a parked snapshot**, after 11 minutes idle: the instance was
  running 95 ms into the wake, and the first byte of the `PONG` left at
  161 ms, far inside Discord's 3 seconds.
- **Booting without a snapshot**, as after a configuration change: first
  byte at 1.3 seconds, still inside the 3 seconds.
- **Replays**, tested on 2026-12-05 with the timestamp check: a correctly
  signed `PING` timestamped 10 minutes earlier or later got `401`, and one
  signed a minute earlier got `PONG`. After 13 minutes idle, a fresh `PING`
  woke the app from its snapshot and got `PONG`, so the restored instance's
  clock, which the check depends on, was right.

The walkthrough, with how Cloudflare Workers, Render and Fly.io handle an
idle interactions endpoint, is
[Run a Discord bot without an always-on server](https://gregale.dev/articles/discord-bot-interactions-endpoint-serverless).

## Other examples

- [telegram-bot-webhook](https://github.com/gregale-dev/telegram-bot-webhook):
  a Telegram bot on webhooks, in Python with FastAPI.
- [slack-bolt-http](https://github.com/gregale-dev/slack-bolt-http): a Slack
  app built with Bolt in HTTP mode.
- [whatsapp-cloud-api-webhook](https://github.com/gregale-dev/whatsapp-cloud-api-webhook):
  a WhatsApp bot on Meta's Cloud API, in Python with FastAPI.

## Using a coding agent

`AGENTS.md` tells Codex, Cursor, Claude Code and other agents how to deploy
and check this bot with the `gregale` CLI. See also
[Use Gregale from coding agents](https://gregale.dev/docs/agents).

## License

MIT
