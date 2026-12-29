/** /callback: Spotify sends the user back here after the login. */
import { byId, h } from "../dom";
import { navigate, type Page } from "../router";
import { finishLogin, isLoggedIn } from "../spotify/auth";
import { errorMessage } from "../spotify/errors";
import { setLoginNotice } from "./login";

export function callbackPage(): Page {
  const root = byId("page-callback");
  root.append(h("p", { className: "status" }, "Logging you in…"));

  return {
    root,
    // Opened or refreshed without a login answer: nothing to finish
    guard: () => (location.search ? undefined : isLoggedIn() ? "/select" : "/"),
    async enter() {
      try {
        await finishLogin();
      } catch (err) {
        setLoginNotice(errorMessage(err));
      }
      // The user may have pressed Back while the login was finishing
      if (location.pathname === "/callback") navigate(isLoggedIn() ? "/select" : "/", { replace: true });
    },
  };
}
