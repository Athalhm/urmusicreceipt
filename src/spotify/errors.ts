export type ErrorKind =
  | "config" // no Client ID in .env
  | "cancelled" // the user declined on the Spotify page
  | "login" // the login could not be verified or finished
  | "expired" // the session is over, log in again
  | "forbidden" // 403: not on the app's user list, owner without Premium, ...
  | "rate" // 429: too many requests
  | "quota" // 429 with QUOTA_EXCEEDED: retrying soon does not help
  | "network" // offline, blocked or timed out
  | "server"; // anything else Spotify answered

export class SpotifyError extends Error {
  constructor(
    readonly kind: ErrorKind,
    /** Seconds until a retry makes sense, when Spotify said so. */
    readonly retryAfter?: number,
    /** Spotify's own explanation, plain text. */
    readonly reason?: string,
  ) {
    super(kind);
  }
}

function waitText(seconds?: number): string {
  if (!seconds) return "in a little while";
  if (seconds < 90) return `in ${Math.ceil(seconds)} seconds`;
  if (seconds < 5400) return `in ${Math.ceil(seconds / 60)} minutes`;
  return `in about ${Math.ceil(seconds / 3600)} hours`;
}

export function errorMessage(err: unknown): string {
  if (!(err instanceof SpotifyError)) return "Something went wrong. Please try again.";
  switch (err.kind) {
    case "config":
      return "The Spotify Client ID is missing. Set VITE_SPOTIFY_CLIENT_ID in .env, or in the settings of your web host, then restart or redeploy the app.";
    case "cancelled":
      return "Login was cancelled. Log in with Spotify to make your receipt.";
    case "login":
      return "We could not complete the login. Please try again.";
    case "expired":
      return "Your session has expired. Please log in again.";
    case "forbidden":
      return (
        "Spotify refused access. Check that this account is on the app's user list and that the app owner has Spotify Premium, then log in again." +
        (err.reason ? ` Spotify says: "${err.reason}"` : "")
      );
    case "rate":
      return `Spotify is getting too many requests. Try again ${waitText(err.retryAfter)}.`;
    case "quota":
      return `This app has reached its Spotify request limit. Try again ${waitText(err.retryAfter)}.`;
    case "network":
      return "We could not reach Spotify. Check your connection and try again.";
    case "server":
      return "Spotify could not answer the request. Please try again.";
  }
}
