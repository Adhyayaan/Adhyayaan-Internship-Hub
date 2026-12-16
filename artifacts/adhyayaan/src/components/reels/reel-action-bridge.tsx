import { Link } from 'wouter';
import { ArrowRight, BookOpen, PenLine } from 'lucide-react';
import { reelLinkHref, type LinkedResource } from '@/lib/reel-learning';

/** The reel's next step: a pill above the caption that opens the linked lesson or practice set. */
export function ReelActionBridge({ reelId, resource, onOpen }: { reelId: string; resource: LinkedResource; onOpen: () => void }) {
  const Icon = resource.type === 'lesson' ? BookOpen : PenLine;
  return (
    <Link
      href={reelLinkHref(resource, reelId)}
      className="rl-bridge"
      onClick={onOpen}
      aria-label={`${resource.ctaLabel}: ${resource.title}`}
      data-testid="link-reel-next-step"
    >
      <Icon className="h-4 w-4 flex-none" aria-hidden="true" />
      <span className="rl-bridge-text"><span className="rl-bridge-cta">{resource.ctaLabel}</span><span className="rl-bridge-title">{resource.title}</span></span>
      <ArrowRight className="h-4 w-4 flex-none" aria-hidden="true" />
    </Link>
  );
}
