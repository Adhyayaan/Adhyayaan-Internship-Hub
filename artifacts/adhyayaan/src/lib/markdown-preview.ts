// Pure: shared with the mobile app (artifacts/mobile/src/shared.ts).

export const collapseAfterCharacters = 420;
const previewCharacters = 260;

/** Long project text (more than 420 characters or 7 lines) starts collapsed. */
export const isLongMarkdown = (markdown: string) => markdown.length > collapseAfterCharacters || markdown.split('\n').length > 7;

/** The first ~260 characters of markdown as plain text, for a collapsed preview. */
export function toPreview(markdown: string) {
  const plainText = markdown
    .replace(/```[\s\S]*?```/g, ' Code example ')
    .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/^\s*(?:[-*+]|\d+[.)])\s+/gm, '')
    .replace(/^\s*>\s?/gm, '')
    .replace(/[`*_~]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  return plainText.length > previewCharacters
    ? `${plainText.slice(0, previewCharacters).trimEnd()}…`
    : plainText;
}
