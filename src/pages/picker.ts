/** Search boxes of the selection page: pick one album, or put together a list of songs. */
import { externalLink, h } from "../dom";
import { formatDuration } from "../format";
import type { AlbumInfo, Track } from "../spotify/api";
import { errorMessage, SpotifyError } from "../spotify/errors";

const TYPING_PAUSE_MS = 400; // search when the user stops typing, not on every key
const MAX_QUERY = 250; // Spotify's limit

/** 50 songs, the same as the longest top list. */
export const MAX_SONGS = 50;

interface SearchOptions<T> {
  id: string;
  label: string;
  search(query: string, signal: AbortSignal): Promise<T[]>;
  /** One result. Called again by refresh(), e.g. after a song was added. */
  row(item: T): HTMLElement;
  /** Errors that only a new login can solve. */
  onSessionEnd(err: SpotifyError): void;
}

function searchBox<T>({ id, label, search, row, onSessionEnd }: SearchOptions<T>) {
  const input = h("input", { type: "search", id, maxLength: MAX_QUERY, autocomplete: "off" });
  const status = h("p", { className: "search-status" });
  status.setAttribute("aria-live", "polite");
  const list = h("ul", { className: "results", hidden: true });
  const root = h("div", {}, h("label", { htmlFor: id, className: "options-title" }, label), input, status, list);

  let results: T[] = [];
  let request: AbortController | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let searched = ""; // query of the results on screen, or of the running request

  function refresh() {
    list.replaceChildren(...results.map((item) => h("li", {}, row(item))));
    list.hidden = !results.length;
  }

  function stop() {
    clearTimeout(timer);
    request?.abort();
    request = null;
  }

  async function run() {
    const query = input.value.trim();
    clearTimeout(timer);
    if (query === searched) return;
    stop();
    searched = query;
    if (!query) {
      results = [];
      status.textContent = "";
      refresh();
      return;
    }
    const { signal } = (request = new AbortController());
    status.textContent = "Searching…";
    try {
      const found = await search(query, signal);
      if (signal.aborted) return;
      results = found;
      status.textContent = results.length ? "" : "Nothing found. Try other words.";
      list.scrollTop = 0;
      refresh();
    } catch (err) {
      if (signal.aborted) return;
      searched = ""; // the same words may be searched again
      results = [];
      refresh();
      if (err instanceof SpotifyError && (err.kind === "expired" || err.kind === "forbidden")) {
        onSessionEnd(err);
        return;
      }
      const retry = h("button", { type: "button", className: "pill small" }, "Try Again");
      retry.addEventListener("click", run);
      status.replaceChildren(errorMessage(err), " ", retry);
    }
  }

  input.addEventListener("input", () => {
    clearTimeout(timer);
    timer = setTimeout(run, TYPING_PAUSE_MS);
  });
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.isComposing) run();
  });

  return {
    root,
    input,
    refresh,
    /** Cancels a running search; the results stay. */
    pause() {
      if (!request && !timer) return;
      stop();
      if (status.textContent === "Searching…") {
        status.textContent = "";
        searched = "";
      }
    },
    /** Forgets the words and the results. */
    clear() {
      stop();
      input.value = searched = "";
      results = [];
      status.textContent = "";
      refresh();
    },
  };
}

/** Small link to the item's page on Spotify, next to a button that does something else. */
function spotifyLink(url: string, name: string) {
  const link = externalLink(url, "↗", "round");
  link.title = "Open on Spotify";
  link.setAttribute("aria-label", `Open ${name} on Spotify`);
  return link;
}

const itemText = (name: string, details: string) =>
  h("span", { className: "item-text" }, h("strong", {}, name), h("small", {}, details));

// ---------- Search Albums ----------
export function albumPicker(options: {
  search(query: string, signal: AbortSignal): Promise<AlbumInfo[]>;
  chosen(): string | null;
  onChoose(id: string): void;
  onSessionEnd(err: SpotifyError): void;
}) {
  const box = searchBox<AlbumInfo>({
    id: "album-search",
    label: "Search for an album",
    search: options.search,
    onSessionEnd: options.onSessionEnd,
    row(album) {
      const count = `${album.trackCount} ${album.trackCount === 1 ? "track" : "tracks"}`;
      const details = [album.artists.join(", "), album.year, count].filter(Boolean).join(" · ");
      const button = h("button", { type: "button", className: "item" }, itemText(album.name, details));
      button.setAttribute("aria-pressed", String(album.id === options.chosen()));
      button.addEventListener("click", () => {
        options.onChoose(album.id);
        for (const b of box.root.querySelectorAll(".item")) b.setAttribute("aria-pressed", String(b === button));
      });
      return h("div", { className: "item-row" }, button, spotifyLink(album.url, album.name));
    },
  });
  return box;
}

// ---------- Custom Receipt ----------
export function songPicker(options: {
  search(query: string, signal: AbortSignal): Promise<Track[]>;
  songs(): Track[];
  onChange(songs: Track[]): void;
  onSessionEnd(err: SpotifyError): void;
}) {
  const sameSong = (a: Track, b: Track) => a.url === b.url && a.name === b.name;
  const title = h("p", { className: "options-title songs-title" });
  title.setAttribute("aria-live", "polite");
  const list = h("ol", { className: "songs" });

  const box = searchBox<Track>({
    id: "song-search",
    label: "Search for songs",
    search: options.search,
    onSessionEnd: options.onSessionEnd,
    row(track) {
      const songs = options.songs();
      const added = songs.some((s) => sameSong(s, track));
      const button = h("button", { type: "button", className: "item" });
      button.disabled = added || songs.length >= MAX_SONGS;
      button.append(
        itemText(track.name, `${track.artists.join(", ")} · ${formatDuration(track.durationMs)}`),
        h("span", { className: "item-action" }, added ? "Added" : "Add"),
      );
      button.addEventListener("click", () => {
        const now = options.songs();
        if (now.length >= MAX_SONGS || now.some((s) => sameSong(s, track))) return;
        change([...now, track]);
        box.input.focus(); // the clicked button is off now
      });
      return h("div", { className: "item-row" }, button, spotifyLink(track.url, track.name));
    },
  });

  function change(songs: Track[]) {
    options.onChange(songs);
    render();
    box.refresh();
  }

  function render() {
    const songs = options.songs();
    title.textContent = songs.length
      ? `Your songs (${songs.length}${songs.length >= MAX_SONGS ? ", the maximum" : ""})`
      : "";
    title.hidden = !songs.length;

    const tool = (text: string, label: string, disabled: boolean, onClick: () => void) => {
      const b = h("button", { type: "button", className: "round", disabled, title: label }, text);
      b.addEventListener("click", onClick);
      return b;
    };
    list.replaceChildren(
      ...songs.map((song, i) => {
        const move = (to: number) => {
          const next = options.songs().slice();
          next.splice(to, 0, ...next.splice(i, 1));
          change(next);
          focusTool(to, to < i ? 0 : 1);
        };
        const row = h(
          "li",
          { className: "item-row" },
          itemText(song.name, song.artists.join(", ")),
          tool("↑", `Move ${song.name} up`, i === 0, () => move(i - 1)),
          tool("↓", `Move ${song.name} down`, i === songs.length - 1, () => move(i + 1)),
          tool("×", `Remove ${song.name}`, false, () => {
            change(options.songs().filter((_, j) => j !== i));
            focusTool(Math.min(i, options.songs().length - 1), 2);
          }),
        );
        for (const b of row.querySelectorAll("button")) b.setAttribute("aria-label", b.title);
        return row;
      }),
    );
  }

  /** The list was drawn again: keep the keyboard where it was. */
  function focusTool(row: number, tool: number) {
    const buttons = list.children[row]?.querySelectorAll("button");
    if (!buttons) box.input.focus();
    else (buttons[tool].disabled ? buttons[tool === 0 ? 1 : 0] : buttons[tool]).focus();
  }

  box.root.append(title, list);
  return {
    ...box,
    refresh() {
      render();
      box.refresh();
    },
    clear() {
      box.clear();
      render();
    },
  };
}
