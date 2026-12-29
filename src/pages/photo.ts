/** Page 3: the copied receipt barcode page (src/booth), printing the chosen receipt. */
import { byId } from "../dom";
import { loadReceiptFonts } from "../receipt/fonts";
import { navigate, type Page } from "../router";
import { loadReceipt } from "../selection";
import { isLoggedIn, logout } from "../spotify/auth";

declare global {
  interface Window {
    DASHBOARD: { open(id: string | null): void; onBack(): void };
  }
}

export function photoPage(): Page {
  let visit = 0;
  window.DASHBOARD.onBack = () => navigate("/select");
  // Deletes the token and all data; the selection page then redirects to the login page
  window.RECEIPT.onDone = logout;

  return {
    root: byId("app"),
    guard: () => (!isLoggedIn() ? "/" : loadReceipt() ? undefined : "/select"),
    async enter() {
      const current = ++visit;
      window.DASHBOARD.open("receipt");
      const data = loadReceipt();
      if (!data) return;
      try {
        await loadReceiptFonts(data);
        if (current === visit) await window.RECEIPT.setData(data);
      } catch (err) {
        // The receipt cannot be printed without the Spotify logo: let the user start over
        console.warn("Receipt not ready:", err);
        if (current === visit) navigate("/select");
      }
    },
    leave() {
      visit++;
      window.DASHBOARD.open(null); // stops the camera and the animation, forgets the photo
      window.RECEIPT.setData(null);
    },
  };
}
