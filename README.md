# Music Receipt

Turns your Spotify top songs into a shopping receipt with your photo printed as a barcode.

Vite + TypeScript, with p5.js 1.10.0 (in `public/libraries/`). Work in progress: login, choosing the receipt (top tracks or artists), taking or uploading a photo, and printing or downloading the receipt work. Album search and custom receipts are still to come.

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

## Structure

- `src/config.ts` app name and tagline
- `src/router.ts`, `src/state.ts` client-side routing and session storage
- `src/spotify/` login (Authorization Code with PKCE), API calls and error messages
- `src/selection.ts` the options on the selection page and what was chosen
- `src/receipt/` the receipt data format and the International font (Noto Sans, self-hosted, OFL-1.1)
- `src/pages/` login, callback, selection, photo, terms and privacy pages
- `src/booth/` camera, barcode effect, receipt and printing animation, copied from the p5.js learning project
