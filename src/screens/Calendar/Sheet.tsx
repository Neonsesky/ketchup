import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { COPY } from 'src/brand';
import { IconClose } from 'src/ui/icons';

interface Props { open: boolean; onClose: () => void; label: string; children: ComponentChildren }

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

/** Local bottom sheet (TODO(W3a): replace with src/app Sheet if it lands). Drag the grabber down to close. */
export function Sheet({ open, onClose, label, children }: Props) {
  const [mounted, setMounted] = useState(open);
  const [shown, setShown] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const prevFocus = useRef<Element | null>(null);

  useEffect(() => {
    if (open) {
      prevFocus.current = document.activeElement;
      setMounted(true);
      const r = requestAnimationFrame(() => requestAnimationFrame(() => { setShown(true); panel.current?.focus({ preventScroll: true }); }));
      return () => cancelAnimationFrame(r);
    }
    setShown(false);
    const t = setTimeout(() => {
      setMounted(false);
      (prevFocus.current as HTMLElement | null)?.focus?.({ preventScroll: true });
    }, 380);
    return () => clearTimeout(t);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); onClose(); return; }
      if (e.key !== 'Tab' || !panel.current) return;
      const els = [...panel.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((x) => x.offsetParent !== null);
      if (els.length === 0) { e.preventDefault(); return; }
      const first = els[0], last = els[els.length - 1];
      const a = document.activeElement;
      if (e.shiftKey && (a === first || a === panel.current)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && a === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  // drag-to-close: 1:1 while the finger is down, then a transition finishes it
  const drag = useRef<{ y0: number; t0: number; dy: number } | null>(null);
  const onDown = (e: PointerEvent) => {
    drag.current = { y0: e.clientY, t0: e.timeStamp, dy: 0 };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    if (panel.current) panel.current.style.transition = 'none';
  };
  const onMove = (e: PointerEvent) => {
    const d = drag.current;
    if (!d || !panel.current) return;
    d.dy = Math.max(0, e.clientY - d.y0);
    panel.current.style.transform = `translateY(${d.dy}px)`;
  };
  const onUp = (e: PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    const el = panel.current;
    if (!d || !el) return;
    el.style.transition = '';
    const v = d.dy / Math.max(1, e.timeStamp - d.t0);
    el.style.transform = '';
    if (d.dy > el.offsetHeight * 0.35 || (v > 0.6 && d.dy > 24)) onClose();
  };

  if (!mounted) return null;
  return (
    <div class={`cal-sheet-root${shown ? ' is-open' : ''}`}>
      <div class="cal-scrim" onClick={onClose} />
      <div ref={panel} class="cal-sheet" role="dialog" aria-modal="true" aria-label={label} tabIndex={-1}>
        <div class="cal-sheet__grab" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
          <span class="cal-sheet__bar" />
        </div>
        <button type="button" class="cal-sheet__close" onClick={onClose} aria-label={COPY.a11y.closeSheet}><IconClose size={20} /></button>
        <div class="cal-sheet__body">{children}</div>
      </div>
    </div>
  );
}
