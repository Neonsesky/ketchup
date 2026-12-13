import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { IconClose } from 'src/ui/icons';
import { COPY } from 'src/brand';
import './sheet.css';

export interface SheetProps {
  open: boolean;
  onClose: () => void;
  /** Visible heading; also the dialog's accessible name. */
  title: string;
  children: ComponentChildren;
}

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
let lockCount = 0;

/** Bottom sheet on phones, centred dialog on ≥700px. Drag the handle/header down to close, Esc closes, focus is trapped. */
export function Sheet({ open, onClose, title, children }: SheetProps) {
  const [mounted, setMounted] = useState(open);
  const [shown, setShown] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const restore = useRef<HTMLElement | null>(null);
  const drag = useRef<{ y0: number; t0: number; dy: number } | null>(null);
  const id = useRef(`sheet-${Math.random().toString(36).slice(2, 8)}`).current;

  useEffect(() => {
    if (open) {
      restore.current = document.activeElement as HTMLElement | null;
      setMounted(true);
      const r = requestAnimationFrame(() => requestAnimationFrame(() => setShown(true)));
      return () => cancelAnimationFrame(r);
    }
    setShown(false);
    const t = setTimeout(() => setMounted(false), 400);
    return () => clearTimeout(t);
  }, [open]);

  // scroll lock + focus management
  useEffect(() => {
    if (!mounted) return;
    if (lockCount++ === 0) document.documentElement.style.overflow = 'hidden';
    const f = setTimeout(() => panel.current?.focus({ preventScroll: true }), 30);
    return () => {
      clearTimeout(f);
      if (--lockCount === 0) document.documentElement.style.overflow = '';
      restore.current?.focus?.({ preventScroll: true });
    };
  }, [mounted]);

  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') { e.stopPropagation(); onClose(); return; }
    if (e.key !== 'Tab' || !panel.current) return;
    const els = [...panel.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null);
    if (!els.length) { e.preventDefault(); return; }
    const first = els[0], last = els[els.length - 1], a = document.activeElement;
    if (e.shiftKey && (a === first || a === panel.current)) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && a === last) { e.preventDefault(); first.focus(); }
  };

  const setY = (y: number, animate: boolean) => {
    const el = panel.current; if (!el) return;
    el.style.transition = animate ? '' : 'none';
    el.style.transform = y ? `translateY(${y}px)` : '';
  };
  const down = (e: PointerEvent) => {
    if (e.button > 0) return;
    drag.current = { y0: e.clientY, t0: performance.now(), dy: 0 };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const move = (e: PointerEvent) => {
    const d = drag.current; if (!d) return;
    d.dy = Math.max(0, e.clientY - d.y0);
    setY(d.dy, false);
  };
  const up = () => {
    const d = drag.current; if (!d) return;
    drag.current = null;
    const v = d.dy / Math.max(1, performance.now() - d.t0);
    if (d.dy > 110 || (v > 0.6 && d.dy > 30)) { setY(0, true); onClose(); }
    else setY(0, true);
  };

  if (!mounted) return null;
  return (
    <div class={`sheet-root${shown ? ' sheet-root--in' : ''}`} onKeyDown={onKey}>
      <div class="sheet-scrim" onClick={onClose} aria-hidden="true" />
      <div class="sheet" role="dialog" aria-modal="true" aria-labelledby={id} tabIndex={-1} ref={panel}>
        <div class="sheet__head" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
          <span class="sheet__grip" aria-hidden="true" />
          <h2 class="sheet__title" id={id}>{title}</h2>
          <button class="sheet__close" onClick={onClose} onPointerDown={(e) => e.stopPropagation()} aria-label={COPY.a11y.closeSheet}>
            <IconClose size={20} />
          </button>
        </div>
        <div class="sheet__body">{children}</div>
      </div>
    </div>
  );
}
