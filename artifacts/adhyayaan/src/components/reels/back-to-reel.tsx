import { Link, useSearch } from 'wouter';
import { ArrowLeft } from 'lucide-react';
import { fromReelId } from '@/lib/reel-learning';

/** On a lesson or practice page opened from a reel's next-step link: a way back to that reel. */
export function BackToReel({ className = '' }: { className?: string }) {
  const reelId = fromReelId(useSearch());
  if (!reelId) return null;
  return (
    <Link href={`/reels?reel=${encodeURIComponent(reelId)}`} className={`inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-accent hover:underline ${className}`} data-testid="link-back-to-reel">
      <ArrowLeft className="h-4 w-4" aria-hidden="true" />Back to the reel
    </Link>
  );
}
