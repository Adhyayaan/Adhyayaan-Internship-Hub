// A small parser for study-book lesson HTML. The API canonicalizes that HTML to a fixed set of elements and
// attributes (api-server/src/lib/study-book-html.ts), so this does not need to handle arbitrary markup.

export type HElement = { tag: string; cls: string; attrs: Record<string, string>; children: HNode[] };
export type HNode = string | HElement;

const VOID = new Set(['br', 'hr', 'img']);
const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0' };

export const decode = (text: string) => text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, e: string) =>
  e[0] === '#' ? String.fromCodePoint(e[1]!.toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : ENTITIES[e.toLowerCase()] ?? match);

export function parseHtml(html: string): HNode[] {
  const root: HElement = { tag: 'root', cls: '', attrs: {}, children: [] };
  const stack = [root];
  for (const m of html.matchAll(/<!--[\s\S]*?-->|<(\/?)([a-z][a-z0-9]*)([^>]*)>|([^<]+)/gi)) {
    const top = stack[stack.length - 1]!;
    if (m[4] !== undefined) { top.children.push(decode(m[4])); continue; }
    if (!m[2]) continue; // a comment
    const tag = m[2].toLowerCase();
    if (m[1]) {
      const at = stack.map((n) => n.tag).lastIndexOf(tag);
      if (at > 0) stack.length = at;
      continue;
    }
    const attrs: Record<string, string> = {};
    for (const a of (m[3] ?? '').matchAll(/([a-z-]+)(?:="([^"]*)")?/gi)) attrs[a[1]!.toLowerCase()] = decode(a[2] ?? '');
    const node: HElement = { tag, cls: attrs.class ?? '', attrs, children: [] };
    top.children.push(node);
    if (!VOID.has(tag)) stack.push(node);
  }
  return root.children;
}

/** Plain text of a node, whitespace collapsed. */
export const textOf = (node: HNode): string => (typeof node === 'string' ? node.replace(/[ \t\r\n]+/g, ' ') : node.tag === 'br' ? '\n' : node.children.map(textOf).join(''));

/** The image name of a lesson image, which the API serves from /api/study-images/<name>. */
export const studyImageName = (src: string) => src.match(/^\/(?:api\/study-images|study)\/([a-z0-9-]+\.(?:svg|webp|png|jpe?g))$/)?.[1];
