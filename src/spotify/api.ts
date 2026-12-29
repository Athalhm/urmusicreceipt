/** Spotify Web API calls. Returns small app-side types; raw responses stay in this file. */
import { getAccessToken } from "./auth";
import { SpotifyError } from "./errors";

const API_URL = "https://api.spotify.com/v1";
const TIMEOUT_MS = 15_000;
const MAX_ATTEMPTS = 3;
const MAX_WAIT_S = 10; // a longer Retry-After is shown to the user instead of waited out

export type TimeRange = "short_term" | "medium_term" | "long_term";

export interface Track {
  name: string;
  artists: string[];
  durationMs: number;
  url: string;
}

export interface Artist {
  name: string;
  url: string;
}

interface RawArtist {
  name: string;
  external_urls?: { spotify?: string };
}
interface RawTrack {
  name: string;
  duration_ms: number;
  artists: { name: string }[];
  external_urls?: { spotify?: string };
}

const sleep = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => (clearTimeout(timer), reject(signal.reason)), { once: true });
  });

/** The explanation in an error answer: JSON { error: { message } } or plain text. */
async function readReason(res: Response): Promise<string | undefined> {
  const text = await res.text().catch(() => "");
  let reason: unknown = text;
  try {
    reason = JSON.parse(text)?.error?.message;
  } catch {
    // not JSON: use the text itself
  }
  return typeof reason === "string" ? reason.trim().slice(0, 200) || undefined : undefined;
}

async function get<T>(path: string, params: Record<string, string>, signal: AbortSignal): Promise<T> {
  const query = new URLSearchParams(params).toString();
  let token = await getAccessToken();
  let refreshed = false;

  for (let attempt = 1; ; attempt++) {
    signal.throwIfAborted();
    let res: Response;
    try {
      res = await fetch(`${API_URL}${path}${query && `?${query}`}`, {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]),
      });
      if (res.ok) return await res.json();
    } catch (err) {
      if (signal.aborted) throw err; // the page was left, nobody is waiting
      throw new SpotifyError("network");
    }

    if (res.status === 401) {
      if (refreshed) throw new SpotifyError("expired");
      refreshed = true;
      token = await getAccessToken(token);
      continue;
    }
    if (res.status === 403) throw new SpotifyError("forbidden", undefined, await readReason(res));
    if (res.status === 429) {
      const header = Number(res.headers.get("Retry-After")) || undefined;
      const body = await res.json().catch(() => null);
      if (body?.error?.reason === "QUOTA_EXCEEDED") throw new SpotifyError("quota", header);
      const wait = header ?? 2 ** attempt;
      if (attempt >= MAX_ATTEMPTS || wait > MAX_WAIT_S) throw new SpotifyError("rate", header);
      await sleep(wait * 1000, signal);
      continue;
    }
    throw new SpotifyError("server");
  }
}

/** The user's display name, or null when Spotify has none. */
export async function getUserName(signal: AbortSignal): Promise<string | null> {
  const me = await get<{ display_name: string | null }>("/me", {}, signal);
  return me.display_name;
}

async function getTop<T>(type: "tracks" | "artists", range: TimeRange, signal: AbortSignal): Promise<T[]> {
  // 50 is the maximum per request and also the longest receipt
  const page = await get<{ items: T[] }>(`/me/top/${type}`, { time_range: range, limit: "50" }, signal);
  return page.items;
}

const spotifyUrl = (item: { external_urls?: { spotify?: string } }) =>
  item.external_urls?.spotify ?? "https://open.spotify.com";

export async function getTopArtists(range: TimeRange, signal: AbortSignal): Promise<Artist[]> {
  const items = await getTop<RawArtist>("artists", range, signal);
  return items.map((a) => ({ name: a.name, url: spotifyUrl(a) }));
}

export async function getTopTracks(range: TimeRange, signal: AbortSignal): Promise<Track[]> {
  const items = await getTop<RawTrack>("tracks", range, signal);
  return items.map((t) => ({
    name: t.name,
    artists: t.artists.map((a) => a.name),
    durationMs: t.duration_ms,
    url: spotifyUrl(t),
  }));
}
