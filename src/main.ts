import "./booth/booth.css";
import "./pages.css";

// Copied receipt barcode page. The files attach to window (UI, Camera, DASHBOARD,
// RECEIPT), so the order matters: same order as the original index.html.
import "./booth/dashboard.js";
import "./booth/camera.js";
import "./booth/photo-input.js";
import "./booth/blocks.js";
import "./booth/paper.js";
import "./booth/printer.js";
import "./booth/receipt.js";

import { callbackPage } from "./pages/callback";
import { privacyPage, termsPage } from "./pages/legal";
import { loginPage } from "./pages/login";
import { photoPage } from "./pages/photo";
import { selectPage } from "./pages/select";
import { startRouter } from "./router";

if (location.hostname === "localhost") {
  // Spotify only accepts the loopback IP, and storage is separate for each address
  location.replace(location.href.replace("//localhost", "//127.0.0.1"));
} else {
  startRouter({
    "/": loginPage(),
    "/callback": callbackPage(),
    "/select": selectPage(),
    "/photo": photoPage(),
    "/terms": termsPage(),
    "/privacy": privacyPage(),
  });
}
