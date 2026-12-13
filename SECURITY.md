# Ketchup security, in plain English

Ketchup's goal: only the owner can read or change her data.

## Where the data lives
- On the phone, in the browser's storage for the Ketchup app.
- In a Google Sheet in the owner's own Google account, reached through a small script (an Apps Script "web app") that she deploys herself.
- Nowhere else. No Ketchup server, no analytics, no accounts.

## Who we defend against

### Someone who picks up her phone
- **PIN** (4 to 6 digits). Asked on opening the app and when it returns from the background (immediately, 1 min or 5 min, her choice).
- **Wrong PINs slow down**: 4 free tries, then 30 s, 1 min, 2 min, and so on up to 15 min. The wait is remembered across restarts.
- **Data on the phone is encrypted** (AES-GCM) while a PIN is set. That includes her periods, notes, and the saved Sheet link and passphrase. The key is wrapped by a key made from the PIN (PBKDF2-SHA256, 210,000 rounds, random salt). The PIN itself is never stored, only a salted check value.
- **The passphrase field is masked**. When a PIN is set, "Show" asks for the PIN first.
- **App switcher**: the moment the app is backgrounded, a plain red screen covers it, so the phone's app-switcher thumbnail shows nothing.
- **Face ID / fingerprint** (only offered if the phone supports it) can reopen the app after a short break. After a restart the PIN is always required: the browser gives a web app no safe way to derive the data key from Face ID, so we don't pretend it does.
- **Forgot the PIN?** It can't be recovered. "Forgot PIN" erases Ketchup on this phone; she restores everything with the Sheet link and passphrase.
- The demo (`?demo=1`) never touches real data and is switched off when a PIN is set.

### Someone who finds the web-app URL
- The script answers nothing without the passphrase. A browser visit shows only `{"ok":true}`, no name or version.
- **Lockout**: after 10 wrong passphrases in an hour the script refuses everything, even the right one, for the rest of the hour. That makes guessing hopeless; a 32-character random passphrase is out of reach anyway.
- The script refuses to run with a missing or short (under 24 characters) passphrase.
- Errors are fixed phrases that never echo what was sent. Oversized bodies (over 1 MB) are refused. The log keeps counts only, never a passphrase or health data.

### Someone reading the public repo
- The repo is public. It contains **no passphrase and no Sheet link**. The passphrase is generated inside her Google account (Script Properties) and typed into the app. Keep `var PRESET_KEY = ''` empty in anything you commit.
- Don't paste her web-app URL or passphrase into issues, commits or chats.

## What is NOT protected
- **Her Google account.** Whoever can sign in to it can open the Sheet, the script and the passphrase. Turn on 2-step verification, and keep the Sheet unshared (check Share is "Restricted").
- **A phone that is already unlocked and in the app** while someone else is holding it, before auto-lock kicks in.
- **A phone with malware**, or someone watching her type the PIN.
- **The Sheet itself is plain text** to Google (same as any Google file). Encryption at rest applies to the phone, not the Sheet.
- **Short PINs are guessable offline** if someone copies the phone's storage off the device and has time: 4 digits is 10,000 options even with 210,000 PBKDF2 rounds. A 6-digit PIN is better. The on-screen delay only applies in the app.
- After you update the script, the old passphrase is kept if it is 24+ characters. If it was shorter, run `setup()` for a new one.

## Quick checklist for the owner
1. Google account: 2-step verification on, Sheet unshared.
2. Ketchup, Settings, Privacy & lock: turn the PIN on (6 digits if you can).
3. Passphrase: leave the generated one. Don't reuse it elsewhere.
4. Lost phone: change APP_KEY in Script Properties and run Manage deployments, New version. The old phone's saved passphrase stops working.
