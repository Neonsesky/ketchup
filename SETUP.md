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
10. Open Execution log. You'll see: `Your Ketchup APP_KEY ... : xxxxx-xxxxx-xxxxx-xxxxx`. Copy that key. (Lost it? Project Settings, Script Properties, APP_KEY.)

## D. Publish it
11. Top right: Deploy, then New deployment.
12. Tap the gear next to "Select type" and choose **Web app**.
13. Execute as: **Me**. Who has access: **Anyone**. Tap Deploy.
14. Copy the **Web app URL** (starts with https://script.google.com/macros/s/...).

## E. Connect Ketchup
15. Open Ketchup, then Settings, then Sync.
16. Paste the URL and the key. Tap **Sync now**. It should say synced.
17. To check, open the web app URL in a browser: you should see `{"ok":true,"app":"ketchup",...}`.

## F. Calendar reminders (optional)
18. Back in Apps Script, pick the function **installDailyTrigger** and tap Run (approve the calendar permission if asked). This refreshes your reminders every morning around 8am.
19. In Ketchup Settings, turn Reminders on and sync. A calendar called **Ketchup** appears in your Google Calendar.
20. Turn on notifications for it:
   - iPhone: Settings, Calendar, Accounts, Add Account, Google, sign in, and make sure Calendars is switched on. Then open the Calendar app, tap Calendars at the bottom, and tick **Ketchup**. Finally Settings, Notifications, Calendar, Allow Notifications.
   - Android: open Google Calendar, Menu, Settings, tap your account, then **Ketchup**, then Event notifications. Choose Alerts. Also check Settings, Apps, Calendar, Notifications are allowed.
   - Both: each "Ketchup is due" event carries its own reminder, 1 day before at 9am.

## Updating the script later
1. Open the sheet, Extensions, Apps Script, replace the code with the new Code.gs, Save.
2. Deploy, then **Manage deployments**, pencil icon (edit), Version: **New version**, Deploy.
3. The URL stays the same. Your key and data stay the same. Don't use "New deployment" for updates: that makes a new URL.

## If something's off
- "unauthorized" in the app: the key doesn't match. Copy it again from Script Properties.
- Sync says offline: check the URL ends in `/exec` and access is set to Anyone.
- After changing permissions or the manifest, run setup() again and re-deploy with a new version.
