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
import {
  getAlbum,
  getTopArtists,
  getTopTracks,
  getUserName,
  searchAlbums,
  searchTracks,
  type Album,
  type Artist,
  type Track,
} from "../spotify/api";
import { isLoggedIn, logout, onLogout } from "../spotify/auth";
import { errorMessage, SpotifyError } from "../spotify/errors";
import { artistsReceipt, tracksReceipt } from "../spotify/toReceipt";
import { setLoginNotice } from "./login";
import { albumPicker, songPicker } from "./picker";

export function selectPage(): Page {
  const root = byId("page-select");
  const user = h("span", { className: "user" });
  const logoutBtn = h("button", { type: "button", className: "pill small" }, "Log Out");
  const status = h("div", { className: "preview-status" });
  status.setAttribute("aria-live", "polite");
  const preview = h("div", { className: "preview" });
  const note = h("p", { className: "preview-note", hidden: true });
  const options = h("form", { className: "options" });
  const continueBtn = h("button", { type: "button", className: "pill", disabled: true }, "Continue to Photo");

  let selection = loadSelection();
  let request: AbortController | null = null;
  // Answers from Spotify, in memory only: switching back to an option is instant
  let userName: string | null = null;
  const tracks = new Map<string, Track[]>();
  const artists = new Map<string, Artist[]>();
  const albums = new Map<string, Album>();

  // Also runs for "Done" on the photo page
  onLogout(() => {
    request?.abort();
    userName = null;
    tracks.clear();
    artists.clear();
    albums.clear();
    selection = loadSelection();
    albumBox.clear();
    songBox.clear();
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

  const onSessionEnd = (err: SpotifyError) => endSession(errorMessage(err));
  const albumBox = albumPicker({
    search: searchAlbums,
    chosen: () => selection.albumId,
    onChoose: (albumId) => choose({ albumId }),
    onSessionEnd,
  });
  const songBox = songPicker({
    search: searchTracks,
    songs: () => selection.songs,
    onChange: (songs) => choose({ songs }),
    onSessionEnd,
  });

  // ---------- Data ----------
  async function cached<T>(cache: Map<string, T>, key: string, fetchItem: () => Promise<T>): Promise<T> {
    const item = cache.get(key) ?? (await fetchItem());
    cache.set(key, item);
    return item;
  }

  /** What to say when there is nothing to put on the receipt. */
  function emptyText(s: Selection): string {
    if (s.type === "album") {
      return s.albumId ? "Spotify lists no tracks for this album." : "Search for an album to see its receipt.";
    }
    if (s.type === "custom") return "Search for songs and add them to make your own receipt.";
    return "Spotify has no data for this period yet. Try a longer time period.";
  }
  const nothingChosen = (s: Selection) =>
    (s.type === "album" && !s.albumId) || (s.type === "custom" && !s.songs.length);

  type Info = Parameters<typeof tracksReceipt>[1];
  /** Loads the items and returns how to make a receipt from them. */
  async function loadItems(s: Selection, signal: AbortSignal): Promise<(info: Info) => ReceiptData> {
    const count = Number(s.length);
    const period = RANGES[s.range].toUpperCase();
    switch (s.type) {
      case "tracks": {
        const items = await cached(tracks, s.range, () => getTopTracks(s.range, signal));
        return (info) => tracksReceipt(items.slice(0, count), { ...info, period });
      }
      case "artists": {
        const items = await cached(artists, s.range, () => getTopArtists(s.range, signal));
        return (info) => artistsReceipt(items.slice(0, count), { ...info, period });
      }
      case "album": {
        const id = s.albumId ?? "";
        const album = await cached(albums, id, () => getAlbum(id, signal));
        if (signal.aborted) throw signal.reason;
        showNote(
          album.trackCount > album.tracks.length
            ? `This album has ${album.trackCount} tracks. The receipt shows the first ${album.tracks.length}.`
            : "",
        );
        const name = `${album.name} - ${album.artists.join(", ")}`;
        return (info) => tracksReceipt(album.tracks, { ...info, period: name, periodUrl: album.url });
      }
      case "custom":
        return (info) => tracksReceipt(s.songs, { ...info, period: "CUSTOM RECEIPT" });
    }
  }

  async function loadReceiptData(s: Selection, signal: AbortSignal): Promise<ReceiptData> {
    const [name, toReceipt] = await Promise.all([userName ?? getUserName(signal), loadItems(s, signal)]);
    userName = name || "Spotify user";
    return toReceipt({ period: "", userName, font: s.font, date: new Date() });
  }

  function showNote(text: string) {
    note.textContent = text;
    note.hidden = !text;
  }

  // ---------- Preview ----------
  /** Loads and draws the current selection. A newer call cancels an older one. */
  async function update() {
    request?.abort();
    const controller = (request = new AbortController());
    const { signal } = controller;
    continueBtn.disabled = true;
    saveReceipt(null);
    showNote("");
    if (nothingChosen(selection)) {
      preview.classList.remove("loading");
      preview.replaceChildren();
      status.replaceChildren(h("p", { className: "status" }, emptyText(selection)));
      return;
    }
    preview.classList.add("loading");
    // The previous receipt stays visible (dimmed), so the page does not jump
    status.replaceChildren(preview.firstChild ? "" : h("p", { className: "status" }, "Loading your receipt…"));

    try {
      const data = await loadReceiptData(selection, signal);
      if (signal.aborted) return;
      user.textContent = userName;

      if (!data.rows.length) {
        preview.replaceChildren();
        status.replaceChildren(h("p", { className: "status" }, emptyText(selection)));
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
    const topOptions = [radioGroup("Time Period", "range", RANGES), radioGroup("Length", "length", LENGTHS)];
    const showOptions = () => {
      const { type: current } = selection;
      const top = current === "tracks" || current === "artists";
      for (const group of topOptions) group.hidden = !top;
      albumBox.root.hidden = current !== "album";
      songBox.root.hidden = current !== "custom";
      options.classList.toggle("searching", !top);
      if (current !== "album") albumBox.pause();
      if (current !== "custom") songBox.pause();
    };
    type.addEventListener("change", showOptions);
    options.replaceChildren(
      h("label", { htmlFor: "receipt-type", className: "options-title" }, "Receipt Type"),
      type,
      ...topOptions,
      radioGroup("Font", "font", FONTS),
      albumBox.root,
      songBox.root,
    );
    albumBox.refresh();
    songBox.refresh();
    showOptions();
  }

  options.addEventListener("submit", (e) => e.preventDefault());
  root.append(
    h("header", { className: "topbar" }, h("strong", {}, APP_NAME), h("div", { className: "account" }, user, logoutBtn)),
    h("div", { className: "select-body" }, options, h("section", { className: "preview-column" }, note, status, preview)),
    h("div", { className: "continue-bar" }, continueBtn),
  );

  return {
    root,
    guard: () => (isLoggedIn() ? undefined : "/"),
    enter() {
      renderOptions();
      update();
    },
    leave() {
      request?.abort();
      albumBox.pause();
      songBox.pause();
    },
  };
}

/** The receipt picture, with a real link to Spotify on top of every row. */
function previewElements(receipt: ReceiptGraphics, data: ReceiptData): HTMLElement[] {
  const canvas = h("canvas", { width: receipt.elt.width, height: receipt.elt.height });
  canvas.getContext("2d")?.drawImage(receipt.elt, 0, 0);
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", `Receipt preview, ${data.period}, ${data.rows.length} items`);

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
