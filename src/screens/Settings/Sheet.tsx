import { useEffect, useRef } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { COPY } from 'src/brand';
import { IconClose } from 'src/ui/icons';

/** Local bottom sheet for Settings (focus trap, Esc, drag-down to close). */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ComponentChildren }) {
  const panel = useRef<HTMLDivElement>(null);
  const drag = useRef<{ y: number; id: number } | null>(null);

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    const el = panel.current!;
    const focusables = () => Array.from(el.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')).filter((n) => !n.hasAttribute('disabled'));
    (focusables()[0] ?? el).focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); onClose(); return; }
      if (e.key !== 'Tab') return;
      const f = focusables();
      if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      prev?.focus?.();
    };
  }, []);

  const down = (e: PointerEvent) => {
    drag.current = { y: e.clientY, id: e.pointerId };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    panel.current!.style.transition = 'none';
  };
  const move = (e: PointerEvent) => {
    if (!drag.current) return;
    const dy = Math.max(0, e.clientY - drag.current.y);
    panel.current!.style.transform = `translateY(${dy}px)`;
  };
  const up = (e: PointerEvent) => {
    if (!drag.current) return;
    const dy = e.clientY - drag.current.y;
    drag.current = null;
    const el = panel.current!;
    el.style.transition = '';
    if (dy > 90) onClose(); else el.style.transform = '';
  };

  return (
    <div class="set-sheet-wrap">
      <div class="set-scrim" onClick={onClose} />
      <div ref={panel} class="set-sheet" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}>
        <div class="set-sheet-grab" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
          <span class="set-sheet-handle" />
        </div>
        <div class="set-sheet-head">
          <h2>{title}</h2>
          <button type="button" class="set-icon-btn" onClick={onClose} aria-label={COPY.a11y.closeSheet}><IconClose size={22} /></button>
        </div>
        <div class="set-sheet-body">{children}</div>
      </div>
    </div>
  );
}
