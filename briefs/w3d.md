You are a Sonnet build worker on the Ketchup app at ~/Documents/GitHub/ketchup (cd there first).
Read SPEC.md fully first (it is binding, especially section 0: the user is watching a movie — NEVER open any visible window, app, or browser; headless only; never run `open`). Skim PLAN.md for background (the name there is outdated: the app is now called Ketchup).
Load the skills named below with skill_view before designing/building and follow them.
When done: commit your owned files, append your section to STATUS.md, and reply with a ≤200-word report (what's built, real test output, gaps).

ROLE: W3d Final fixes. Work on main. Skills: systematic-debugging, mobile-native.
Fix these 3 open issues (read STATUS.md W3c section first), each with a unit or e2e test:
1. After "It's over" is logged with end = today, the Today hero still shows "It's over" and tapping does nothing. Correct behaviour: once a period has an end date (any date, including today) it is no longer "ongoing"; the hero returns to "Ketchup's here" and the dial/centre text says e.g. "Last day today" or "Day 1 of your cycle" appropriately — choose warm copy in COPY. Ongoing = end === null only (forgotten-open rule still applies for prediction).
2. Calendar shows a stale open period (end null, older than avgPeriod+3 days) as logged through today. It should display as logged from start to start+avgPeriod−1 (same rule as predict), and Today should show a gentle card "Did your last period end? It started Mar 3." with quick buttons "Ended around <date>" (sets end = start+avgPeriod−1) and "Pick end date".
3. Desktop ≥900px: the side rail background stops ~800px down instead of filling the viewport. Make it sticky full height (100dvh), verified with a headless screenshot at 1280x1400 and 1280x2400 (scroll down) which you view.
Then: tsc, vitest, `npx playwright test`, build all green; re-run the hallmark sloplint (0 FAIL) quickly; refresh shots/final/today-* and calendar-* screenshots.
