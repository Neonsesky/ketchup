You are a Sonnet build worker on the Ketchup app at ~/Documents/GitHub/ketchup (cd there first).
Read SPEC.md fully first (it is binding, especially section 0: the user is watching a movie — NEVER open any visible window, app, or browser; headless only; never run `open`). Skim PLAN.md for background (the name there is outdated: the app is now called Ketchup).
Load the skills named below with skill_view before designing/building and follow them.
When done: commit your owned files, append your section to STATUS.md, and reply with a ≤200-word report (what's built, real test output, gaps).

ROLE: W3a Integration + polish worker. Port 5184. Work directly on main (no worktree; nobody else is running). Skills: make-interfaces-feel-better, review-animations, impeccable, mobile-native, emil-design-eng.
All screens are merged on main (tsc clean, 121 tests pass, build OK, JS 43.8 KB gz). Read STATUS.md (all sections + Requests) first. Your job is to turn 3 parallel builds into one coherent app and close every open request:
1. Unify primitives: Calendar has its own Sheet.tsx/Toast.tsx — delete them and use src/app's Sheet + Toast. One shared day-editor component (flow/symptoms/mood/note chips) in src/ui/DayEditor.tsx used by both Today and Calendar day sheet.
2. Move all local strings (Today/strings.ts, Calendar/strings.ts, TODO(brand.ts) consts in Insights/Settings/Onboarding) into src/brand.ts COPY; screens import from there. The user's nickname "Shady" lives once in BRAND.
3. Core: add `removePeriodDay` to src/core/merge.ts (with tests) and use it from Calendar. Add a dedupe step in the sync merge: after pull, two non-deleted periods whose starts are within 2 days of each other and overlap/adjoin are merged into one (keep the earliest id; soft-delete the other with a fresh updated_at so it propagates). Tests for the two-devices-offline case.
4. Undo should revert the specific action its toast is for (token-based), not "whatever was last".
5. Fertile window must be OFF by default (settings default showFertile:false) and the Calendar legend/dots must hide it entirely when off. When on, make fertile dots clearly distinct from the "has log" dot (different colour token + shape).
6. Calendar cells ≥44px tap targets at 320 wide (grid can go edge-to-edge with smaller gutters).
7. Visual consistency pass across all 5 screens at 320/390/1280 light+dark: same section heading style, spacing rhythm, card radii, button sizes, motion timings (tokens). Insights bar chart: the non-current bars are too pale — give them enough contrast (≥3:1 against bg for graphical objects). Check the desktop layout (side rail + max-width) feels intentional, not a stretched phone.
8. Make sure tab switching, sheets and the hero button press feel great (press scale ~0.97, spring sheets, no layout shift), reduced-motion respected, and the SW update prompt exists ("New version ready · Refresh").
9. Add `public/404.html` redirect isn't needed (hash routing?) — confirm routing works under /ketchup/ on a static host via `npx vite preview --host 127.0.0.1 --base /ketchup/`.
10. Remove the now-stale worktrees' assumptions: run `git worktree remove` for ../ketchup-w2a, ../ketchup-w2b, ../ketchup-w2c only AFTER copying any useful shot scripts into shots/ (shots/ PNGs stay untracked; add `shots/**/*.png` to .gitignore).
Finish with fresh screenshots of every screen into shots/final/ (320, 390, 1280; light+dark; demo + empty) and look at every one with vision; fix anything off. Then tsc, vitest, build must pass. Report JS gz size.
