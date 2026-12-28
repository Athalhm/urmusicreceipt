import { defineConfig } from "vite";
import { APP_NAME } from "./src/config.ts";

// Spotify does not accept "localhost" as a redirect URI, so use the loopback IP
const server = { host: "127.0.0.1", port: 5173, strictPort: true };

export default defineConfig({
  server,
  preview: server,
  plugins: [
    {
      name: "app-name",
      transformIndexHtml: (html) => html.replaceAll("%APP_NAME%", APP_NAME),
    },
  ],
});
