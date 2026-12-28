# Music Receipt

Turns your Spotify top songs into a shopping receipt with your photo printed as a barcode.

Vite + TypeScript, with p5.js 1.10.0 (in `public/libraries/`). Work in progress: only the photo page exists so far.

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
- `src/booth/` camera, barcode effect, receipt and printing animation, copied from the p5.js learning project
