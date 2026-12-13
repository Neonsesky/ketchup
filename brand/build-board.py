#!/usr/bin/env python3
mark=open('brand/logo-mark.svg').read().replace('<svg ','<svg class="mk" ',1)
BOTTLE='<svg class="mk" viewBox="0 0 64 64" aria-hidden="true"><path class="b-body" d="M22 24h20l3 8v22a6 6 0 0 1-6 6H25a6 6 0 0 1-6-6V32z"/><path class="b-cap" d="M28 6h8l2 18H26z"/><path class="b-line" d="M24 38h16M24 46h16" /><circle class="b-dot" cx="32" cy="12" r="1.8"/></svg>'
TOM='<svg class="mk" viewBox="0 0 64 64" aria-hidden="true"><ellipse class="t-body" cx="32" cy="37" rx="23" ry="21"/><path class="t-leaf" d="M32 18l-7-9 7 3 7-3-7 9zM18 20l9 2-3 6zM46 20l-9 2 3 6z"/><circle class="t-eye" cx="24" cy="38" r="2.6"/><circle class="t-eye" cx="40" cy="38" r="2.6"/><path class="t-smile" d="M26 45q6 6 12 0"/></svg>'
CSS='''/* Hallmark · custom direction board · genre: playful · posture: committed · Bagel Fat One / Young Serif / Fredoka + Figtree */
/* Hallmark · pre-emit critique: P4 H4 E4 S4 R4 V4 · weakest: S, the board shows three marks at one size so the chosen one's favicon behaviour is proved on the brand sheet instead */
:root{
  --paper:#FBF3E6;--ink:#2B1612;--ink-2:#5C4138;--line:#E4D2B8;--focus:#2B1612;
  --a-bg:#FBF3E6;--a-ink:#2B1612;--a-hero:#C92A18;--a-on:#FFFFFF;--a-acc:#E8AE2B;--a-soft:#F8D3C8;
  --b-bg:#F6E7B4;--b-ink:#2A2112;--b-hero:#E8AE2B;--b-acc:#B3321F;--b-on:#2A2112;--b-soft:#FBF3D4;
  --c-bg:#FFE3DB;--c-ink:#3A1A16;--c-hero:#F2604A;--c-acc:#3F7A3C;--c-on:#2B0E08;--c-soft:#FFF4EF;
  --font-display:"Bagel Fat One",system-ui,sans-serif;--font-ui:"Figtree",system-ui,sans-serif;
  --font-b:"Young Serif",Georgia,serif;--font-c:"Fredoka",system-ui,sans-serif;
  --sp-2:.5rem;--sp-3:.75rem;--sp-4:1rem;--sp-5:1.25rem;--sp-6:1.5rem;--sp-8:2rem;--sp-10:2.5rem;
}
@font-face{font-family:"Bagel Fat One";src:url(../public/fonts/bagel-fat-one-latin-400-normal.woff2) format("woff2");font-display:swap}
@font-face{font-family:"Figtree";font-weight:500;src:url(../public/fonts/figtree-latin-500-normal.woff2) format("woff2");font-display:swap}
@font-face{font-family:"Figtree";font-weight:700;src:url(../public/fonts/figtree-latin-700-normal.woff2) format("woff2");font-display:swap}
@font-face{font-family:"Young Serif";src:url(src/alt-fonts/young-serif-latin-400-normal.woff2) format("woff2");font-display:swap}
@font-face{font-family:"Fredoka";font-weight:600;src:url(src/alt-fonts/fredoka-latin-600-normal.woff2) format("woff2");font-display:swap}
html,body{overflow-x:clip}
*{box-sizing:border-box}
body{margin:0;background:var(--paper);color:var(--ink);font-family:var(--font-ui);font-weight:500;font-size:1rem;line-height:1.5}
.wrap{max-width:1120px;margin:0 auto;padding:var(--sp-8) var(--sp-5) var(--sp-10)}
h1,h2,h3{font-family:var(--font-display);font-weight:400;margin:0;line-height:1.1;text-wrap:balance;overflow-wrap:break-word;min-width:0}
h1{font-size:2.5rem}h2{font-size:1.75rem;margin:var(--sp-10) 0 var(--sp-5)}
p{margin:0}.sub{color:var(--ink-2);max-width:52ch;margin-top:var(--sp-3)}
.dirs{display:grid;grid-template-columns:minmax(0,1fr);gap:var(--sp-5);margin-top:var(--sp-6)}
@media(min-width:860px){.dirs{grid-template-columns:repeat(3,minmax(0,1fr))}}
.dir{border-radius:24px;padding:var(--sp-6);display:grid;gap:var(--sp-4);align-content:start}
.dir .mk{width:72px;height:72px}
.dir .nm{font-size:1.5rem;line-height:1.1}
.dir .num{font-size:4rem;line-height:1}
.dir .tag{font-size:.9375rem;font-weight:700}
.dir .go{display:inline-flex;align-items:center;justify-content:center;min-height:48px;padding:0 var(--sp-5);border-radius:999px;font-weight:700;width:fit-content}
.chips{display:flex;gap:6px}.chips i{width:30px;height:30px;border-radius:50%;border:2px solid var(--ink)}
.dir-a{background:var(--a-bg);color:var(--a-ink);border:3px solid var(--a-hero)}
.dir-a .nm,.dir-a .num{font-family:var(--font-display)}.dir-a .go{background:var(--a-hero);color:var(--a-on)}
.dir-a .chips i:nth-child(1){background:var(--a-hero)}.dir-a .chips i:nth-child(2){background:var(--a-acc)}.dir-a .chips i:nth-child(3){background:var(--a-soft)}.dir-a .chips i:nth-child(4){background:var(--a-ink)}
.dir-b{background:var(--b-bg);color:var(--b-ink);border:3px solid var(--b-ink)}
.dir-b .nm,.dir-b .num{font-family:var(--font-b)}.dir-b .go{background:var(--b-ink);color:var(--b-bg)}
.dir-b .chips i:nth-child(1){background:var(--b-hero)}.dir-b .chips i:nth-child(2){background:var(--b-acc)}.dir-b .chips i:nth-child(3){background:var(--b-soft)}.dir-b .chips i:nth-child(4){background:var(--b-ink)}
.b-body{fill:var(--b-acc)}.b-cap{fill:var(--b-ink)}.b-dot{fill:var(--b-bg)}.b-line{stroke:var(--b-bg);stroke-width:3;stroke-linecap:round}
.dir-c{background:var(--c-bg);color:var(--c-ink);border:3px solid var(--c-hero)}
.dir-c .nm,.dir-c .num{font-family:var(--font-c);font-weight:600}.dir-c .go{background:var(--c-hero);color:var(--c-on)}
.dir-c .chips i:nth-child(1){background:var(--c-hero)}.dir-c .chips i:nth-child(2){background:var(--c-acc)}.dir-c .chips i:nth-child(3){background:var(--c-soft)}.dir-c .chips i:nth-child(4){background:var(--c-ink)}
.t-body{fill:var(--c-hero)}.t-leaf{fill:var(--c-acc)}.t-eye{fill:var(--c-ink)}.t-smile{fill:none;stroke:var(--c-ink);stroke-width:2.6;stroke-linecap:round}
.verdict{display:grid;gap:var(--sp-5);grid-template-columns:minmax(0,1fr)}
@media(min-width:860px){.verdict{grid-template-columns:minmax(0,1fr) minmax(0,1fr);align-items:start}}
.why{display:grid;gap:var(--sp-3);padding:0;margin:0;list-style:none}
.why li{padding-left:var(--sp-5);position:relative}
.why li::before{content:"";position:absolute;left:0;top:.6em;width:8px;height:8px;border-radius:50%;background:var(--a-hero)}
.why b{font-weight:700}
.fin{border-radius:24px;background:var(--a-bg);border:3px solid var(--a-hero);padding:var(--sp-6);display:grid;gap:var(--sp-4);justify-items:start}
.fin img{width:100%;height:auto;max-width:360px}
@media (prefers-reduced-motion:reduce){*{transition-duration:.001ms!important}}
'''
HTML=f'''<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Ketchup brand directions</title><meta name="description" content="Three brand directions for Ketchup, a cute period tracker, and the one chosen.">
<style>
{CSS}</style></head><body><main class="wrap">
<h1>Three ways to say ketchup</h1>
<p class="sub">One mark, one face for numbers, one colour story each. The first was chosen.</p>
<div class="dirs">
<article class="dir dir-a" aria-label="Direction A">{mark}<h2 class="nm">A. Diner counter</h2><div class="num">Day 14</div><p class="tag">Tomato on cream, ink brown, mustard highlight. Bagel Fat One.</p><div class="chips" aria-hidden="true"><i></i><i></i><i></i><i></i></div><span class="go">Ketchup’s here</span></article>
<article class="dir dir-b" aria-label="Direction B">{BOTTLE}<h2 class="nm">B. Squeeze bottle</h2><div class="num">Day 14</div><p class="tag">Mustard ground, red bottle, serif numerals. Young Serif.</p><div class="chips" aria-hidden="true"><i></i><i></i><i></i><i></i></div><span class="go">Ketchup’s here</span></article>
<article class="dir dir-c" aria-label="Direction C">{TOM}<h2 class="nm">C. Tomato pop</h2><div class="num">Day 14</div><p class="tag">Soft pink ground, round tomato, rounded type. Fredoka.</p><div class="chips" aria-hidden="true"><i></i><i></i><i></i><i></i></div><span class="go">Ketchup’s here</span></article>
</div>
<h2>Chosen: A, Diner counter</h2>
<div class="verdict"><ul class="why">
<li><b>The drop is the name.</b> A ketchup drop with a leaf says tomato and period in one shape, and the silhouette survives at 16 px.</li>
<li><b>Warm paper, not clinical white.</b> Cream and ink brown feel like a printed label, so the joke lands softly and the app still looks grown-up.</li>
<li><b>One loud colour.</b> Tomato does all the work: the button, the period days, the mark. Mustard only marks today.</li>
<li><b>Bagel Fat One for the number.</b> Chunky and a little goofy, it makes “Day 14” the hero of the screen. Figtree keeps the UI calm.</li>
<li><b>Why not B or C.</b> B’s mustard ground fights the period colour. C’s pink reads as the default women’s-health look.</li></ul>
<div class="fin"><img src="logo-wordmark.svg" alt="Ketchup wordmark"><p class="sub" style="margin:0">Full notes in BRAND.md. Tokens in src/styles/tokens.css.</p></div></div>
</main></body></html>'''
open('brand/board.html','w').write(HTML)
