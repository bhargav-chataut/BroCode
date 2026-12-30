# BroCode ⚽

One weekly football poll for the group chat. Everyone picks days, adds a nickname, and taps **Vote**. Players can adjust their hours and choose which days they can bring a car. No accounts or GPS required.

## Publish

### 1. Connect Cloudflare

In [Cloudflare Workers & Pages](https://dash.cloudflare.com/), create a Worker by importing the **bhargav-chataut/BroCode** GitHub repository. Grant access to this repository only. Use the repository root, the name **brocode-votes**, and the deploy command `npx wrangler deploy`. The checked-in page is ready to serve. The configuration creates its own SQLite Durable Object for votes.

Alternatively, from a clone with Node.js 22.13+ and npm, run these commands in the repository root.

```sh
npm install
npx wrangler login
npm run deploy
```

Open the HTTPS `workers.dev` URL from the successful deployment. The entire poll works there too. Use the stable production URL, since preview versions are disabled. Keep login tokens out of the repo.

### 2. Connect GitHub Pages

1. Open [docs/server.json](https://github.com/bhargav-chataut/BroCode/edit/main/docs/server.json). Put the production Worker URL between the empty quotes and commit it to main. For example, use `{"worker":"https://brocode-votes.YOUR-SUBDOMAIN.workers.dev"}` with your actual URL. No API key is needed.
2. In [Settings → Pages](https://github.com/bhargav-chataut/BroCode/settings/pages), choose **Deploy from a branch**, branch **main**, folder **/docs**, then save. If your plan does not support Pages on private repositories, you can keep this repository private and use the Worker link instead.
3. Wait for the Pages deployment, then open **https://bhargav-chataut.github.io/BroCode/**. Vote from one phone, verify the same vote appears on another, then share just the Pages link. The page refreshes every 30 seconds and when you return to it.

GitHub Pages and the Worker share votes, but browser storage is specific to each domain. Ask everyone to use one link consistently so they can edit their own votes.

## How it works

- Each Monday–Sunday poll uses Hattiesburg time. Use the chevron to switch between this week and next. After Sunday's final playable window the next poll opens automatically.
- An evening vote defaults to the last few hours before sunset. Tap the clock to adjust each day. The matcher leaves a five-minute buffer before sunset and looks for at least 30 minutes of shared time.
- **Premium** means 12 or more players with at least two cars. Three cars get priority. **Backup** means 8–11 players with at least two cars. Only people available for the same time window count. Cars are driver offers, not guaranteed seats.
- The poll shows total votes by day and the two best upcoming overlaps. Tap a result for the players and drivers. Tap the vote count to view everyone or remove your own vote.
- [Open-Meteo](https://open-meteo.com/) provides daily sunsets for fixed city coordinates. A local solar estimate covers outages. Player information is never sent to the sunset service.

## Privacy

This is a single public poll for a trusted group. Anyone who finds the link can see nicknames and votes. Use nicknames only. A random key saved in each browser controls its vote, so clearing storage or switching browsers loses editing access. The app cannot verify real identities or prevent voting from multiple devices. The Worker schedules removal of a week's poll data on the Wednesday after that week ends. No schedules or browser keys are committed to GitHub.

## Local development

- Run `npm install`, then `npm run dev` for the poll plus a local Worker. This uses a separate local database.
- Run `npm test` for the matching tests. For API tests, start `npx wrangler dev --local --port 8787 --persist-to .wrangler/test-poll` with an empty local test store, then run `npm run test:api` in another terminal. These tests use only the local server.
- Edit `view.template`, `browser.js`, `poll.js` or `match.mjs`, then run `npm run build` and commit the regenerated `docs/index.html`. Building leaves `docs/server.json` intact.
- Opening the downloaded HTML file directly is a single-device preview. Live votes require deployment.
