import type { ReactNode } from 'react';
import { ArrowUpRight, Link2 } from 'lucide-react';
import { splitChatLinks } from '@/lib/chat-media';

/** `trailing` (e.g. time + receipt) ends the last text line, or sits under the link card when there is one. */
export function ChatMessageText({ body, className = 'text-[15px] leading-relaxed', trailing }: { body: string; className?: string; trailing?: ReactNode }) {
  const parts = splitChatLinks(body);
  const link = parts.find((part) => part.url)?.url;
  const onlyLink = !!link && parts.filter((part) => part.text.trim()).length === 1;
  const path = link ? (link.pathname === '/' ? '' : link.pathname) + link.search + link.hash : '';
  return <>
    {!onlyLink && <p className={`flow-root whitespace-pre-wrap break-words [overflow-wrap:anywhere] ${className}`}>
      {parts.map((part, index) => part.url
        ? <a key={index} href={part.url.href} target="_blank" rel="noopener noreferrer"
          className="break-all underline decoration-current/50 underline-offset-2 hover:decoration-current">{part.text}</a>
        : part.text)}
      {!link && trailing}
    </p>}
    {link && <a href={link.href} target="_blank" rel="noopener noreferrer"
      className={`flex w-[min(21rem,62vw)] max-w-full items-center gap-3 rounded-xl border border-current/15 bg-background/10 px-3 py-2.5 text-sm transition-colors hover:bg-muted/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${onlyLink ? '' : 'mt-2'}`}>
      <span className="grid size-8 shrink-0 place-items-center rounded-lg border border-current/15"><Link2 className="size-4" aria-hidden /></span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold">{link.hostname}</span>
        {path && <span className="block truncate text-xs opacity-75">{path}</span>}
      </span>
      <ArrowUpRight className="size-4 shrink-0" aria-hidden />
    </a>}
    {link && trailing && <div className="flow-root">{trailing}</div>}
  </>;
}
