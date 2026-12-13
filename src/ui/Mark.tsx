/** The Ketchup drop with its face: the brand mark used on the welcome and lock screens. */
export function Mark({ class: cls, size }: { class?: string; size?: number }) {
  return (
    <svg class={cls} width={size} height={size} viewBox="0 0 64 64" role="img" aria-label="Ketchup">
      <path d="M32 6 C36.5 15 52 27 52 40.5 A20 20 0 0 1 12 40.5 C12 27 27.5 15 32 6Z" fill="var(--primary)" />
      <path d="M19.6 41 C19.2 35 21.6 30.2 25.4 26" fill="none" stroke="var(--on-primary)" stroke-opacity=".55" stroke-width="3.2" stroke-linecap="round" />
      <ellipse cx="22.6" cy="46.6" rx="3.2" ry="2.1" fill="var(--on-primary)" opacity=".4" />
      <ellipse cx="41.4" cy="46.6" rx="3.2" ry="2.1" fill="var(--on-primary)" opacity=".4" />
      <circle cx="26.6" cy="41.6" r="2.5" fill="var(--on-primary)" />
      <circle cx="37.4" cy="41.6" r="2.5" fill="var(--on-primary)" />
      <path d="M28.4 46.6 Q32 50.4 35.6 46.6" fill="none" stroke="var(--on-primary)" stroke-width="2.4" stroke-linecap="round" />
      <path d="M32.6 11.4 C31 5.6 36 2 44.5 3.4 C45 9.6 40 13.6 32.6 11.4Z" fill="var(--success)" />
    </svg>
  );
}
