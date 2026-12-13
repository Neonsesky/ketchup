/* Ketchup icon set: hand-drawn, 24px grid, 1.75 stroke, round caps and joins, currentColor.
   Usage: <IconPlus size={20} title="Add" />  or  <Icon name="plus" />.
   No title => decorative (aria-hidden). With title => role="img" + <title>. */
import type { ComponentChildren, JSX } from 'preact';

export interface IconProps {
  size?: number;
  title?: string;
  class?: string;
}

const STROKE = 1.75;

function make(name: string, draw: () => ComponentChildren) {
  const C = ({ size = 24, title, class: cls }: IconProps): JSX.Element => (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      stroke-width={STROKE}
      stroke-linecap="round"
      stroke-linejoin="round"
      class={cls}
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : 'true'}
      focusable="false"
    >
      {title ? <title>{title}</title> : null}
      {draw()}
    </svg>
  );
  C.displayName = name;
  return C;
}

const DROP = 'M12 3 C13.4 6.3 18.5 9.8 18.5 14.2 A6.5 6.5 0 0 1 5.5 14.2 C5.5 9.8 10.6 6.3 12 3Z';

/* ---------- UI ---------- */
export const IconDrop = make('IconDrop', () => <path d={DROP} />);
/** Rounded teardrop, drawn fatter and rounder than the ketchup drop so the two never read as one. */
export const IconWater = make('IconWater', () => (
  <>
    <path d="M12 3.6c-2.6 3.1-6.2 6.5-6.2 10.4a6.2 6.2 0 0 0 12.4 0c0-3.9-3.6-7.3-6.2-10.4z" />
    <path d="M8.9 14.3a3.1 3.1 0 0 0 2.2 2.8" />
  </>
));
export const IconToday = make('IconToday', () => (
  <>
    <circle cx="12" cy="12" r="8.5" />
    <circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none" />
    <path d="M12 3.5V5.6" />
  </>
));
export const IconCalendar = make('IconCalendar', () => (
  <>
    <rect x="3.5" y="5" width="17" height="15.5" rx="4" />
    <path d="M3.5 10h17M8 3v3.6M16 3v3.6" />
    <circle cx="8.6" cy="14.4" r=".6" fill="currentColor" />
    <circle cx="12" cy="14.4" r=".6" fill="currentColor" />
  </>
));
export const IconInsights = make('IconInsights', () => <path d="M6 20v-5.5M12 20V5M18 20v-9" />);
export const IconSettings = make('IconSettings', () => (
  <>
    <path d="M4 8h8.5M17.5 8H20M4 16h2.5M11.5 16H20" />
    <circle cx="15" cy="8" r="2.5" />
    <circle cx="9" cy="16" r="2.5" />
  </>
));
export const IconPlus = make('IconPlus', () => <path d="M12 5v14M5 12h14" />);
export const IconCheck = make('IconCheck', () => <path d="M5 12.8 9.8 17.5 19 7" />);
export const IconClose = make('IconClose', () => <path d="M6 6l12 12M18 6 6 18" />);
export const IconChevronLeft = make('IconChevronLeft', () => <path d="M14.5 5.5 8 12l6.5 6.5" />);
export const IconChevronRight = make('IconChevronRight', () => <path d="M9.5 5.5 16 12l-6.5 6.5" />);
export const IconEdit = make('IconEdit', () => (
  <>
    <path d="M4.5 19.5l.8-4L16.4 4.4a2 2 0 0 1 2.8 0l.4.4a2 2 0 0 1 0 2.8L8.5 18.7z" />
    <path d="M14.6 6.2l3.2 3.2" />
  </>
));
export const IconTrash = make('IconTrash', () => (
  <>
    <path d="M4 7h16M9.5 7V5a1.5 1.5 0 0 1 1.5-1.5h2A1.5 1.5 0 0 1 14.5 5v2" />
    <path d="M6 7l.9 11.6a2 2 0 0 0 2 1.9h6.2a2 2 0 0 0 2-1.9L18 7" />
    <path d="M10 11v5M14 11v5" />
  </>
));
export const IconUndo = make('IconUndo', () => (
  <>
    <path d="M8.5 4.5 4.5 8.5l4 4" />
    <path d="M4.8 8.5h8.2a6 6 0 0 1 0 12H9" />
  </>
));
export const IconSync = make('IconSync', () => (
  <>
    <path d="M19.5 11A7.5 7.5 0 0 0 6 7.6L4.5 9.5" />
    <path d="M4.5 4.5v5h5" />
    <path d="M4.5 13a7.5 7.5 0 0 0 13.5 3.4l1.5-1.9" />
    <path d="M19.5 19.5v-5h-5" />
  </>
));
export const IconCloudOff = make('IconCloudOff', () => (
  <>
    <path d="M8.2 6.6A5.5 5.5 0 0 1 17.6 9.3 4 4 0 0 1 19.8 15.2M6.6 19H16.5M6.7 9.6A4.7 4.7 0 0 0 7 19" />
    <path d="M3.5 3.5l17 17" />
  </>
));
export const IconBell = make('IconBell', () => (
  <>
    <path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15z" />
    <path d="M10 20.5a2.2 2.2 0 0 0 4 0" />
  </>
));
export const IconDownload = make('IconDownload', () => (
  <>
    <path d="M12 4v11M7.5 10.8l4.5 4.5 4.5-4.5" />
    <path d="M4.5 16.5v1.2a2.3 2.3 0 0 0 2.3 2.3h10.4a2.3 2.3 0 0 0 2.3-2.3v-1.2" />
  </>
));
export const IconUpload = make('IconUpload', () => (
  <>
    <path d="M12 15.5V4.5M7.5 9 12 4.5 16.5 9" />
    <path d="M4.5 16.5v1.2a2.3 2.3 0 0 0 2.3 2.3h10.4a2.3 2.3 0 0 0 2.3-2.3v-1.2" />
  </>
));
export const IconLock = make('IconLock', () => (
  <>
    <rect x="5" y="10.5" width="14" height="9.5" rx="3" />
    <path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" />
    <circle cx="12" cy="15.2" r="1" fill="currentColor" stroke="none" />
  </>
));
export const IconInfo = make('IconInfo', () => (
  <>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 11v5.2" />
    <circle cx="12" cy="7.9" r=".7" fill="currentColor" />
  </>
));

/* ---------- symptoms ---------- */
export const IconCramps = make('IconCramps', () => (
  <>
    <path d="M3.5 8.5q2-3 4.2 0t4.2 0 4.2 0 4.4 0" />
    <path d="M3.5 15.5q2-3 4.2 0t4.2 0 4.2 0 4.4 0" />
  </>
));
export const IconHeadache = make('IconHeadache', () => (
  <>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M13.2 6.8 9.8 12.2h4.4l-3.4 5" />
  </>
));
export const IconBloating = make('IconBloating', () => (
  <>
    <path d="M12 2.8c3.5 0 6 2.6 6 6.2 0 3.6-2.5 6.4-6 6.4s-6-2.8-6-6.4c0-3.6 2.5-6.2 6-6.2z" />
    <path d="M10.8 15.4 10 17.4h4l-.8-2" />
    <path d="M12 17.4c-1.6 1.2 1.6 2.2 0 3.6" />
  </>
));
export const IconTender = make('IconTender', () => (
  <>
    <path d="M11.2 19.3C5 15.2 3.7 11.2 5.6 8.6c1.7-2.2 4.6-1.8 5.6.5 1-2.3 3.9-2.7 5.6-.5 1.9 2.6.6 6.6-5.6 10.7z" />
    <path d="M19 3.5v2.4M21 5.2h-2.4M18.4 9.6l1.5-1" />
  </>
));
export const IconAcne = make('IconAcne', () => (
  <>
    <circle cx="12" cy="12" r="8.5" />
    <circle cx="9" cy="9.5" r=".9" fill="currentColor" />
    <circle cx="14.8" cy="11" r="1.5" />
    <circle cx="10.4" cy="15" r=".9" fill="currentColor" />
  </>
));
export const IconTired = make('IconTired', () => (
  <>
    <path d="M18.8 14.6A7.8 7.8 0 1 1 9.4 5.2a6.4 6.4 0 0 0 9.4 9.4z" />
    <path d="M15 3.5h3.5L15 7.5h3.5" />
  </>
));
export const IconCravings = make('IconCravings', () => (
  <>
    <path d="M7.6 12.2 12 20.8l4.4-8.6" />
    <path d="M7 12.2a5 5 0 1 1 10 0z" />
    <path d="M10 10.6h.01M13.8 9.4h.01" />
  </>
));
export const IconBackache = make('IconBackache', () => (
  <>
    <rect x="8.5" y="3" width="7" height="3.6" rx="1.8" />
    <rect x="8" y="8.2" width="8" height="3.6" rx="1.8" />
    <rect x="8" y="13.4" width="8" height="3.6" rx="1.8" />
    <rect x="8.5" y="18.6" width="7" height="2.6" rx="1.3" />
  </>
));

/* ---------- flow: drop filled to a level ---------- */
function flowDrop(name: string, level: number) {
  const top = 20.7 - level * 17.7; // 0..1 → y of fill line (drop spans y 3..20.7)
  const id = `kt-flow-${name}`;
  return make(name, () => (
    <>
      <clipPath id={id}>
        <rect x="0" y={top} width="24" height={24 - top} />
      </clipPath>
      <path d={DROP} fill="currentColor" stroke="none" clip-path={`url(#${id})`} />
      <path d={DROP} />
    </>
  ));
}
export const IconFlowSpotting = flowDrop('IconFlowSpotting', 0.16);
export const IconFlowLight = flowDrop('IconFlowLight', 0.38);
export const IconFlowMedium = flowDrop('IconFlowMedium', 0.66);
export const IconFlowHeavy = flowDrop('IconFlowHeavy', 1);

/* ---------- moods ---------- */
const EYES = (
  <>
    <circle cx="9" cy="10" r="1" fill="currentColor" />
    <circle cx="15" cy="10" r="1" fill="currentColor" />
  </>
);
export const IconMoodGreat = make('IconMoodGreat', () => (
  <>
    <circle cx="12" cy="12" r="8.5" />
    {EYES}
    <path d="M7.8 13.4h8.4c0 2.6-1.9 4.3-4.2 4.3s-4.2-1.7-4.2-4.3z" />
  </>
));
export const IconMoodGood = make('IconMoodGood', () => (
  <>
    <circle cx="12" cy="12" r="8.5" />
    {EYES}
    <path d="M8.5 14q3.5 3.4 7 0" />
  </>
));
export const IconMoodMeh = make('IconMoodMeh', () => (
  <>
    <circle cx="12" cy="12" r="8.5" />
    {EYES}
    <path d="M9 15.2h6" />
  </>
));
export const IconMoodLow = make('IconMoodLow', () => (
  <>
    <circle cx="12" cy="12" r="8.5" />
    {EYES}
    <path d="M8.5 16.4q3.5-3.2 7 0" />
  </>
));
export const IconMoodAwful = make('IconMoodAwful', () => (
  <>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M7.2 7.6l3 1.3M16.8 7.6l-3 1.3" />
    <circle cx="9" cy="11.2" r="1" fill="currentColor" />
    <circle cx="15" cy="11.2" r="1" fill="currentColor" />
    <path d="M8.6 17q3.4-3.4 6.8 0" />
  </>
));

/* ---------- lookup ---------- */
export const icons = {
  drop: IconDrop, water: IconWater, today: IconToday, calendar: IconCalendar, insights: IconInsights, settings: IconSettings,
  plus: IconPlus, check: IconCheck, close: IconClose, 'chevron-left': IconChevronLeft, 'chevron-right': IconChevronRight,
  edit: IconEdit, trash: IconTrash, undo: IconUndo, sync: IconSync, 'cloud-off': IconCloudOff, bell: IconBell,
  download: IconDownload, upload: IconUpload, info: IconInfo, lock: IconLock,
  cramps: IconCramps, headache: IconHeadache, bloating: IconBloating, tender: IconTender,
  acne: IconAcne, tired: IconTired, cravings: IconCravings, backache: IconBackache,
  spotting: IconFlowSpotting, light: IconFlowLight, medium: IconFlowMedium, heavy: IconFlowHeavy,
  great: IconMoodGreat, good: IconMoodGood, meh: IconMoodMeh, low: IconMoodLow, awful: IconMoodAwful,
} as const;

export type IconName = keyof typeof icons;

/** Name-based lookup. Symptom, flow and mood keys match the domain types in core/types.ts. */
export function Icon({ name, ...rest }: IconProps & { name: IconName }): JSX.Element {
  const C = icons[name];
  return <C {...rest} />;
}
