/** Turns Spotify data into the simple ReceiptData the receipt code draws. */
import { APP_NAME } from "../config";
import { formatDuration, pad2 } from "../format";
import type { ReceiptData, ReceiptFont, ReceiptRow } from "../receipt/types";
import type { Artist, Track } from "./api";

export interface ReceiptInfo {
  /** Second line of the receipt: the time period, or the album exactly as Spotify names it. */
  period: string;
  periodUrl?: string;
  userName: string;
  font: ReceiptFont;
  date: Date;
}

function build(info: ReceiptInfo, rows: ReceiptRow[], totals: ReceiptData["totals"]): ReceiptData {
  const { date, userName } = info;
  const longDate = date.toLocaleDateString("en-US", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });
  return {
    title: APP_NAME.toUpperCase(),
    period: info.period,
    periodUrl: info.periodUrl,
    order: `ORDER #0001 FOR ${userName}`,
    date: longDate.toUpperCase(),
    rows,
    totals: [["ITEM COUNT:", String(rows.length)], ...totals],
    payment: [
      ["CARD #:", `**** **** **** ${date.getFullYear()}`],
      ["AUTH CODE:", `${pad2(date.getMonth() + 1)}${pad2(date.getDate())}${pad2(date.getFullYear() % 100)}`],
      ["CARDHOLDER:", userName],
    ],
    thanks: "THANK YOU FOR LISTENING!",
    font: info.font,
  };
}

export function tracksReceipt(tracks: Track[], info: ReceiptInfo): ReceiptData {
  const totalMs = tracks.reduce((sum, t) => sum + t.durationMs, 0);
  return build(
    info,
    tracks.map((t, i) => ({
      qty: pad2(i + 1),
      text: `${t.name} - ${t.artists.join(", ")}`,
      amount: formatDuration(t.durationMs),
      url: t.url,
    })),
    [["TOTAL:", formatDuration(totalMs)]],
  );
}

export function artistsReceipt(artists: Artist[], info: ReceiptInfo): ReceiptData {
  return build(
    info,
    artists.map((a, i) => ({ qty: pad2(i + 1), text: a.name, url: a.url })),
    [],
  );
}
