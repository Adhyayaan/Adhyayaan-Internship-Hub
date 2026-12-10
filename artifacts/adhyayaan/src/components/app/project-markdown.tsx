import { useId, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Button } from '@/components/ui/button';

const collapseAfterCharacters = 420;
const previewCharacters = 260;

function toPreview(markdown: string) {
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

export function ProjectMarkdown({
  content,
  label = 'Description',
  testId,
  hidePreview = false,
}: {
  content: string;
  label?: string;
  testId: string;
  /** Show only the toggle while collapsed, for when a summary is already shown above it. */
  hidePreview?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  const contentId = useId();
  const markdown = content.trim();
  if (!markdown) return null;

  const isCollapsible = hidePreview || markdown.length > collapseAfterCharacters || markdown.split('\n').length > 7;

  return (
    <div className="min-w-0" data-testid={testId}>
      {expanded || !isCollapsible ? (
        <div
          id={contentId}
          className="project-markdown prose prose-sm max-w-none break-words prose-headings:font-display prose-headings:font-semibold prose-headings:text-primary prose-h1:text-xl prose-h2:text-lg prose-h3:text-base prose-p:leading-6 prose-p:text-foreground/85 prose-a:text-accent prose-strong:text-primary prose-li:text-foreground/85 prose-ul:my-2 prose-ol:my-2 prose-blockquote:border-accent prose-blockquote:text-muted-foreground prose-pre:overflow-x-auto prose-pre:rounded-lg prose-pre:bg-primary prose-pre:text-primary-foreground prose-code:text-primary prose-table:text-xs"
        >
          <ReactMarkdown remarkPlugins={[remarkGfm]}>{markdown}</ReactMarkdown>
        </div>
      ) : hidePreview ? (
        <div id={contentId} hidden />
      ) : (
        <p id={contentId} className="line-clamp-3 text-sm leading-6 text-foreground/85">
          {toPreview(markdown)}
        </p>
      )}
      {isCollapsible && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="mt-1 min-h-10 px-2 text-accent hover:text-accent"
          aria-expanded={expanded}
          aria-controls={contentId}
          onClick={() => setExpanded((current) => !current)}
          data-testid={`${testId}-toggle`}
        >
          {expanded ? <ChevronUp className="mr-1.5 h-4 w-4" /> : <ChevronDown className="mr-1.5 h-4 w-4" />}
          {expanded ? `Collapse ${label.toLowerCase()}` : `Show full ${label.toLowerCase()}`}
        </Button>
      )}
    </div>
  );
}
