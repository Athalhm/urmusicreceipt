/** Terms of Use and Privacy Policy, required by the Spotify Developer Terms (section V). */
import { APP_NAME, CONTACT_URL, SPOTIFY_APPS_URL } from "../config";
import { byId, externalLink, h } from "../dom";
import type { Page } from "../router";

type Section = [title: string, ...body: (string | Node)[]];

function legalPage(rootId: string, title: string, sections: Section[]): Page {
  const root = byId(rootId);
  const back = h("a", { href: "/", className: "pill small" }, "Back");
  back.dataset.link = "";
  root.append(
    h(
      "article",
      { className: "legal" },
      back,
      h("h1", {}, title),
      h("p", {}, "Last updated: December 28, 2026"),
      ...sections.map(([heading, ...body]) => h("section", {}, h("h2", {}, heading), h("p", {}, ...body))),
    ),
  );
  return { root };
}

export const termsPage = () =>
  legalPage("page-terms", "Terms of Use", [
    [
      "The app",
      `${APP_NAME} turns your Spotify top songs and a photo into a receipt, for your own personal and non-commercial use. By logging in you agree to these terms.`,
    ],
    [
      "Not a Spotify product",
      `${APP_NAME} uses the Spotify Web API but is not made, endorsed or sponsored by Spotify. The makers of ${APP_NAME} are solely responsible for it. Spotify and other third parties are not liable for it.`,
    ],
    [
      "What you may not do",
      "You may not modify or create derivative works of the Spotify Platform, the Spotify Service or Spotify Content. You may not decompile, reverse-engineer or disassemble them, or otherwise reduce them to source code or another human-readable form, to the full extent the law allows.",
    ],
    [
      "No warranty",
      `${APP_NAME} is provided as is. No warranties or representations are made on behalf of Spotify. All implied warranties about the Spotify Platform, the Spotify Service and Spotify Content are disclaimed, including merchantability, fitness for a particular purpose and non-infringement.`,
    ],
    [
      "Spotify's rights",
      "Spotify is a third party beneficiary of these terms and is entitled to enforce them directly.",
    ],
  ]);

export const privacyPage = () =>
  legalPage("page-privacy", "Privacy Policy", [
    [
      "What we read from Spotify",
      "After you log in, the app reads your display name and your top tracks and artists. When you search for an album or a song, your search words are sent to Spotify. The app uses all this only to make your receipt. Your use of the app and this data is subject to this policy.",
    ],
    [
      "Your photo",
      "Your photo is processed in your browser and is never uploaded. It is kept in memory only until you leave the photo page.",
    ],
    [
      "Where data is kept",
      `${APP_NAME} has no server or database of its own. Your login token and receipt data stay in this browser tab's session storage. They are deleted when you log out, press Done or close the tab. Images you download and receipts you print are yours to keep or delete. Nothing is sold or shared with third parties. Your browser contacts Spotify directly to log in and load your data.`,
    ],
    [
      "Cookies",
      "The app sets no cookies and does not let third parties set cookies on its pages. The Spotify login page has its own cookies and policy. You can manage or delete cookies in your browser settings.",
    ],
    [
      "Disconnecting your account",
      "Log out or press Done to delete your data from this browser. To remove the app's access completely, open your ",
      externalLink(SPOTIFY_APPS_URL, "Spotify account's app list"),
      ` and choose Remove Access next to ${APP_NAME}.`,
    ],
    ["Contact", "Questions about your data? ", externalLink(CONTACT_URL, "Contact us here"), "."],
  ]);
