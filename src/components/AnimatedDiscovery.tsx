import { useEffect, useRef, useState } from 'react';
import type { Lang } from '@/types';

const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * Decorative particle field for the home masthead. It never intercepts input,
 * pauses off-screen or in a hidden tab, and renders nothing animated for
 * visitors who prefer reduced motion.
 */
export function HeroParticles() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || prefersReducedMotion()) return;

    const context = canvas.getContext('2d');
    if (!context) return;

    type Particle = {
      x: number;
      y: number;
      vx: number;
      vy: number;
      radius: number;
    };

    let width = 0;
    let height = 0;
    let particles: Particle[] = [];
    let frame = 0;
    let visible = true;
    let lastTime = performance.now();

    const resize = () => {
      const bounds = canvas.getBoundingClientRect();
      width = Math.max(1, bounds.width);
      height = Math.max(1, bounds.height);
      const ratio = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);

      const count = Math.min(54, Math.max(18, Math.round((width * height) / 18000)));
      particles = Array.from({ length: count }, (_, index) => {
        // Deterministic pseudo-random placement keeps the effect stable
        // across resizes instead of visibly reshuffling every particle.
        const seed = (index + 1) * 9301;
        const x = ((seed * 49297) % 233280) / 233280;
        const y = ((seed * 1664525) % 233280) / 233280;
        return {
          x: x * width,
          y: y * height,
          vx: ((index % 7) - 3) * 0.018,
          vy: ((index % 5) - 2) * 0.014,
          radius: 1 + (index % 3) * 0.55,
        };
      });
    };

    const draw = (now: number) => {
      frame = window.requestAnimationFrame(draw);
      if (!visible || document.visibilityState === 'hidden') {
        lastTime = now;
        return;
      }

      const elapsed = Math.min(32, now - lastTime);
      lastTime = now;
      context.clearRect(0, 0, width, height);

      for (const particle of particles) {
        particle.x += particle.vx * elapsed;
        particle.y += particle.vy * elapsed;
        if (particle.x < -8) particle.x = width + 8;
        if (particle.x > width + 8) particle.x = -8;
        if (particle.y < -8) particle.y = height + 8;
        if (particle.y > height + 8) particle.y = -8;
      }

      context.lineWidth = 1;
      for (let i = 0; i < particles.length; i += 1) {
        for (let j = i + 1; j < particles.length; j += 1) {
          const a = particles[i];
          const b = particles[j];
          if (!a || !b) continue;
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          const distance = Math.hypot(dx, dy);
          if (distance > 118) continue;
          context.strokeStyle = `rgba(27, 77, 62, ${0.13 * (1 - distance / 118)})`;
          context.beginPath();
          context.moveTo(a.x, a.y);
          context.lineTo(b.x, b.y);
          context.stroke();
        }
      }

      for (const particle of particles) {
        context.fillStyle = 'rgba(27, 77, 62, 0.34)';
        context.beginPath();
        context.arc(particle.x, particle.y, particle.radius, 0, Math.PI * 2);
        context.fill();
      }
    };

    resize();
    frame = window.requestAnimationFrame(draw);

    const resizeObserver =
      typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(resize);
    resizeObserver?.observe(canvas);

    const intersectionObserver =
      typeof IntersectionObserver === 'undefined'
        ? null
        : new IntersectionObserver(([entry]) => {
            visible = entry?.isIntersecting ?? false;
          });
    intersectionObserver?.observe(canvas);

    return () => {
      window.cancelAnimationFrame(frame);
      resizeObserver?.disconnect();
      intersectionObserver?.disconnect();
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="hero-particles pointer-events-none absolute inset-0 h-full w-full"
    />
  );
}

/** Splits a heading into words for a staggered reveal without changing its text. */
export function AnimatedWords({ text }: { text: string }) {
  return (
    <>
      {text.split(/(\s+)/).map((part, index) =>
        part.trim() ? (
          <span
            key={`${part}-${index}`}
            className="hero-word"
            style={{ animationDelay: `${Math.min(index * 45, 540)}ms` }}
          >
            {part}
          </span>
        ) : (
          part
        ),
      )}
    </>
  );
}

export function RotatingWord({ words }: { words: string[] }) {
  const [index, setIndex] = useState(0);

  useEffect(() => {
    if (words.length < 2 || prefersReducedMotion()) return;
    const timer = window.setInterval(
      () => setIndex((current) => (current + 1) % words.length),
      2600,
    );
    return () => window.clearInterval(timer);
  }, [words]);

  useEffect(() => {
    setIndex(0);
  }, [words]);

  return (
    <span className="rotating-word" aria-hidden="true">
      <span key={words[index]} className="rotating-word__item">
        {words[index]}
      </span>
    </span>
  );
}

export function AnimatedCounter({
  value,
  lang,
  label,
}: {
  value: number;
  lang: Lang;
  label: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [displayValue, setDisplayValue] = useState(0);
  const previousValue = useRef(0);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;

    if (prefersReducedMotion() || typeof IntersectionObserver === 'undefined') {
      previousValue.current = value;
      setDisplayValue(value);
      return;
    }

    let frame = 0;
    let started = false;
    const from = previousValue.current;

    const animate = () => {
      if (started) return;
      started = true;
      const start = performance.now();
      const duration = 900;
      const tick = (now: number) => {
        const progress = Math.min(1, (now - start) / duration);
        const eased = 1 - Math.pow(1 - progress, 3);
        setDisplayValue(Math.round(from + (value - from) * eased));
        if (progress < 1) {
          frame = window.requestAnimationFrame(tick);
        } else {
          previousValue.current = value;
        }
      };
      frame = window.requestAnimationFrame(tick);
    };

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          animate();
          observer.disconnect();
        }
      },
      { threshold: 0.35 },
    );
    observer.observe(element);

    return () => {
      observer.disconnect();
      window.cancelAnimationFrame(frame);
    };
  }, [value]);

  const formatted = displayValue.toLocaleString(lang === 'ar' ? 'ar-EG' : 'en-US');
  const finalFormatted = value.toLocaleString(lang === 'ar' ? 'ar-EG' : 'en-US');

  return (
    <span ref={ref} aria-label={`${finalFormatted} ${label}`}>
      <span aria-hidden="true" className="tabular-nums">
        {formatted}
      </span>
    </span>
  );
}

export interface CategoryMarqueeItem {
  key: string;
  label: string;
  count: number;
}

/**
 * Decorative duplicate of the real category controls below it. The whole
 * strip is hidden from assistive technology so categories are announced once,
 * through the actual filter buttons.
 */
export function CategoryMarquee({
  items,
  lang,
}: {
  items: CategoryMarqueeItem[];
  lang: Lang;
}) {
  if (items.length < 2) return null;

  const sequence = [...items, ...items];
  return (
    <div className="category-marquee" aria-hidden="true">
      <div className="category-marquee__track">
        {sequence.map((item, index) => (
          <span key={`${item.key}-${index}`} className="category-marquee__item">
            <bdi>{item.label}</bdi>
            <span className="category-marquee__count tabular-nums">
              {item.count.toLocaleString(lang === 'ar' ? 'ar-EG' : 'en-US')}
            </span>
          </span>
        ))}
      </div>
    </div>
  );
}
