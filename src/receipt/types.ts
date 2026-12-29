export type ReceiptFont = "classic" | "international";

export interface ReceiptRow {
  /** Position on the list: "01", "02", ... */
  qty: string;
  /** Names exactly as Spotify returns them. */
  text: string;
  /** Missing for items without a duration, such as artists. */
  amount?: string;
  /** The item's page on Spotify. */
  url: string;
}

/** Everything the receipt shows, ready to print. The receipt code never sees API responses. */
export interface ReceiptData {
  title: string;
  period: string;
  /** Set when the period line is something on Spotify, such as an album. */
  periodUrl?: string;
  order: string;
  date: string;
  rows: ReceiptRow[];
  /** Label and value pairs under the rows: ITEM COUNT, TOTAL. */
  totals: [label: string, value: string][];
  /** Decoration: CARD #, AUTH CODE, CARDHOLDER. */
  payment: [label: string, value: string][];
  thanks: string;
  font: ReceiptFont;
}

/** A drawn receipt (p5.Graphics); remove() it when it is no longer needed. */
export interface ReceiptGraphics {
  elt: HTMLCanvasElement;
  width: number;
  height: number;
  /** Where each row is, so the page can put a Spotify link on top. */
  links: { y: number; height: number; url: string; text: string }[];
  remove(): void;
}

declare global {
  interface Window {
    RECEIPT: {
      /** Draws the receipt with the photo placeholder. */
      preview(data: ReceiptData): Promise<ReceiptGraphics>;
      /** Sets what the photo page prints (null = nothing). */
      setData(data: ReceiptData | null): Promise<void>;
      /** "Done" was pressed; set by src/pages/photo.ts. */
      onDone(): void;
    };
  }
}
