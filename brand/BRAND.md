# Ketchup brand

Direction chosen: **A. Diner counter** (see `board.html` for B and C, and why they lost).

## Idea
A ketchup drop with a tiny leaf cap and a smiling face: tomato and period in one shape. Warm paper ground, one loud tomato red, deep ink brown, mustard only to mark "today". Playful and slightly goofy, but built like a grown-up product.

## Mark
- `logo-mark.svg` (full colour, face), `logo-mark-mono.svg` (one colour), `logo-wordmark.svg` / `-cream.svg` (text outlined to paths from Bagel Fat One).
- Favicon (`public/icons/favicon.svg`) drops the face and keeps drop, glint and leaf so it reads at 16 px.
- App icon: cream drop on tomato plate. `icon-maskable-512.png` keeps the drop inside the central 66% safe zone.
- Regenerate everything: `python3 brand/build-assets.py && python3 brand/build-sheet.py && python3 brand/build-board.py` (headless Chrome only).

## Colour (all pairs checked, WCAG AA; numbers are contrast ratios)
| Token | Light | Dark (warm night) |
|---|---|---|
| bg / surface / surface-2 | #FBF3E6 / #FFFAF1 / #F4E6D0 | #1D1210 / #291A16 / #35231E |
| ink / ink-2 / muted | #2B1612 15.6 / #5C4138 8.4 / #76594F 5.8 | #FCEEDF 16.1 / #DCC3B5 10.9 / #B49A8D 6.9 |
| primary + on-primary | #C92A18 + white 5.5 | #FF6A52 + #2B0E08 6.4 |
| primary-ink (text) | #B02213 6.2 | #FF8A74 8.0 |
| accent + on-accent | #E8AE2B + #4A3000 6.1 | #F2BC3E + #3A2600 8.3 |
| period-soft, fertile | #F8D3C8, #D6E6C6 (on-fertile 6.1) | #4A241D, #2C3E26 (on-fertile 7.9) |
| predicted | tomato, outline or dashed ring only | #FF8A74 |
| success / danger | #2F6B2E / #A3200F | #8FCB7C / #FF8E7A |

Rules: tomato carries every primary action and period day. Mustard marks today only. Predicted days are never filled, only outlined. No violet, no glass, no gradients.

## Type
- Display: **Bagel Fat One** (OFL), numerals and headings only, never below 19 px.
- UI: **Figtree** 400/500/700 (OFL), self-hosted in `public/fonts`, licences in `OFL.txt`.
- Scale: 12 / 14 / 16 / 19 / 24 / 32 / 48 / 80. Inputs 16 px minimum.
- Labels are sentence case, untracked. No all-caps eyebrows.

## Icons
`src/ui/icons.tsx`: 36 hand-drawn icons, 24 px grid, 1.75 stroke, round caps and joins, `currentColor`. Settings is sliders (not a gear), Today is a dial, flow icons are the drop filled to four levels. Use `<Icon name="cramps" />` or the named exports; pass `title` to make it non-decorative.

## Voice
Warm, short, sentence case, no exclamation marks in system text. The main button is "Ketchup's here" with "My period started" beneath it.
