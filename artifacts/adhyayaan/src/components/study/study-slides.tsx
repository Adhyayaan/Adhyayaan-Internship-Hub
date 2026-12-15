import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, BookOpen, ChartNoAxesColumn, Check, ChevronDown, CircleHelp, Lightbulb, LoaderCircle, Network, Presentation, RotateCcw, X } from 'lucide-react';
import { useLocation } from 'wouter';
import type { CourseStudyBookLesson, StudyOutline, StudyReader } from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { useStudyText } from '@/lib/study-i18n';
import { lessonOptions } from '@/lib/study-queries';
import { buildStudySlide, orderedLessons, type StudySlide } from '@/lib/study-slides';
import './study-slides.css';

type SlideProps = {
  book: StudyReader & StudyOutline;
  accountId: string;
  baseHref: string;
  lessonId?: string;
  slideId: string | null;
  selectSlide: (id: string | null) => void;
  languageControl: ReactNode;
  translating: boolean;
};

export function StudySlides(props: SlideProps) {
  const { book, lessonId, slideId, selectSlide } = props;
  const t = useStudyText();
  const order = useMemo(() => orderedLessons(book), [book]);
  if (!order.length) return null;
  const start = lessonId ?? order[0]!.lesson.id;
  return <Dialog.Root open={slideId !== null} onOpenChange={(open) => selectSlide(open ? start : null)}>
    <Dialog.Trigger asChild>
      <Button type="button" className="min-h-11 rounded-xl font-bold max-sm:px-3" data-testid="button-open-slides">
        <Presentation aria-hidden />{t.slides}
      </Button>
    </Dialog.Trigger>
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-[100] bg-primary" />
      {slideId && <Deck {...props} order={order} slideId={slideId} />}
    </Dialog.Portal>
  </Dialog.Root>;
}

function Deck({ book, accountId, baseHref, lessonId, slideId, selectSlide, languageControl, translating, order }: SlideProps & {
  order: ReturnType<typeof orderedLessons>; slideId: string;
}) {
  const t = useStudyText();
  const client = useQueryClient();
  const [, navigate] = useLocation();
  const index = order.findIndex((entry) => entry.lesson.id === slideId);
  const entry = order[index];
  const language = book.languageCode;
  const query = useQuery(lessonOptions(book, accountId, language, slideId));
  const area = useRef<HTMLDivElement>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (query.error && 'status' in query.error && [401, 403, 409].includes(Number(query.error.status))) {
      void client.invalidateQueries({ queryKey: ['study-reader', book.courseId, accountId] });
    }
  }, [query.error, client, book.courseId, accountId]);

  useEffect(() => {
    area.current?.scrollTo({ top: 0 });
  }, [slideId, language]);

  function go(position: number) {
    if (translating || !order[position]) return;
    selectSlide(order[position].lesson.id);
  }

  const count = useMemo(() => new Intl.NumberFormat(language === 'bn' ? 'bn' : 'en'), [language]);
  const number = (n: number) => count.format(n);
  return <Dialog.Content className="study-deck" lang={language} data-testid="study-deck"
    style={{ '--slide-accent': book.presentation.theme.accent } as CSSProperties}
    aria-describedby={undefined}
    onOpenAutoFocus={(event) => { event.preventDefault(); area.current?.focus(); }}
    onKeyDown={(event) => {
      if (event.altKey || event.ctrlKey || event.metaKey || (event.target as HTMLElement).closest('select,input,textarea')) return;
      const destinations: Record<string, number> = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: order.length - 1 };
      const destination = destinations[event.key];
      if (destination === undefined) return;
      event.preventDefault();
      event.stopPropagation();
      go(destination);
    }}>
    <header className="deck-header">
      <Presentation size={24} aria-hidden />
      <Dialog.Title>{book.title}</Dialog.Title>
      {languageControl}
      <Dialog.Close className="deck-icon" aria-label={t.closeSlides} data-testid="close-slides"><X aria-hidden /></Dialog.Close>
    </header>
    <div className="deck-progress" aria-hidden><div style={{ width: `${(index + 1) / order.length * 100}%` }} /></div>
    <div className="deck-area" ref={area} tabIndex={-1} aria-busy={query.isLoading || translating}
      onTouchStart={(event) => {
        const point = event.touches[0];
        touch.current = point && event.touches.length === 1 ? { x: point.clientX, y: point.clientY } : null;
      }}
      onTouchCancel={() => { touch.current = null; }}
      onTouchEnd={(event) => {
        const from = touch.current;
        touch.current = null;
        const to = event.changedTouches[0];
        if (!from || !to) return;
        const delta = to.clientX - from.x;
        if (Math.abs(delta) > Math.max(55, 2 * Math.abs(to.clientY - from.y))) go(index + (delta < 0 ? 1 : -1));
      }}>
      <span role="status" className="sr-only">{t.slide} {number(index + 1)} / {number(order.length)} · {entry?.lesson.title}</span>
      {!entry || query.isError ? <div className="deck-message" role="alert">
        {t.slideFailed}
        <Button variant="outline" onClick={() => query.refetch()}><RotateCcw aria-hidden />{t.tryAgain}</Button>
      </div> : query.data ? <SlidePage key={`${language}-${slideId}`} lesson={query.data} chapter={entry.module.title}
        number={number} onFlip={() => area.current?.scrollTo({ top: 0 })} /> :
        <div className="deck-message" role="status"><LoaderCircle className="motion-safe:animate-spin" aria-hidden />{entry.lesson.title}</div>}
    </div>
    <footer className="deck-footer">
      <button type="button" className="deck-read" data-testid="slide-read" disabled={!entry || translating}
        onClick={() => {
          selectSlide(null);
          if (slideId !== lessonId) navigate(`${baseHref}/${slideId}`);
        }}><BookOpen size={18} aria-hidden />{t.openLesson}</button>
      <nav aria-label={t.lessonNav}>
        <button type="button" className="deck-icon" aria-label={t.previous} data-testid="slide-prev" disabled={index <= 0 || translating} onClick={() => go(index - 1)}><ArrowLeft aria-hidden /></button>
        <label className="deck-jump">
          {number(index + 1)} <span>/</span> {number(order.length)} <ChevronDown size={16} aria-hidden />
          <select aria-label={t.chooseLesson} value={slideId} data-testid="slide-jump" disabled={translating} onChange={(event) => selectSlide(event.target.value)}>
            {order.map(({ lesson: item }, i) => <option key={item.id} value={item.id}>{number(i + 1)} · {item.title}</option>)}
          </select>
        </label>
        <button type="button" className="deck-icon deck-forward" aria-label={t.next} data-testid="slide-next" disabled={index >= order.length - 1 || translating} onClick={() => go(index + 1)}><ArrowRight aria-hidden /></button>
      </nav>
    </footer>
  </Dialog.Content>;
}

function SlidePage({ lesson, chapter, number, onFlip }: { lesson: CourseStudyBookLesson; chapter: string; number: (n: number) => string; onFlip: () => void }) {
  const slide = useMemo(() => buildStudySlide(lesson, import.meta.env.BASE_URL), [lesson]);
  const t = useStudyText();
  const [checking, setChecking] = useState(false);
  const [selected, setSelected] = useState(0);
  const [answer, setAnswer] = useState<number | null>(null);
  const { quiz, points } = slide;
  const active = points[selected];
  return <article className="slide-paper" data-testid="study-slide" data-lesson={lesson.id}>
    <header className="slide-heading">
      <p>{chapter}</p>
      {quiz && <button type="button" data-testid="slide-check" aria-pressed={checking} onClick={() => { setChecking(!checking); onFlip(); }}>
        {checking ? <RotateCcw size={16} aria-hidden /> : <CircleHelp size={17} aria-hidden />}
        {checking ? t.backToSlide : t.quickCheck}
      </button>}
    </header>
    {checking && quiz ? <section className="slide-quiz">
      <h2>{quiz.prompt}</h2>
      <div>{quiz.options.map((option, i) => {
        const correct = quiz.answer === i;
        const result = answer === null ? undefined : correct ? 'correct' : answer === i ? 'wrong' : undefined;
        return <button key={i} type="button" aria-disabled={answer !== null} data-result={result} onClick={() => { if (answer === null) setAnswer(i); }}>
          <span>{result === 'correct' ? <Check aria-label={t.correct} /> : result === 'wrong' ? <X aria-label={t.notQuite(String.fromCharCode(65 + quiz.answer))} /> : String.fromCharCode(65 + i)}</span>
          {option}
        </button>;
      })}</div>
      {answer !== null && <p role="status"><strong>{answer === quiz.answer ? t.correct : t.notQuite(String.fromCharCode(65 + quiz.answer))}</strong> {quiz.explanation}</p>}
    </section> : <>
      <div className="slide-main">
        <div className="slide-intro">
          <h2 data-long={slide.title.length > 48}>{slide.title}</h2>
          <p>{slide.takeaway}</p>
        </div>
        <SlideVisual slide={slide} number={number} />
      </div>
      {active && <section className="slide-points" aria-label={t.explore}>
        <div className="slide-nodes">
          {points.map((point, i) => <button type="button" key={i} aria-pressed={i === selected} onClick={() => setSelected(i)}>
            <span>{point.value === undefined ? number(i + 1) : point.value || <ChartNoAxesColumn aria-hidden />}</span>{point.title}
          </button>)}
        </div>
        <p aria-live="polite"><Lightbulb size={21} aria-hidden />{active.detail}</p>
      </section>}
    </>}
  </article>;
}

function SlideVisual({ slide, number }: { slide: StudySlide; number: (n: number) => string }) {
  const [failed, setFailed] = useState(false);
  if (slide.image && !failed) {
    return <figure className="slide-picture"><img src={slide.image.src} alt={slide.image.alt} onError={() => setFailed(true)} /></figure>;
  }
  const { diagram, points } = slide;
  const labels = diagram.labels.length ? diagram.labels : points.map((p) => p.title);
  if (!labels.length) return <div className="slide-symbol" aria-hidden><Lightbulb /></div>;
  return <figure className="slide-diagram">
    {diagram.title && <figcaption><Network size={20} aria-hidden />{diagram.title}</figcaption>}
    <ol>{labels.map((label, i) => <li key={i}>
      {diagram.flow && <span>{number(i + 1)}</span>}{label}
    </li>)}</ol>
  </figure>;
}
