import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ArrowRight, BookOpen, ChartNoAxesColumn, Check, ChevronDown, Lightbulb, LoaderCircle, Network, Presentation, RotateCcw, X } from 'lucide-react';
import { useLocation } from 'wouter';
import type { StudyOutline, StudyReader } from '@workspace/api-client-react';
import { Button } from '@/components/ui/button';
import { useStudyText } from '@/lib/study-i18n';
import { lessonOptions } from '@/lib/study-queries';
import { buildLessonDeck, orderedLessons, type StudySlide, type VisualSlide } from '@/lib/study-slides';
import './study-slides.css';

type SlideProps = {
  book: StudyReader & StudyOutline;
  accountId: string;
  baseHref: string;
  lessonId?: string;
  deckLessonId: string | null;
  selectLesson: (id: string | null) => void;
  languageControl: ReactNode;
  translating: boolean;
};

export function StudySlides(props: SlideProps) {
  const { book, lessonId, deckLessonId, selectLesson } = props;
  const t = useStudyText();
  const order = useMemo(() => orderedLessons(book), [book]);
  if (!order.length) return null;
  const start = lessonId ?? order[0]!.lesson.id;
  return <Dialog.Root open={deckLessonId !== null} onOpenChange={(open) => selectLesson(open ? start : null)}>
    <Dialog.Trigger asChild>
      <Button type="button" className="min-h-11 rounded-xl font-bold max-sm:px-3" data-testid="button-open-slides">
        <Presentation aria-hidden />{t.slides}
      </Button>
    </Dialog.Trigger>
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-[100] bg-primary" />
      {deckLessonId && <Deck key={deckLessonId} {...props} order={order} deckLessonId={deckLessonId} />}
    </Dialog.Portal>
  </Dialog.Root>;
}

function Deck({ book, accountId, baseHref, lessonId, deckLessonId, selectLesson, languageControl, translating, order }: SlideProps & {
  order: ReturnType<typeof orderedLessons>; deckLessonId: string;
}) {
  const t = useStudyText();
  const client = useQueryClient();
  const [, navigate] = useLocation();
  const entry = order.find((item) => item.lesson.id === deckLessonId);
  const language = book.languageCode;
  const query = useQuery(lessonOptions(book, accountId, language, deckLessonId));
  const area = useRef<HTMLDivElement>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (query.error && 'status' in query.error && [401, 403, 409].includes(Number(query.error.status))) {
      void client.invalidateQueries({ queryKey: ['study-reader', book.courseId, accountId] });
    }
  }, [query.error, client, book.courseId, accountId]);

  const slides = useMemo(() => query.data ? buildLessonDeck(query.data, import.meta.env.BASE_URL) : [], [query.data]);
  const [checked, setChecked] = useState<number[]>([]);
  const [topic, setTopic] = useState('overview');
  const index = Math.max(0, slides.findIndex((slide) => slide.id === topic));
  const current = slides[index];
  const count = useMemo(() => new Intl.NumberFormat(language === 'bn' ? 'bn' : 'en'), [language]);
  const number = (n: number) => count.format(n);

  useEffect(() => {
    area.current?.scrollTo({ top: 0 });
    area.current?.focus({ preventScroll: true });
  }, [topic, language]);

  function go(position: number) {
    if (translating || !slides[position]) return;
    setTopic(slides[position].id);
  }

  function titleFor(slide: StudySlide) {
    if (slide.kind === 'quiz') return t.quickCheck;
    if (slide.kind === 'example') {
      const start = slide.start ?? 0;
      return (slide.title || t.blockLabels.code) + ' · ' + number(start + 1) + '–' + number(start + slide.points.length);
    }
    if (slide.title) return slide.title;
    if (slide.kind === 'practice') return t.blockLabels.checklist;
    if (slide.kind === 'mistakes') return t.pitfalls;
    return t.blockLabels.glossary;
  }
  return <Dialog.Content className="study-deck" lang={language} data-testid="study-deck"
    style={{ '--slide-accent': book.presentation.theme.accent } as CSSProperties}
    aria-describedby={undefined}
    onOpenAutoFocus={(event) => { event.preventDefault(); area.current?.focus(); }}
    onKeyDown={(event) => {
      if (event.altKey || event.ctrlKey || event.metaKey || (event.target as HTMLElement).closest('select,input,textarea')) return;
      const destinations: Record<string, number> = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: slides.length - 1 };
      const destination = destinations[event.key];
      if (destination === undefined) return;
      event.preventDefault();
      event.stopPropagation();
      go(destination);
    }}>
    <header className="deck-header">
      <Presentation size={24} aria-hidden />
      <Dialog.Title className="sr-only">{entry?.lesson.title ?? book.title} · {t.slides}</Dialog.Title>
      <label className="deck-lesson">
        <span>{entry?.lesson.title}</span>
        <ChevronDown size={18} aria-hidden />
        <select aria-label={t.chooseLesson} value={deckLessonId} data-testid="deck-lesson" disabled={translating}
          onChange={(event) => selectLesson(event.target.value)}>
          {order.map(({ lesson: item }, i) => <option key={item.id} value={item.id}>{number(i + 1)} · {item.title}</option>)}
        </select>
      </label>
      {languageControl}
      <Dialog.Close className="deck-icon" aria-label={t.closeSlides} data-testid="close-slides"><X aria-hidden /></Dialog.Close>
    </header>
    <div className="deck-progress" aria-hidden><div style={{ width: `${current ? (index + 1) / slides.length * 100 : 0}%` }} /></div>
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
      {current && <span role="status" className="sr-only">{t.slide} {number(index + 1)} / {number(slides.length)} · {titleFor(current)}</span>}
      {!entry || query.isError ? <div className="deck-message" role="alert">
        {t.slideFailed}
        <Button variant="outline" onClick={() => query.refetch()}><RotateCcw aria-hidden />{t.tryAgain}</Button>
      </div> : current ? <article className="slide-paper" data-testid="study-slide" data-lesson={deckLessonId}
        data-topic={current.id} data-kind={current.kind} key={`${language}-${current.id}`}>
        <header className="slide-heading">
          <p>{entry.module.title}</p>
          <span>{t.slide} {number(index + 1)} / {number(slides.length)}</span>
        </header>
        <SlidePage slide={current} title={titleFor(current)} number={number} checked={checked}
          onToggle={(i) => setChecked((items) => items.includes(i) ? items.filter((item) => item !== i) : [...items, i])} />
      </article> :
        <div className="deck-message" role="status"><LoaderCircle className="motion-safe:animate-spin" aria-hidden />{entry.lesson.title}</div>}
    </div>
    <footer className="deck-footer">
      <button type="button" className="deck-read" data-testid="slide-read" disabled={!entry || translating}
        onClick={() => {
          selectLesson(null);
          if (deckLessonId !== lessonId) navigate(`${baseHref}/${deckLessonId}`);
        }}><BookOpen size={18} aria-hidden />{t.openLesson}</button>
      <nav aria-label={t.slides}>
        <button type="button" className="deck-icon" aria-label={t.previous} data-testid="slide-prev" disabled={index <= 0 || translating} onClick={() => go(index - 1)}><ArrowLeft aria-hidden /></button>
        <label className="deck-jump">
          {number(current ? index + 1 : 0)} <span>/</span> {number(slides.length)} <ChevronDown size={16} aria-hidden />
          <select aria-label={t.chooseSlide} value={index} data-testid="slide-jump" disabled={!current || translating}
            onChange={(event) => go(Number(event.target.value))}>
            {slides.map((slide, i) => <option key={slide.id} value={i}>{number(i + 1)} · {titleFor(slide)}</option>)}
          </select>
        </label>
        <button type="button" className="deck-icon deck-forward" aria-label={t.next} data-testid="slide-next" disabled={index >= slides.length - 1 || translating} onClick={() => go(index + 1)}><ArrowRight aria-hidden /></button>
      </nav>
    </footer>
  </Dialog.Content>;
}

function SlidePage({ slide, title, number, checked, onToggle }: {
  slide: StudySlide; title: string; number: (n: number) => string;
  checked: number[]; onToggle: (index: number) => void;
}) {
  const t = useStudyText();
  const [selected, setSelected] = useState(0);
  const [answer, setAnswer] = useState<number | null>(null);
  if (slide.kind === 'practice') {
    return <section className="slide-practice">
      <h2>{title}</h2>
      {slide.items.map((item, i) => <label key={i}>
        <input type="checkbox" checked={checked.includes(i)} onChange={() => onToggle(i)} /><span>{item}</span>
      </label>)}
    </section>;
  }
  if ('points' in slide && !('diagram' in slide)) {
    const mistake = slide.kind === 'mistakes';
    return <section className="slide-cards">
      <h2>{title}</h2>
      <ol start={(slide.start ?? 0) + 1}>{slide.points.map((point, i) => <li key={i}>
        <div>{mistake ? <X aria-hidden /> : number((slide.start ?? 0) + i + 1)}</div>
        <h3>{point.title}</h3>
        <p>{mistake && <Check aria-hidden size={19} />}{point.detail}</p>
      </li>)}</ol>
      {slide.takeaway && <p><Lightbulb size={22} aria-hidden />{slide.takeaway}</p>}
    </section>;
  }
  if (slide.kind === 'quiz') {
    const { quiz } = slide;
    return <section className="slide-quiz">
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
    </section>;
  }
  const { points } = slide;
  const active = points[selected];
  return <>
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
  </>;
}

function SlideVisual({ slide, number }: { slide: VisualSlide; number: (n: number) => string }) {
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
