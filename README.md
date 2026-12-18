# Desi Tycoon — Pakistan Edition

An online 3D property-trading board game for 2–6 players, with a Pakistan theme. It runs in Chrome, Safari, Edge or Firefox on Mac and Windows. One server runs every game, so it doesn't matter whose laptop goes to sleep.

- Roll dice that bounce and tumble, then buy streets from Qissa Khwani to Clifton.
- Build houses and hotels, trade, auction, mortgage, and bankrupt your friends.
- Choose Classic, Tycoon, Land Baron or Architect mode. Add the speed die, house rules or a round limit if you like.
- Bots fill empty seats. If someone drops out, a bot plays for them until they come back.

## Play

Open **https://karobar.hanansajid038.workers.dev** and choose **Play online**. Type your name and click **Create a room**, then send the invite link to your friends. When everyone has joined, start the game.

## Run it yourself

```
npm install
npm start          # http://localhost:3000
```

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

`server.js` (Node, Express, Socket.IO) holds each room's game state and applies the rules from `public/js/engine.js`. It also runs the bots from `public/js/ai.js`. Browsers send actions and draw the 3D board with three.js. The rules are original code, and all names and art are original.
