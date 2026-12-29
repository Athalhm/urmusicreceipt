/** Page 1: login. Also shows why a login or a session ended. */
import { APP_NAME, APP_TAGLINE } from "../config";
import { byId, h } from "../dom";
import type { Page } from "../router";
import { isLoggedIn, login } from "../spotify/auth";
import { errorMessage } from "../spotify/errors";

let notice = "";
/** Message to show the next time the login page opens. */
export function setLoginNotice(text: string): void {
  notice = text;
}

export function loginPage(): Page {
  const root = byId("page-login");
  const message = h("p", { className: "notice", hidden: true });
  message.setAttribute("role", "alert");
  const button = h("button", { type: "button", className: "pill" }, "Log in with Spotify");
  const legalLink = (href: string, text: string) => {
    const a = h("a", { href }, text);
    a.dataset.link = "";
    return a;
  };

  const showMessage = (text: string) => {
    message.textContent = text;
    message.hidden = !text;
  };

  button.addEventListener("click", async () => {
    button.disabled = true;
    showMessage("");
    try {
      await login();
    } catch (err) {
      button.disabled = false;
      showMessage(errorMessage(err));
    }
  });
  // Coming back from the Spotify page with the browser's Back button
  window.addEventListener("pageshow", () => (button.disabled = false));

  root.append(
    h(
      "div",
      { className: "login" },
      h("h1", {}, APP_NAME),
      h("p", { className: "tagline" }, APP_TAGLINE),
      message,
      button,
      h(
        "p",
        { className: "legal-line" },
        "By logging in, you agree to the ",
        legalLink("/terms", "Terms of Use"),
        " and the ",
        legalLink("/privacy", "Privacy Policy"),
        ".",
      ),
    ),
  );

  return {
    root,
    guard: () => (isLoggedIn() ? "/select" : undefined),
    enter() {
      button.disabled = false;
      showMessage(notice);
      notice = "";
    },
  };
}
