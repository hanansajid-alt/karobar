# Desi Adda

A small online games hub for friends: **Ludo**, **Carrom**, **ONU** (a colour-matching card game), **Saanp Seedhi** (snakes and ladders) and **Desi Tycoon** (a Pakistan-themed property-trading game), all in 3D, with voice chat. It runs in any modern browser on phones, tablets and computers, and can be installed as an app.

- Sign in with Google (or play as a guest while sign-in isn't set up). Your name, photo and wins follow you.
- Create a room, send the code or link, add computer players, and play. Each game has many rule options.
- Mic and speaker buttons in every game. If your connection drops, you have 2 minutes to come back to your seat.
- An admin account can watch or close any room, message players, set dice, move pieces, give money, and block players.

## Play

Open **https://karobar.hanansajid038.workers.dev**.

## Set up Google sign-in

1. In Google Cloud Console, create an OAuth client of type **Web application**.
2. Add `https://<your-worker>.workers.dev` under **Authorized JavaScript origins**.
3. Put the client ID in `wrangler.jsonc` as `GOOGLE_CLIENT_ID` and push. Guests are turned off once it is set (set `ALLOW_GUESTS` to `"1"` to keep them).

The admin is whoever signs in with the Google account whose email's SHA-256 is listed in `ADMIN_EMAIL_HASHES`. Admins can make other players admins from the admin panel.

## Run it yourself

```
npx wrangler dev   # http://localhost:8787
```

(`server.js` is an older Node.js server that only runs Desi Tycoon, without accounts.)

## Deploy free on Cloudflare (recommended, no card, never sleeps)

1. Sign up at https://dash.cloudflare.com (Continue with GitHub works).
2. Go to **Workers & Pages → Create → Import a repository**, pick this repo and click **Deploy**. Cloudflare reads `wrangler.jsonc`.
3. Your game is at `https://karobar.<your-subdomain>.workers.dev`. Each push to `main` redeploys it.

On Cloudflare, `src/worker.js` runs each room as a Durable Object (one small, always-consistent server per game), using the same rules engine.

## Deploy on Hugging Face Spaces (needs their paid plan for Docker)

1. Create a Space at https://huggingface.co/new-space with the **Docker** SDK and the **Blank** template, on free CPU hardware.
2. Add the two files from the `hf-space/` folder (`Dockerfile` and `README.md`) to the Space. The Space then pulls this repository and runs the server on port 7860.
3. Your game is at `https://<your-username>-karobar.hf.space`. Every new commit here is picked up on the Space's next rebuild (click **Factory rebuild** in the Space settings).

## Deploy on Render

1. Sign in at https://render.com with GitHub.
2. Click **New → Blueprint**, pick this repository and click **Apply**. Render reads `render.yaml`.
3. When it's live, copy the address (for example `https://karobar.onrender.com`).
4. Optional, to keep it awake: in this repository go to **Settings → Secrets and variables → Actions → Variables**. Add a variable named `GAME_URL` with that address. The *Keep game server awake* workflow then pings it every 10 minutes.

## How it works

- Each game's rules live in one file that runs both in the browser (for games on one device) and on the server: `engine.js` (Desi Tycoon), `ludo-engine.js`, `snakes-engine.js`, `carrom-engine.js`, `onu-engine.js`.
- On Cloudflare, `src/worker.js` keeps each room in a Durable Object, applies moves, plays for computer players and sends everyone the new state.
- Carrom shots are simulated on the server with plain arithmetic, so each browser replays the shot exactly and every screen shows the same result.
- In ONU the server sends each player only their own cards.

`server.js` (Node, Express, Socket.IO) holds each room's game state and applies the rules from `public/js/engine.js`. It also runs the bots from `public/js/ai.js`. Browsers send actions and draw the 3D board with three.js. The rules are original code, and all names and art are original.
