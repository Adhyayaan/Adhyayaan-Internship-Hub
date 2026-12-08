import { useEffect, useRef, useState } from 'react';
import { Download, Image as ImageIcon, LoaderCircle, Play } from 'lucide-react';

type MediaSource = { blob: Blob; url: string };

export function InlineChatMedia({ kind, name, load, onPreview }: {
  kind: 'image' | 'video';
  name: string;
  load: (signal: AbortSignal) => Promise<Blob>;
  onPreview: (url: string, name: string) => void;
}) {
  const element = useRef<HTMLDivElement>(null);
  const [requested, setRequested] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [source, setSource] = useState<MediaSource | null>(null);
  const [failure, setFailure] = useState<'load' | 'decode' | null>(null);
  const isImage = kind === 'image';

  useEffect(() => {
    if (!isImage || requested || !element.current || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) setRequested(true);
    }, { rootMargin: '150px' });
    observer.observe(element.current);
    return () => observer.disconnect();
  }, [isImage, requested]);

  useEffect(() => {
    if (!requested) return;
    const controller = new AbortController();
    let url: string | undefined;
    setSource(null);
    setFailure(null);
    void load(controller.signal).then((blob) => {
      if (controller.signal.aborted) return;
      url = URL.createObjectURL(blob);
      setSource({ blob, url });
    }).catch(() => {
      if (!controller.signal.aborted) setFailure('load');
    });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [requested, attempt, load]);

  return <div ref={element} className="w-[min(23rem,62vw)] max-w-full overflow-hidden rounded-2xl border border-border bg-card text-card-foreground">
    <div className={`relative grid place-items-center overflow-hidden bg-muted ${isImage ? 'aspect-[4/3]' : 'aspect-video'}`}>
      {failure ? <div className="space-y-2 p-3 text-center text-xs text-muted-foreground" role="status">
        <p>{failure === 'load' ? 'Preview could not be loaded.' : 'This file cannot be previewed in your browser.'}</p>
        {failure === 'load' && <button type="button" onClick={() => setAttempt((value) => value + 1)}
          className="min-h-9 rounded-lg px-2 font-semibold text-primary underline underline-offset-2">Try again</button>}
      </div>
        : source ? isImage
          ? <button type="button" onClick={() => onPreview(URL.createObjectURL(source.blob), name)} aria-label={`Enlarge ${name}`}
            className="absolute inset-0 cursor-zoom-in focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
            <img src={source.url} alt={name} decoding="async" onError={() => setFailure('decode')} className="h-full w-full object-contain" />
          </button>
          : <video src={source.url} controls playsInline autoPlay aria-label={name} onError={() => setFailure('decode')}
            className="absolute inset-0 h-full w-full bg-black object-contain" />
          : !requested ? <button type="button" onClick={() => setRequested(true)} aria-label={isImage ? `Load ${name}` : `Play ${name}`}
            className="absolute inset-0 grid place-items-center hover:bg-muted-foreground/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
            {isImage
              ? <ImageIcon className="size-7 text-muted-foreground" aria-hidden />
              : <span className="grid size-12 place-items-center rounded-full bg-primary text-primary-foreground"><Play className="size-5 fill-current" aria-hidden /></span>}
          </button>
            : <LoaderCircle className="size-6 animate-spin text-muted-foreground motion-reduce:animate-none" role="status" aria-label={`Loading ${name}`} />}
    </div>
    {(!isImage || failure) && <div className="flex items-center justify-between gap-2 px-3 py-1.5 text-xs">
      <span className="min-w-0 truncate font-medium" title={name}>{name}</span>
      {source && <a href={source.url} download={name} aria-label={`Download ${name}`}
        className="grid min-h-8 min-w-8 shrink-0 place-items-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <Download className="size-4" aria-hidden />
      </a>}
    </div>}
  </div>;
}
