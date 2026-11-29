import { useEffect, useRef, useState, type ReactNode } from 'react';
import { cn } from '../lib/cn';

/**
 * Product photos: swipe with the finger (or trackpad), and they change by themselves every
 * `intervalMs` (3 s) while visible on screen. Touching pauses the auto-play for a moment.
 * A swipe never counts as a tap (the card does not open by mistake).
 */
export default function PhotoCarousel({
  photos,
  alt = '',
  intervalMs = 3000,
  className,
  imgClassName,
  empty,
  dots = true,
  eager = false,
}: {
  photos: string[];
  alt?: string;
  intervalMs?: number;
  className?: string;
  imgClassName?: string;
  /** Shown when there is no photo. */
  empty?: ReactNode;
  dots?: boolean;
  /** Load every photo at once (detail sheet) instead of lazily (lists). */
  eager?: boolean;
}) {
  const track = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(0);
  const pausedUntil = useRef(0);
  const visible = useRef(false);
  const moved = useRef(false);
  const start = useRef<{ x: number; y: number } | null>(null);
  const count = photos.length;

  // Current slide from the scroll position
  useEffect(() => {
    const el = track.current;
    if (!el || count < 2) return;
    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setIndex(Math.round(el.scrollLeft / Math.max(1, el.clientWidth))));
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      el.removeEventListener('scroll', onScroll);
      cancelAnimationFrame(frame);
    };
  }, [count]);

  // Auto-play every 3 s, only while on screen, never when the user prefers less motion
  useEffect(() => {
    const el = track.current;
    if (!el || count < 2) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const io = new IntersectionObserver(([e]) => (visible.current = e.isIntersecting), { threshold: 0.4 });
    io.observe(el);
    const t = window.setInterval(() => {
      if (!visible.current || document.hidden || Date.now() < pausedUntil.current) return;
      const next = (Math.round(el.scrollLeft / Math.max(1, el.clientWidth)) + 1) % count;
      el.scrollTo({ left: next * el.clientWidth, behavior: 'smooth' });
    }, intervalMs);
    return () => {
      io.disconnect();
      window.clearInterval(t);
    };
  }, [count, intervalMs]);

  if (!count) return <div className={cn('relative overflow-hidden', className)}>{empty}</div>;

  return (
    <div className={cn('relative overflow-hidden', className)}>
      <div
        ref={track}
        className="bd-no-scrollbar flex h-full w-full snap-x snap-mandatory overflow-x-auto overscroll-x-contain"
        onPointerDown={(e) => {
          pausedUntil.current = Date.now() + 6000;
          start.current = { x: e.clientX, y: e.clientY };
          moved.current = false;
        }}
        onPointerMove={(e) => {
          if (start.current && Math.abs(e.clientX - start.current.x) > 8) moved.current = true;
        }}
        onScroll={() => {
          if (start.current) moved.current = true;
        }}
        onPointerUp={() => (start.current = null)}
        onClickCapture={(e) => {
          // A swipe is not a tap: keep the card closed.
          if (moved.current) {
            e.preventDefault();
            e.stopPropagation();
            moved.current = false;
          }
        }}
      >
        {photos.map((src, i) => (
          <img
            key={`${src}-${i}`}
            src={src}
            alt={i === 0 ? alt : ''}
            loading={eager || i === 0 ? 'eager' : 'lazy'}
            draggable={false}
            className={cn('h-full w-full shrink-0 snap-center object-cover', imgClassName)}
          />
        ))}
      </div>
      {dots && count > 1 ? (
        <span className="pointer-events-none absolute inset-x-0 bottom-2 flex justify-center gap-1" aria-hidden>
          {photos.map((_, i) => (
            <span key={i} className={cn('h-1.5 rounded-full bg-white shadow transition-all duration-300', i === index ? 'w-4 opacity-100' : 'w-1.5 opacity-60')} />
          ))}
        </span>
      ) : null}
      {count > 1 ? (
        <span className="pointer-events-none absolute right-2 top-2 rounded-full bg-black/45 px-1.5 py-0.5 text-[10px] font-extrabold text-white" aria-label={`${count} photos`}>
          {index + 1}/{count}
        </span>
      ) : null}
    </div>
  );
}
