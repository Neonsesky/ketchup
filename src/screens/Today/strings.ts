// TODO(W2a): these belong in src/brand.ts COPY.today (see STATUS.md Requests). Local until the core owner adds them.
export const USER_NAME = 'Shady';
export const T = {
  greeting: (h: number) => (h < 5 ? 'Still up' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'),
  hi: (greeting: string, name: string) => `${greeting}, ${name}`,
  startedToast: 'Logged. Take it easy today.',
  dayWord: 'Day',
  ofYourPeriod: 'of your period',
  periodLasts: (n: number) => `Usually lasts about ${n} days`,
  emptyTitle: 'Nothing logged yet',
  emptyLine: 'Your first one sets everything going.',
  quickTitle: "How's today?",
  addNote: 'Add a note',
  saved: 'Saved',
  logIt: 'Log it',
  pickDate: 'Pick a date',
  dateLabel: 'Date',
  syncShort: { idle: 'Synced', syncing: 'Syncing', offline: 'Offline', error: 'Retrying', unauthorized: 'Check passphrase', off: 'Sync is off' },
  endBeforeStart: 'That is before it started.',
} as const;
