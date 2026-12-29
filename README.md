# Music Receipt

Turns your Spotify top songs into a shopping receipt with your photo printed as a barcode.

Vite + TypeScript, with p5.js 1.10.0 (in `public/libraries/`). A receipt can show your top tracks, your top artists, an album (up to 100 tracks) or a list of up to 50 songs you put together yourself.

"Print" makes a page 80 mm wide and as long as the receipt. On other paper sizes the browser may shrink a long receipt to fit one page.

## Spotify setup

1. Create an app in the [Spotify Developer Dashboard](https://developer.spotify.com/dashboard) (the owner needs Spotify Premium).
2. Add the redirect URI `http://127.0.0.1:5173/callback`.
3. Add the people who may log in under **User Management** (up to five besides the owner).
4. Copy `.env.example` to `.env` and fill in the Client ID. No client secret is needed; never put one in this project.

## Running it

```
npm install
npm run dev
```

Open http://127.0.0.1:5173 (not `localhost`, Spotify does not accept it as a redirect URI).

- `npm run typecheck` checks the types
- `npm run build` checks the types and builds into `dist/`

## Deploying to Vercel

1. In the Vercel project, open Settings > Environment Variables and add `VITE_SPOTIFY_CLIENT_ID` with the Client ID. Never add the client secret.
2. In the Spotify Developer Dashboard, add the redirect URI `https://<your-domain>/callback`. It must match exactly, so use the project's main domain, not a preview URL.
3. Redeploy. The Client ID is built into the app, so a change only takes effect in a new deployment.

`vercel.json` sends every address to `index.html`; without it `/callback` and a refresh on `/select` answer 404.

The photo page has a timer (off, 3, 5 or 10 seconds) in its settings.

## Structure

- `src/config.ts` app name and tagline
- `src/router.ts`, `src/state.ts` client-side routing and session storage
- `src/spotify/` login (Authorization Code with PKCE), API calls and error messages
- `src/selection.ts` the options on the selection page and what was chosen
- `src/receipt/` the receipt data format and the International font (Noto Sans, self-hosted, OFL-1.1)
- `src/pages/` login, callback, selection, photo, terms and privacy pages
- `src/booth/` camera, barcode effect, receipt and printing animation, copied from the p5.js learning project
