import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Button } from '../components/Button';
import { ModalLayer } from '../components/ModalLayer';
import { keepInside } from './parts';

export type GuideStep = {
  /** The page it is on. */
  path: string;
  /** `data-tour` names to point at; the first one on screen is used. */
  targets: readonly string[];
  title: string;
  text: string;
};

type Box = { left: number; top: number; width: number; height: number };
const PAD = 6;
const WIDTH = 330;

const find = (targets: readonly string[]) =>
  targets
    .map(t => document.querySelector<HTMLElement>(`[data-tour="${t}"]`))
    .find(el => el && el.getClientRects().length > 0) ?? null;

/** Points at real parts of the pages, one at a time. Moves to the page each step is on. */
export function Guide({ steps, onEnd }: { steps: readonly GuideStep[]; onEnd: () => void }) {
  const [at, setAt] = useState(0);
  const step = steps[at]!;
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const panel = useRef<HTMLDivElement>(null);
  const [hole, setHole] = useState<Box | null>(null);
  const [spot, setSpot] = useState<{ left: number; top: number } | null>(null);

  useEffect(() => {
    if (pathname !== step.path) navigate(step.path);
    // Only when the step changes: leaving the page by Back ends the guide below.
  }, [step]); // eslint-disable-line react-hooks/exhaustive-deps

  // Back in the browser goes somewhere the guide did not send them.
  const arrived = useRef<string | null>(null);
  useEffect(() => {
    if (pathname === step.path) arrived.current = pathname;
    else if (arrived.current === step.path) onEnd();
  }, [pathname, step.path, onEnd]);

  const place = useCallback(() => {
    const el = find(step.targets);
    const box = panel.current;
    if (!box) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const w = box.offsetWidth;
    const h = box.offsetHeight;
    if (!el) {
      setHole(null);
      setSpot({ left: (vw - w) / 2, top: Math.max(8, (vh - h) / 2) });
      return;
    }
    const r = el.getBoundingClientRect();
    // A tall part keeps its top lit and leaves room for the words under it.
    const bottom = Math.min(r.bottom + PAD, Math.max(r.top + 80, vh - h - 28));
    setHole({ left: r.left - PAD, top: r.top - PAD, width: r.width + PAD * 2, height: bottom - r.top + PAD });
    const beside = r.right + w + 24 < vw && r.width < 300;
    setSpot(
      beside
        ? { left: r.right + 18, top: Math.max(8, Math.min(r.top - 6, vh - h - 8)) }
        : {
            left: Math.max(16, Math.min(r.left, vw - w - 16)),
            top: bottom + 14 + h < vh ? bottom + 14 : Math.max(8, r.top - h - 20),
          },
    );
  }, [step]);

  useLayoutEffect(() => {
    let scrolled: HTMLElement | null = null;
    const follow = () => {
      const el = find(step.targets);
      // Once per part, when it appears: its page may still be loading when the step starts.
      if (el && el !== scrolled) {
        scrolled = el;
        if (!el.closest('.d-side, .d-top')) {
          const r = el.getBoundingClientRect();
          window.scrollBy({ top: r.top - 80, behavior: 'instant' });
        }
      }
      place();
    };
    follow();
    const timer = setInterval(follow, 150);
    window.addEventListener('scroll', place, { passive: true });
    window.addEventListener('resize', place);
    return () => {
      clearInterval(timer);
      window.removeEventListener('scroll', place);
      window.removeEventListener('resize', place);
    };
  }, [step, place]);

  // The page behind must not take clicks or the Tab key.
  useEffect(() => {
    const root = document.getElementById('root');
    root?.setAttribute('inert', '');
    return () => root?.removeAttribute('inert');
  }, []);

  useEffect(() => {
    panel.current?.querySelector<HTMLElement>('[data-next]')?.focus({ preventScroll: true });
  }, [at]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onEnd();
      if (e.key === 'Tab' && panel.current) keepInside(e, panel.current);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onEnd]);

  const last = at === steps.length - 1;
  return (
    <ModalLayer>
      <div className="a-guide__block" data-dim={hole === null || undefined} />
      {hole && <div className="a-guide__hole" style={hole} />}
      <div
        ref={panel}
        className="a-guide"
        role="dialog"
        aria-modal="true"
        aria-labelledby="guide-title"
        aria-describedby="guide-text"
        style={{ maxWidth: WIDTH, visibility: spot ? undefined : 'hidden', ...spot }}
      >
        <small>
          Step {at + 1} of {steps.length}
        </small>
        <h2 id="guide-title">{step.title}</h2>
        <p id="guide-text">{step.text}</p>
        <div className="a-guide__actions">
          <Button variant="ghost" onClick={onEnd}>
            Skip
          </Button>
          <span className="d-row">
            {at > 0 && (
              <Button variant="secondary" onClick={() => setAt(at - 1)}>
                Back
              </Button>
            )}
            <Button data-next onClick={() => (last ? onEnd() : setAt(at + 1))}>
              {last ? 'Finish' : 'Next'}
            </Button>
          </span>
        </div>
      </div>
    </ModalLayer>
  );
}
