// shortcut: covers what guides write in briefs and rubrics (headings, lists, quotes, code, tables, **bold**, `code`, links as text);
// no nested lists or images. Swap for a full markdown renderer if guides start using more.

export type Inline = { text: string; bold?: boolean; code?: boolean };
export type Block =
  | { kind: 'heading'; level: number; inline: Inline[] }
  | { kind: 'para' | 'quote'; inline: Inline[] }
  | { kind: 'item'; marker: string; inline: Inline[] }
  | { kind: 'code'; text: string; lang?: string }
  | { kind: 'row'; header: boolean; cells: Inline[][] };

/** Splits **bold** and `code` runs; [text](url) keeps only its text. */
export function inline(text: string): Inline[] {
  const out: Inline[] = [];
  const plain = text.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1');
  const re = /\*\*(.+?)\*\*|__(.+?)__|`([^`]+)`/g;
  let last = 0;
  for (let m = re.exec(plain); m; m = re.exec(plain)) {
    if (m.index > last) out.push({ text: plain.slice(last, m.index) });
    out.push(m[3] !== undefined ? { text: m[3], code: true } : { text: (m[1] ?? m[2])!, bold: true });
    last = re.lastIndex;
  }
  if (last < plain.length) out.push({ text: plain.slice(last) });
  return out.map((p) => (p.code ? p : { ...p, text: p.text.replace(/(^|\s)[*_]([^*_]+)[*_](?=\s|$|[.,;:!?])/g, '$1$2') }));
}

export function markdownBlocks(markdown: string): Block[] {
  const blocks: Block[] = [];
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n');
  let para: string[] = [];
  const flush = () => { if (para.length) blocks.push({ kind: 'para', inline: inline(para.join(' ')) }); para = []; };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    let m: RegExpMatchArray | null;
    if (/^\s*```/.test(line)) {
      flush();
      const lang = line.match(/^\s*```\s*([\w-]+)/)?.[1];
      const code: string[] = [];
      while (++i < lines.length && !/^\s*```/.test(lines[i]!)) code.push(lines[i]!);
      blocks.push({ kind: 'code', text: code.join('\n'), ...(lang ? { lang } : {}) });
    } else if (!line.trim()) flush();
    else if ((m = line.match(/^\s*(#{1,6})\s+(.*)$/))) { flush(); blocks.push({ kind: 'heading', level: m[1]!.length, inline: inline(m[2]!.replace(/#+\s*$/, '')) }); }
    else if ((m = line.match(/^\s*([-*+]|\d+[.)])\s+(.*)$/))) { flush(); blocks.push({ kind: 'item', marker: /\d/.test(m[1]!) ? m[1]! : '•', inline: inline(m[2]!) }); }
    else if ((m = line.match(/^\s*>\s?(.*)$/))) { flush(); blocks.push({ kind: 'quote', inline: inline(m[1]!) }); }
    else if (/^\s*\|.*\|\s*$/.test(line)) {
      flush();
      if (/^[\s|:-]+$/.test(line)) continue; // the |---|---| rule under a header
      const header = /^[\s|:-]+$/.test(lines[i + 1] ?? '');
      blocks.push({ kind: 'row', header, cells: line.trim().replace(/^\||\|$/g, '').split('|').map((c) => inline(c.trim())) });
    } else para.push(line.trim());
  }
  flush();
  return blocks;
}
