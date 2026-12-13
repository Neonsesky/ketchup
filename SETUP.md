# Setting up the Ketchup backend (about 10 minutes, all on a phone or laptop)

Your data lives in a Google Sheet in YOUR Google account. Nobody else can see it.
You only do this once.

## A. Make the sheet
1. Go to sheets.google.com and start a blank spreadsheet.
2. Name it **Ketchup data** (tap the title at the top).
3. Open Extensions, then Apps Script. (On a phone, use "Desktop site" in your browser menu.)

## B. Paste the code
4. In the editor, delete everything in the file called Code.gs.
5. Paste the full contents of `apps-script/Code.gs` and tap Save.
6. Show the manifest: Project Settings (gear icon), then tick **Show "appsscript.json" manifest file in editor**.
7. Go back to the Editor, open `appsscript.json`, delete everything, paste the contents of `apps-script/appsscript.json`, Save.

## C. Run setup
8. At the top, pick the function **setup** from the dropdown and tap Run.
9. Google asks for permission: Review permissions, choose your account, then Advanced, then "Go to Ketchup data (unsafe)", then Allow. (It says unsafe only because you wrote it yourself and Google hasn't reviewed it.)
10. Open Execution log. You'll see your Ketchup passphrase (32+ random characters). Copy it. That is your APP_KEY. (Lost it? Project Settings, Script Properties, APP_KEY. To choose your own, set APP_KEY there to something at least 24 characters long, a few random words works.)
    The script refuses to answer anything until APP_KEY is set and at least 24 characters.

## D. Publish it
11. Top right: Deploy, then New deployment.
12. Tap the gear next to "Select type" and choose **Web app**.
13. Execute as: **Me**. Who has access: **Anyone**. Tap Deploy.
14. Copy the **Web app URL** (starts with https://script.google.com/macros/s/...).

## E. Connect Ketchup
15. Open Ketchup, then Settings, then Sync.
16. Paste the URL and the key. Tap **Sync now**. It should say synced.
17. To check, open the web app URL in a browser: you should see just `{"ok":true}`.
18. Settings now says exactly what happened: Connected, Passphrase doesn't match, Script needs setup(), Too many wrong tries, or Can't reach Google.

## F. Calendar reminders (optional)
19. Back in Apps Script, pick the function **installDailyTrigger** and tap Run (approve the calendar permission if asked). This refreshes your reminders every morning around 8am.
20. In Ketchup Settings, turn Reminders on and sync. A calendar called **Ketchup** appears in your Google Calendar.
21. Turn on notifications for it:
   - iPhone: Settings, Calendar, Accounts, Add Account, Google, sign in, and make sure Calendars is switched on. Then open the Calendar app, tap Calendars at the bottom, and tick **Ketchup**. Finally Settings, Notifications, Calendar, Allow Notifications.
   - Android: open Google Calendar, Menu, Settings, tap your account, then **Ketchup**, then Event notifications. Choose Alerts. Also check Settings, Apps, Calendar, Notifications are allowed.
   - Both: each reminder is a short event on the Ketchup calendar with a popup at the start, so the notification text is the message.
22. In Settings, Reminders, tap **Send me a test reminder**. A notification should arrive in about two minutes (it sends one of the "text me" notes). If it doesn't, redo step 21.

What you get (each can be switched off in Settings, Reminders; the time defaults to 9:00 and can be changed there):
   - The day before it is due, and on the day: "has it arrived?"
   - When it is late: every second day, four times at most, then it stops.
   - Check-in on period days 2 and 3 (off by default).
   - "Is it over?" the day after your usual length, if the period is still open.
   - The morning the next run of 🍆 days starts (an estimate, not birth control).
   - **Little notes from Nirsh** (on by default): on her likely-pain days, three sweet notes at 11:00, 15:00 and 20:30 (the script's time zone). Likely-pain days are period days 1 and 2 (from the open period, or the predicted start if nothing is logged yet), plus up to 4 cycle days where her own log shows cramps. The 11:00 and 20:30 notes come from the `comfort` list, the 15:00 one from `textme`, so every pain day has exactly one "text me" note. Lines don't repeat within the last 6 used. Never on other days.
   - Optional: in Settings, Reminders, add **Nirsh's number**. The notes then carry a tap-to-text link (`sms:` and WhatsApp) in the event description.

Test from the script side (needs your key): action `reminder.test` (2 minutes ahead) or `reminder.testNow` (1 minute ahead), both with an optional `kind` (`comfort`, `textme`, `due`, ...). `reminder.testNow` defaults to a `textme` line.

The lines come from the `REMINDERS` list at the very top of Code.gs. Add your own there (keep them under about 70 characters), Save, and redeploy: Deploy, Manage deployments, Edit, New version. After updating the script, open Ketchup and change nothing: the next sync reschedules.

## Updating the script later (needed for the security update)
1. Open the sheet, Extensions, Apps Script, replace everything in Code.gs with the new `apps-script/Code.gs`, Save.
2. Deploy, then **Manage deployments**, pencil icon (edit), Version: **New version**, Deploy.
3. The URL stays the same. Your data stays the same. Don't use "New deployment" for updates: that makes a new URL.
4. Project Settings (gear icon), Script Properties: make sure **APP_KEY** is there and is at least 24 characters. If your old key was shorter, run **setup** once: it makes a new 32+ character one and shows it in the Execution log. Put the new one into Ketchup, Settings, Sync (the app tells you "Passphrase doesn't match" until you do).
5. Open the web app URL in a browser: you should see `{"ok":true}`.

## If something's off
- "Passphrase doesn't match": copy the key again from Script Properties.
- "Too many wrong tries — locked for an hour": after 10 wrong passphrases the script refuses everything, even the right one, until the hour passes. Wait it out.
- "Script needs setup()": APP_KEY is missing or shorter than 24 characters. Run setup().
- Lost your phone or forgot your PIN: in Ketchup tap Forgot PIN, erase, then on the first screen choose Restore from my Sheet and enter the URL and passphrase. Everything comes back.
- Sync says offline: check the URL ends in `/exec` and access is set to Anyone.
- After changing permissions or the manifest, run setup() again and re-deploy with a new version.

See SECURITY.md for what is and isn't protected.
