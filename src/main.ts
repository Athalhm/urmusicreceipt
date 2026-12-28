import "./booth/booth.css";

// Copied receipt barcode page. The files attach to window (UI, Camera, DASHBOARD,
// RECEIPT), so the order matters: same order as the original index.html.
import "./booth/dashboard.js";
import "./booth/camera.js";
import "./booth/photo-input.js";
import "./booth/blocks.js";
import "./booth/paper.js";
import "./booth/printer.js";
import "./booth/receipt.js";

declare global {
  interface Window {
    DASHBOARD: { open(id: string): void };
  }
}

window.DASHBOARD.open("receipt");
