/** Client-side routing with the History API: moving between pages never reloads the app. */
export interface Page {
  /** Element that is visible while this page is open. */
  root: HTMLElement;
  /** Returns another path to redirect to, or nothing to open the page. */
  guard?(): string | undefined;
  enter?(): void;
  leave?(): void;
}

let routes: Record<string, Page> = {};
let current: Page | null = null;

function show(): void {
  let page = routes[location.pathname];
  // Follow redirects (an unknown address goes to the first page)
  for (let i = 0; i < 5; i++) {
    const target = page ? page.guard?.() : "/";
    if (!target) break;
    history.replaceState(null, "", target);
    page = routes[target];
  }
  if (!page || page === current) return;

  current?.leave?.();
  current = page;
  for (const { root } of Object.values(routes)) root.hidden = true;
  page.root.hidden = false;
  page.root.scrollTop = 0;
  page.enter?.();
}

export function navigate(path: string, { replace = false } = {}): void {
  if (replace) history.replaceState(null, "", path);
  else history.pushState(null, "", path);
  show();
}

export function startRouter(pages: Record<string, Page>): void {
  routes = pages;
  window.addEventListener("popstate", show);
  // Same-app links: <a href="/terms" data-link>
  document.addEventListener("click", (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    const link = (e.target as Element).closest<HTMLAnchorElement>("a[data-link]");
    if (!link) return;
    e.preventDefault();
    navigate(link.pathname);
  });
  show();
}
