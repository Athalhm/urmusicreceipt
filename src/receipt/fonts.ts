import type { ReceiptData } from "./types";

// Same list as FONTS.international in src/booth/paper.js
const FAMILIES = ["Noto Sans", "Noto Sans Arabic", "Noto Sans Hebrew", "Noto Sans Thai", "Noto Sans JP", "Noto Sans KR", "Noto Sans SC"];

/**
 * A canvas does not redraw when a font arrives late, so the fonts for this receipt are
 * loaded before it is drawn. If they cannot be loaded, the system fonts are used instead.
 */
export async function loadReceiptFonts(data: ReceiptData): Promise<void> {
  if (data.font !== "international") return;
  try {
    await import("./international.css");
    const text = [data.title, data.period, data.order, ...data.rows.map((r) => r.text), ...data.payment.flat()].join("");
    await Promise.all([
      document.fonts.load('700 13px "Noto Sans"', "RECEIPT"),
      ...FAMILIES.map((family) => document.fonts.load(`400 13px "${family}"`, text)),
    ]);
  } catch (err) {
    console.warn("International font not loaded:", err);
  }
}
