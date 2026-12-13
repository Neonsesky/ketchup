import { COPY } from 'src/brand';

/** The lower-risk-day marker: native emoji as text, hidden from screen readers (the label carries the meaning). */
export function Aubergine({ class: cls = '' }: { class?: string }) {
  return <span class={`egg ${cls}`.trim()} aria-hidden="true">{COPY.lowRisk.emoji}</span>;
}
