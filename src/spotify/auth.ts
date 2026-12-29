/**
 * Spotify login: Authorization Code with PKCE, entirely in the browser (no client secret).
 * https://developer.spotify.com/documentation/web-api/tutorials/code-pkce-flow
 */
import { clearSession, load, remove, save } from "../state";
import { SpotifyError } from "./errors";

const CLIENT_ID = (import.meta.env.VITE_SPOTIFY_CLIENT_ID ?? "").trim();
const AUTHORIZE_URL = "https://accounts.spotify.com/authorize";
const TOKEN_URL = "https://accounts.spotify.com/api/token";
const SCOPE = "user-top-read";
const TIMEOUT_MS = 15_000;

interface PendingLogin {
  state: string;
  verifier: string;
}
interface Tokens {
  access: string;
  refresh: string;
  expiresAt: number;
}
interface TokenResponse {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
}

/** Goes up on every logout, so a request still running cannot bring the old session back. */
let session = 0;
let refreshing: Promise<string> | null = null;

const redirectUri = () => `${location.origin}/callback`;

function base64url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
}
const randomString = () => base64url(crypto.getRandomValues(new Uint8Array(48)));

export function isLoggedIn(): boolean {
  return load<Tokens>("tokens") !== null;
}

/** Sends the user to the Spotify login page. */
export async function login(): Promise<void> {
  if (!CLIENT_ID) throw new SpotifyError("config");
  const pending: PendingLogin = { state: randomString(), verifier: randomString() };
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(pending.verifier));
  save("login", pending);

  location.assign(
    `${AUTHORIZE_URL}?${new URLSearchParams({
      client_id: CLIENT_ID,
      response_type: "code",
      redirect_uri: redirectUri(),
      scope: SCOPE,
      state: pending.state,
      code_challenge_method: "S256",
      code_challenge: base64url(new Uint8Array(hash)),
      show_dialog: "true", // always ask, so the user can switch accounts
    })}`,
  );
}

/**
 * Finishes the login on /callback. The code leaves the address bar and the pending login
 * leaves storage before the exchange starts, so a code can only ever be sent once, even
 * if this runs again or the page is refreshed.
 */
export async function finishLogin(): Promise<void> {
  const params = new URLSearchParams(location.search);
  const pending = load<PendingLogin>("login");
  history.replaceState(null, "", location.pathname);
  remove("login");

  if (!pending || params.get("state") !== pending.state) throw new SpotifyError("login");
  const error = params.get("error");
  if (error) throw new SpotifyError(error === "access_denied" ? "cancelled" : "login");
  const code = params.get("code");
  if (!code) throw new SpotifyError("login");

  const started = session;
  const tokens = await requestTokens(
    { grant_type: "authorization_code", code, redirect_uri: redirectUri(), code_verifier: pending.verifier },
    "login",
  );
  if (started !== session || !tokens.refresh_token) throw new SpotifyError("login");
  store(tokens, tokens.refresh_token);
}

/** A valid access token, refreshed first when it is about to expire (or when forced). */
export async function getAccessToken(rejected?: string): Promise<string> {
  const tokens = load<Tokens>("tokens");
  if (!tokens) throw new SpotifyError("expired");
  const usable = tokens.access !== rejected && tokens.expiresAt - Date.now() > 60_000;
  if (usable) return tokens.access;
  // Requests running side by side share one refresh
  refreshing ??= refresh(tokens).finally(() => (refreshing = null));
  return refreshing;
}

async function refresh(old: Tokens): Promise<string> {
  const started = session;
  const tokens = await requestTokens({ grant_type: "refresh_token", refresh_token: old.refresh }, "expired");
  if (started !== session) throw new SpotifyError("expired");
  store(tokens, tokens.refresh_token ?? old.refresh); // a new refresh token is not always sent
  return tokens.access_token;
}

/** rejectedAs: what a 4xx answer means for the caller. */
async function requestTokens(body: Record<string, string>, rejectedAs: "login" | "expired"): Promise<TokenResponse> {
  let res: Response;
  try {
    res = await fetch(TOKEN_URL, {
      method: "POST",
      body: new URLSearchParams({ client_id: CLIENT_ID, ...body }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new SpotifyError("network");
  }
  if (res.status === 429) throw new SpotifyError("rate", Number(res.headers.get("Retry-After")) || undefined);
  if (res.status >= 500) throw new SpotifyError("server");
  if (!res.ok) throw new SpotifyError(rejectedAs);
  return res.json();
}

function store(tokens: TokenResponse, refreshToken: string): void {
  save("tokens", {
    access: tokens.access_token,
    refresh: refreshToken,
    expiresAt: Date.now() + tokens.expires_in * 1000,
  } satisfies Tokens);
}

/** Forgets the tokens and everything else this app stored. */
const logoutListeners: (() => void)[] = [];
/** Calls fn after every logout, to forget data that is kept in memory. */
export function onLogout(fn: () => void): void {
  logoutListeners.push(fn);
}

export function logout(): void {
  session++;
  refreshing = null;
  clearSession();
  for (const fn of logoutListeners) fn();
}
