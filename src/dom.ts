type Child = Node | string | null | undefined | false;

/** Creates an element. Strings become text nodes, so API data is never parsed as HTML. */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const el = Object.assign(document.createElement(tag), props);
  for (const child of children) if (child) el.append(child);
  return el;
}

/** Link that leaves the app. */
export function externalLink(href: string, text: string, className = "") {
  return h("a", { href, className, target: "_blank", rel: "noopener noreferrer" }, text);
}

export function byId(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing element #${id}`);
  return el;
}
