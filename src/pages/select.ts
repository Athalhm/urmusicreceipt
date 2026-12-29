/** Page 2. For now: the user's top tracks as a plain list. */
import { APP_NAME } from "../config";
import { byId, externalLink, h } from "../dom";
import { formatDuration } from "../format";
import { navigate, type Page } from "../router";
import { getTopTracks, getUserName, type Track } from "../spotify/api";
import { isLoggedIn, logout } from "../spotify/auth";
import { errorMessage, SpotifyError } from "../spotify/errors";
import { setLoginNotice } from "./login";

export function selectPage(): Page {
  const root = byId("page-select");
  const user = h("span", { className: "user" });
  const logoutBtn = h("button", { type: "button", className: "pill small" }, "Log Out");
  const content = h("div", { className: "content" });
  content.setAttribute("aria-live", "polite");
  let request: AbortController | null = null;

  const endSession = (notice = "") => {
    request?.abort();
    logout();
    user.textContent = "";
    content.replaceChildren();
    setLoginNotice(notice);
    navigate("/", { replace: true });
  };
  logoutBtn.addEventListener("click", () => endSession());

  async function loadTracks() {
    request?.abort();
    const { signal } = (request = new AbortController());
    content.replaceChildren(h("p", { className: "status" }, "Loading your top tracks…"));
    try {
      const [name, tracks] = await Promise.all([getUserName(signal), getTopTracks("short_term", 10, signal)]);
      if (signal.aborted) return;
      user.textContent = name ?? "";
      content.replaceChildren(trackList(tracks));
    } catch (err) {
      if (signal.aborted) return;
      request.abort(); // stop the other request as well
      // Only a new login helps with these two
      if (err instanceof SpotifyError && (err.kind === "expired" || err.kind === "forbidden")) {
        endSession(errorMessage(err));
        return;
      }
      const retry = h("button", { type: "button", className: "pill small" }, "Try Again");
      retry.addEventListener("click", loadTracks);
      const message = h("p", { className: "notice" }, errorMessage(err));
      message.setAttribute("role", "alert");
      content.replaceChildren(message, retry);
    }
  }

  root.append(
    h("header", { className: "topbar" }, h("strong", {}, APP_NAME), h("div", { className: "account" }, user, logoutBtn)),
    content,
  );

  return {
    root,
    guard: () => (isLoggedIn() ? undefined : "/"),
    enter: loadTracks,
    leave: () => request?.abort(),
  };
}

function trackList(tracks: Track[]): HTMLElement {
  if (!tracks.length) {
    return h("p", { className: "status" }, "No top tracks yet. Listen to more music on Spotify and come back later.");
  }
  const list = h("ol", { className: "tracks" });
  for (const t of tracks) {
    list.append(
      h("li", {}, externalLink(t.url, `${t.name} - ${t.artists.join(", ")}`), h("span", {}, formatDuration(t.durationMs))),
    );
  }
  const logo = h("img", { src: "/assets/spotify-logo-black.svg", alt: "Spotify", width: 100 });
  return h(
    "section",
    {},
    h("h1", {}, "Top Tracks"),
    h("p", { className: "period" }, "Last 4 Weeks"),
    list,
    h("p", { className: "attribution" }, "Music data provided by", logo),
  );
}
