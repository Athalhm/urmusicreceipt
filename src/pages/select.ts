/** Page 2: choose what goes on the receipt, with a live preview. */
import { APP_NAME } from "../config";
import { byId, externalLink, h } from "../dom";
import { loadReceiptFonts } from "../receipt/fonts";
import type { ReceiptData, ReceiptGraphics } from "../receipt/types";
import { navigate, type Page } from "../router";
import {
  FONTS,
  LENGTHS,
  loadSelection,
  RANGES,
  saveReceipt,
  saveSelection,
  TYPES,
  type Selection,
} from "../selection";
import { getTopArtists, getTopTracks, getUserName, type Artist, type Track } from "../spotify/api";
import { isLoggedIn, logout, onLogout } from "../spotify/auth";
import { errorMessage, SpotifyError } from "../spotify/errors";
import { artistsReceipt, tracksReceipt } from "../spotify/toReceipt";
import { setLoginNotice } from "./login";

export function selectPage(): Page {
  const root = byId("page-select");
  const user = h("span", { className: "user" });
  const logoutBtn = h("button", { type: "button", className: "pill small" }, "Log Out");
  const status = h("div", { className: "preview-status" });
  status.setAttribute("aria-live", "polite");
  const preview = h("div", { className: "preview" });
  const options = h("form", { className: "options" });
  const continueBtn = h("button", { type: "button", className: "pill", disabled: true }, "Continue to Photo");

  let selection = loadSelection();
  let request: AbortController | null = null;
  // Answers from Spotify, in memory only: switching back to an option is instant
  let userName: string | null = null;
  const tracks = new Map<string, Track[]>();
  const artists = new Map<string, Artist[]>();

  // Also runs for "Done" on the photo page
  onLogout(() => {
    request?.abort();
    userName = null;
    tracks.clear();
    artists.clear();
    selection = loadSelection();
    user.textContent = "";
    preview.replaceChildren();
    status.replaceChildren();
  });
  const endSession = (notice = "") => {
    logout();
    setLoginNotice(notice);
    navigate("/", { replace: true });
  };
  logoutBtn.addEventListener("click", () => endSession());
  continueBtn.addEventListener("click", () => navigate("/photo"));

  // ---------- Data ----------
  async function cached<T>(cache: Map<string, T[]>, key: string, fetchItems: () => Promise<T[]>): Promise<T[]> {
    const items = cache.get(key) ?? (await fetchItems());
    cache.set(key, items);
    return items;
  }

  async function loadReceiptData(s: Selection, signal: AbortSignal): Promise<ReceiptData> {
    const count = Number(s.length);
    const loadItems = async () => {
      if (s.type === "tracks") {
        const items = await cached(tracks, s.range, () => getTopTracks(s.range, signal));
        return (info: Parameters<typeof tracksReceipt>[1]) => tracksReceipt(items.slice(0, count), info);
      }
      const items = await cached(artists, s.range, () => getTopArtists(s.range, signal));
      return (info: Parameters<typeof artistsReceipt>[1]) => artistsReceipt(items.slice(0, count), info);
    };
    const [name, toReceipt] = await Promise.all([userName ?? getUserName(signal), loadItems()]);
    userName = name || "Spotify user";
    return toReceipt({ period: RANGES[s.range], userName, font: s.font, date: new Date() });
  }

  // ---------- Preview ----------
  /** Loads and draws the current selection. A newer call cancels an older one. */
  async function update() {
    request?.abort();
    const controller = (request = new AbortController());
    const { signal } = controller;
    continueBtn.disabled = true;
    saveReceipt(null);
    preview.classList.add("loading");
    // The previous receipt stays visible (dimmed), so the page does not jump
    status.replaceChildren(preview.firstChild ? "" : h("p", { className: "status" }, "Loading your receipt…"));

    try {
      const data = await loadReceiptData(selection, signal);
      if (signal.aborted) return;
      user.textContent = userName;

      if (!data.rows.length) {
        preview.replaceChildren();
        status.replaceChildren(
          h("p", { className: "status" }, "Spotify has no data for this period yet. Try a longer time period."),
        );
        return;
      }
      await loadReceiptFonts(data);
      if (signal.aborted) return;
      const receipt = await window.RECEIPT.preview(data);
      if (!signal.aborted) {
        preview.replaceChildren(...previewElements(receipt, data));
        status.replaceChildren();
        saveReceipt(data);
        continueBtn.disabled = false;
      }
      receipt.remove();
    } catch (err) {
      if (signal.aborted) return;
      controller.abort(); // stop the other request as well
      // Only a new login helps with these two
      if (err instanceof SpotifyError && (err.kind === "expired" || err.kind === "forbidden")) {
        endSession(errorMessage(err));
        return;
      }
      const retry = h("button", { type: "button", className: "pill small" }, "Try Again");
      retry.addEventListener("click", update);
      const message = h("p", { className: "notice" }, errorMessage(err));
      message.setAttribute("role", "alert");
      preview.replaceChildren();
      status.replaceChildren(message, retry);
    } finally {
      if (request === controller) preview.classList.remove("loading");
    }
  }

  // ---------- Options ----------
  function choose(change: Partial<Selection>) {
    selection = { ...selection, ...change };
    saveSelection(selection);
    update();
  }

  function radioGroup<K extends "range" | "length" | "font">(title: string, key: K, choices: Record<Selection[K], string>) {
    const row = h("div", { className: "choices" });
    for (const [value, label] of Object.entries(choices) as [Selection[K], string][]) {
      const input = h("input", { type: "radio", name: key, value, checked: selection[key] === value });
      input.addEventListener("change", () => choose({ [key]: value }));
      row.append(h("label", {}, input, h("span", {}, label)));
    }
    return h("fieldset", {}, h("legend", {}, title), row);
  }

  function renderOptions() {
    const type = h("select", { id: "receipt-type" });
    for (const [value, label] of Object.entries(TYPES)) type.append(h("option", { value }, label));
    type.value = selection.type;
    type.addEventListener("change", () => choose({ type: type.value as Selection["type"] }));
    options.replaceChildren(
      h("label", { htmlFor: "receipt-type", className: "options-title" }, "Receipt Type"),
      type,
      radioGroup("Time Period", "range", RANGES),
      radioGroup("Length", "length", LENGTHS),
      radioGroup("Font", "font", FONTS),
    );
  }

  options.addEventListener("submit", (e) => e.preventDefault());
  root.append(
    h("header", { className: "topbar" }, h("strong", {}, APP_NAME), h("div", { className: "account" }, user, logoutBtn)),
    h("div", { className: "select-body" }, options, h("section", { className: "preview-column" }, status, preview)),
    h("div", { className: "continue-bar" }, continueBtn),
  );

  return {
    root,
    guard: () => (isLoggedIn() ? undefined : "/"),
    enter() {
      renderOptions();
      update();
    },
    leave: () => request?.abort(),
  };
}

/** The receipt picture, with a real link to Spotify on top of every row. */
function previewElements(receipt: ReceiptGraphics, data: ReceiptData): HTMLElement[] {
  const canvas = h("canvas", { width: receipt.elt.width, height: receipt.elt.height });
  canvas.getContext("2d")?.drawImage(receipt.elt, 0, 0);
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", `Receipt preview, ${data.period.toLowerCase()}, ${data.rows.length} items`);

  const percent = (n: number) => `${(n / receipt.height) * 100}%`;
  const links = receipt.links.map(({ y, height, url, text }) => {
    const link = externalLink(url, text, "row-link");
    link.title = "Open on Spotify";
    link.style.top = percent(y);
    link.style.height = percent(height);
    return link;
  });
  return [canvas, ...links];
}
