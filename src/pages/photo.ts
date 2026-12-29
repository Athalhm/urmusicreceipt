/** Page 3: the copied receipt barcode page (src/booth). */
import { byId } from "../dom";
import type { Page } from "../router";

declare global {
  interface Window {
    DASHBOARD: { open(id: string | null): void };
  }
}

export function photoPage(): Page {
  return {
    root: byId("app"),
    enter: () => window.DASHBOARD.open("receipt"),
    leave: () => window.DASHBOARD.open(null), // stops the camera and the animation
  };
}
