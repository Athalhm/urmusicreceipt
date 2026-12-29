/** What the user picked on the selection page. Kept in sessionStorage. */
import type { ReceiptData, ReceiptFont } from "./receipt/types";
import type { TimeRange, Track } from "./spotify/api";
import { load, remove, save } from "./state";

export const TYPES = { tracks: "Top Tracks", artists: "Top Artists", album: "Search Albums", custom: "Custom Receipt" } as const;
export const RANGES: Record<TimeRange, string> = {
  short_term: "Last 4 Weeks",
  medium_term: "Last 6 Months",
  long_term: "Last 12 Months",
};
export const LENGTHS = { "10": "Top 10", "50": "Top 50" } as const;
export const FONTS: Record<ReceiptFont, string> = { classic: "Classic", international: "International" };

export interface Selection {
  type: keyof typeof TYPES;
  range: TimeRange;
  length: keyof typeof LENGTHS;
  font: ReceiptFont;
  /** Spotify ID of the album for "Search Albums". */
  albumId: string | null;
  /** Songs for "Custom Receipt", in the user's order. */
  songs: Track[];
}

const DEFAULTS: Selection = { type: "tracks", range: "short_term", length: "10", font: "classic", albumId: null, songs: [] };

export function loadSelection(): Selection {
  const s = { ...DEFAULTS, ...load<Partial<Selection>>("selection") };
  // Stored values from another version of the app fall back to the defaults
  const valid = s.type in TYPES && s.range in RANGES && s.length in LENGTHS && s.font in FONTS;
  return valid ? s : { ...DEFAULTS };
}
export const saveSelection = (s: Selection) => save("selection", s);

export const loadReceipt = () => load<ReceiptData>("receipt");

/** The receipt that goes to the photo page; null while there is nothing to print. */
export function saveReceipt(data: ReceiptData | null): void {
  if (data) save("receipt", data);
  else remove("receipt");
}
