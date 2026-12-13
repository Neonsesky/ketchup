#!/usr/bin/env python3
"""Builds brand/brand-sheet.html and brand/board.html (self-contained). Run from repo root after build-assets.py."""
import json,re
icons=json.load(open('brand/src/icons.json'))
tokens=open('src/styles/tokens.css').read()
tokens=re.sub(r'^/\*.*?\*/\n','',tokens,flags=re.S)  # drop header comments handled by stamp below (3 lines)
tokens=open('src/styles/tokens.css').read()
mark=open('brand/logo-mark.svg').read().replace('<svg ','<svg class="mk" ',1)
wm=open('brand/logo-wordmark.svg').read()
appicon=open('brand/app-icon.svg').read()
mono=open('brand/logo-mark-mono.svg').read()
def ic(n,size=None):
    s=icons[n]
    return s.replace('width="24" height="24"',f'width="{size}" height="{size}"') if size else s
FONTS='''@font-face{font-family:"Bagel Fat One";font-weight:400;font-display:swap;src:url(../public/fonts/bagel-fat-one-latin-400-normal.woff2) format("woff2")}
@font-face{font-family:"Figtree";font-weight:400;font-display:swap;src:url(../public/fonts/figtree-latin-400-normal.woff2) format("woff2")}
@font-face{font-family:"Figtree";font-weight:500;font-display:swap;src:url(../public/fonts/figtree-latin-500-normal.woff2) format("woff2")}
@font-face{font-family:"Figtree";font-weight:700;font-display:swap;src:url(../public/fonts/figtree-latin-600-normal.woff2) format("woff2")}
@font-face{font-family:"Figtree";font-weight:700;font-display:swap;src:url(../public/fonts/figtree-latin-700-normal.woff2) format("woff2")}'''
# first line of css must be the stamp; tokens.css already begins with it
SHEET_CSS='''
body{margin:0;background:var(--bg);color:var(--ink);font-family:var(--font-ui);font-size:var(--fs-md);line-height:var(--lh-body);font-weight:500;-webkit-font-smoothing:antialiased}
html{overflow-x:clip}body{overflow-x:clip}
*{box-sizing:border-box}
h1,h2,h3{text-wrap:balance;font-family:var(--font-display);font-weight:400;margin:0;line-height:var(--lh-snug);overflow-wrap:break-word;min-width:0}
p{margin:0}
.wrap{max-width:1120px;margin:0 auto;padding:0 var(--sp-5)}
.mast{padding:var(--sp-10) 0 var(--sp-6);display:grid;gap:var(--sp-4)}
.mast svg.wm{height:72px;width:auto;max-width:100%}
.lede{font-size:var(--fs-lg);color:var(--ink-2);max-width:46ch}
section{padding:var(--sp-10) 0;border-top:2px solid var(--line)}
section>h2{font-size:var(--fs-2xl);margin-bottom:var(--sp-6)}
.pair{display:grid;grid-template-columns:minmax(0,1fr);gap:var(--sp-5)}
@media(min-width:760px){.pair{grid-template-columns:repeat(2,minmax(0,1fr))}}
.panel{background:var(--bg);color:var(--ink);border-radius:var(--r-lg);padding:var(--sp-5);border:2px solid var(--line)}
.panel>h3{font-size:var(--fs-lg);margin-bottom:var(--sp-4)}
.sw{display:grid;grid-template-columns:repeat(auto-fill,minmax(132px,1fr));gap:var(--sp-3)}
.chip{border-radius:var(--r-md);padding:var(--sp-3);min-height:84px;display:flex;flex-direction:column;justify-content:flex-end;font-size:var(--fs-sm);line-height:1.25;border:2px solid var(--line)}
.chip b{font-weight:700}
.chip span{font-weight:500}
.c-bg{background:var(--bg);color:var(--ink)}.c-surface{background:var(--surface);color:var(--ink)}.c-surface2{background:var(--surface-2);color:var(--ink)}
.c-ink{background:var(--ink);color:var(--bg)}.c-ink2{background:var(--ink-2);color:var(--bg)}.c-muted{background:var(--muted);color:var(--bg)}
.c-primary{background:var(--primary);color:var(--on-primary)}.c-accent{background:var(--accent);color:var(--on-accent)}
.c-psoft{background:var(--period-soft);color:var(--on-period-soft)}.c-fertile{background:var(--fertile);color:var(--on-fertile)}
.c-pred{background:var(--surface);color:var(--ink);border:2px dashed var(--predicted)}
.c-success{background:var(--success);color:var(--bg)}.c-danger{background:var(--danger);color:var(--bg)}
.type-big{font-family:var(--font-display);font-size:var(--fs-hero);line-height:var(--lh-tight)}
.scale{display:grid;gap:var(--sp-3);margin-top:var(--sp-5)}
.scale div{display:flex;align-items:baseline;gap:var(--sp-4);flex-wrap:wrap}
.scale small{font-size:var(--fs-sm);color:var(--muted);min-width:11ch}
.d{font-family:var(--font-display)}
.marks{display:flex;flex-wrap:wrap;gap:var(--sp-6);align-items:flex-end}
.marks figure{margin:0;display:grid;gap:var(--sp-2);justify-items:start}
.marks figcaption{font-size:var(--fs-sm);color:var(--muted)}
.mk{width:120px;height:120px}
.on-red{background:var(--primary);padding:var(--sp-4);border-radius:var(--r-lg)}
.icons{display:grid;grid-template-columns:repeat(auto-fill,minmax(72px,1fr));gap:var(--sp-2)}
.icons figure{margin:0;display:grid;justify-items:center;gap:var(--sp-1);padding:var(--sp-3) 0;border-radius:var(--r-md);background:var(--surface)}
.icons svg{width:28px;height:28px;color:var(--ink)}
.icons figcaption{font-size:var(--fs-xs);color:var(--muted)}
.today{background:var(--surface);border-radius:var(--r-xl);padding:var(--sp-5) var(--sp-5) 0;box-shadow:var(--shadow-2);color:var(--ink);overflow:hidden}
.today .top{display:flex;justify-content:space-between;align-items:center;font-size:var(--fs-sm);color:var(--ink-2);font-weight:700}
.dial{position:relative;width:min(100%,264px);aspect-ratio:1;margin:var(--sp-3) auto var(--sp-4)}
.dial svg{width:100%;height:100%;transform:rotate(-90deg)}
.dial .tr{fill:none;stroke:var(--line);stroke-width:14}
.dial .pd{fill:none;stroke:var(--period);stroke-width:14;stroke-linecap:round}
.dial .fx{fill:none;stroke:var(--fertile);stroke-width:14;stroke-linecap:round}
.dial .pr{fill:none;stroke:var(--predicted);stroke-width:3;stroke-dasharray:3 9;stroke-linecap:round}
.dial .td{fill:var(--accent);stroke:var(--surface);stroke-width:4}
.dial .mid{position:absolute;inset:0;display:grid;place-content:center;text-align:center}
.dial .mid .d{font-size:var(--fs-3xl);line-height:1}
.dial .mid p{font-size:var(--fs-sm);color:var(--ink-2);margin-top:var(--sp-1)}
.btn{display:flex;width:100%;flex-direction:column;align-items:center;justify-content:center;min-height:64px;border:0;border-radius:var(--r-pill);background:var(--primary);color:var(--on-primary);font-family:var(--font-ui);cursor:pointer;box-shadow:var(--shadow-1);transition:transform var(--dur-1) var(--ease-out),background-color var(--dur-2) var(--ease-out)}
.btn:hover{background:color-mix(in srgb,var(--primary) 90%,var(--ink))}
.btn:active{transform:scale(.97)}
.btn:disabled{opacity:.5;cursor:not-allowed}
.btn:focus-visible,.tab:focus-visible{outline:3px solid var(--focus);outline-offset:2px}
.btn b{font-family:var(--font-display);font-weight:400;font-size:var(--fs-xl);line-height:1.1}
.btn small{margin-top:2px;font-size:var(--fs-sm);font-weight:700;opacity:.92}
.hint{display:flex;gap:var(--sp-2);align-items:center;margin-top:var(--sp-4);font-size:var(--fs-sm);color:var(--ink-2)}
.hint svg{width:18px;height:18px;color:var(--primary-ink)}
.tabs{display:grid;grid-template-columns:repeat(4,1fr);margin:var(--sp-5) calc(var(--sp-5)*-1) 0;border-top:2px solid var(--line);background:var(--surface)}
.tab{display:grid;justify-items:center;gap:2px;padding:var(--sp-3) 0;min-height:var(--tap);font-size:var(--fs-xs);font-weight:700;color:var(--muted);background:none;border:0;font-family:var(--font-ui)}
.tab svg{width:24px;height:24px}
.tab[aria-current=page]{color:var(--primary-ink)}
.tab[aria-current=page] svg{color:var(--primary-ink)}
.row{display:flex;gap:var(--sp-2);flex-wrap:wrap;margin-top:var(--sp-4)}
.pill{display:inline-flex;align-items:center;gap:var(--sp-2);min-height:var(--tap);padding:0 var(--sp-4);border-radius:var(--r-pill);background:var(--surface-2);color:var(--ink);font-weight:700;font-size:var(--fs-sm)}
.pill svg{width:20px;height:20px}
.pill.on{background:var(--period-soft);color:var(--on-period-soft);box-shadow:inset 0 0 0 2px var(--period)}
footer{padding:var(--sp-10) 0;color:var(--muted);font-size:var(--fs-sm)}
@media (prefers-reduced-motion:reduce){*{transition-duration:.001ms!important;animation-duration:.001ms!important}}
'''
def swatches(theme):
    L=[('c-bg','Paper','bg'),('c-surface','Surface','surface'),('c-surface2','Surface 2','surface-2'),('c-ink','Ink','ink'),('c-ink2','Ink 2','ink-2'),('c-muted','Muted','muted'),
       ('c-primary','Tomato','primary'),('c-accent','Mustard','accent'),('c-psoft','Period soft','period-soft'),('c-pred','Predicted','predicted'),('c-fertile','Fertile','fertile'),('c-success','Pickle','success'),('c-danger','Danger','danger')]
    return '<div class="sw">'+''.join(f'<div class="chip {c}"><b>{n}</b><span>--{v}</span></div>' for c,n,v in L)+'</div>'
def today_card():
    # dial: circumference of r=100 → 628.3 ; day 14 of 28 → period (days 1-5) + fertile (day 10-15) + predicted tail
    C=2*3.14159265*100
    seg=lambda a,b:f'stroke-dasharray="{(b-a)/28*C:.1f} {C:.1f}" stroke-dashoffset="{-a/28*C:.1f}"'
    import math
    def arc(a,b):
        p=lambda d:(120+100*math.cos(d/28*2*math.pi),120+100*math.sin(d/28*2*math.pi))
        x1,y1=p(a);x2,y2=p(b);return f'M{x1:.1f} {y1:.1f} A100 100 0 0 1 {x2:.1f} {y2:.1f}'
    ang=(13.5/28)*2*math.pi; tx=120+100*math.cos(ang); ty=120+100*math.sin(ang)
    return f'''<article class="today" aria-label="Today screen sample">
<div class="top"><span>Saturday 9 January</span><span>{ic('sync',20)}</span></div>
<div class="dial"><svg viewBox="0 0 240 240" aria-hidden="true"><circle class="tr" cx="120" cy="120" r="100"/>
<circle class="fx" cx="120" cy="120" r="100" {seg(9.2,14.6)}/><circle class="pd" cx="120" cy="120" r="100" {seg(0.2,4.8)}/>
<path class="pr" d="{arc(25,28)}"/><circle class="td" cx="{tx:.1f}" cy="{ty:.1f}" r="11"/></svg>
<div class="mid"><div class="d">Day 14</div><p>Next one around 27 Jan</p></div></div>
<button class="btn" type="button"><b>Ketchup’s here</b><small>My period started</small></button>
<div class="hint">{ic('info')}<span>Fertile window ends in 2 days.</span></div>
<div class="row"><span class="pill on">{ic('cramps')}Cramps</span><span class="pill">{ic('tired')}Tired</span><span class="pill">{ic('cravings')}Cravings</span></div>
<nav class="tabs" aria-label="Sample tab bar"><button class="tab" aria-current="page" type="button">{ic('today')}Today</button><button class="tab" type="button">{ic('calendar')}Calendar</button><button class="tab" type="button">{ic('insights')}Insights</button><button class="tab" type="button">{ic('settings')}Settings</button></nav>
</article>'''
def icon_grid():
    groups=[('Interface',['drop','today','calendar','insights','settings','plus','check','close','chevron-left','chevron-right','edit','trash','undo','sync','cloud-off','bell','download','upload','info']),
            ('Symptoms',['cramps','headache','bloating','tender','acne','tired','cravings','backache']),
            ('Flow',['spotting','light','medium','heavy']),('Mood',['great','good','meh','low','awful'])]
    out=''
    for g,names in groups:
        out+=f'<h3 style="margin:var(--sp-5) 0 var(--sp-3);font-size:var(--fs-lg)">{g}</h3><div class="icons">'+''.join(f'<figure>{icons[n]}<figcaption>{n}</figcaption></figure>' for n in names)+'</div>'
    return out
def panel(theme,title):
    return f'''<div class="panel" data-theme="{theme}"><h3>{title}</h3>{swatches(theme)}<div style="margin-top:var(--sp-6)">{icon_grid()}</div></div>'''
sheet=f'''<!doctype html>
<html lang="en" data-theme="light"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Ketchup brand sheet</title>
<meta name="description" content="Ketchup brand sheet: mark, palette, type, icons and a sample Today screen in light and warm night.">
<style>
{tokens}
{FONTS}
{SHEET_CSS}
</style></head><body>
<main class="wrap">
<header class="mast">{wm.replace('<svg ','<svg class="wm" ',1)}<p class="lede">A period tracker with a sense of humour: tomato red, warm paper, one mustard highlight.</p></header>

<section aria-labelledby="s-mark"><h2 id="s-mark">Mark</h2>
<div class="marks">
<figure>{mark}<figcaption>Drop with a leaf cap</figcaption></figure>
<figure>{appicon.replace('<svg ','<svg class="mk" ',1)}<figcaption>App icon</figcaption></figure>
<figure><img src="../public/icons/favicon-32.png" width="32" height="32" alt=""><figcaption>32 px</figcaption></figure>
<figure><img src="../public/icons/favicon-32.png" width="16" height="16" alt=""><figcaption>16 px</figcaption></figure>
<figure>{mono.replace('<svg ','<svg class="mk" style="width:56px;height:56px" ',1)}<figcaption>One colour</figcaption></figure>
</div></section>

<section aria-labelledby="s-type"><h2 id="s-type">Type</h2>
<div class="pair"><div class="panel"><div class="type-big">Day 14</div><p class="lede" style="margin-top:var(--sp-3)">Bagel Fat One for numerals and headings. Figtree for everything you read.</p></div>
<div class="panel"><div class="scale">
<div><small>hero 80</small><span class="d" style="font-size:var(--fs-hero);line-height:1">28</span></div>
<div><small>3xl 48</small><span class="d" style="font-size:var(--fs-3xl);line-height:1">Calendar</span></div>
<div><small>2xl 32</small><span class="d" style="font-size:var(--fs-2xl)">Your cycle</span></div>
<div><small>xl 24</small><span class="d" style="font-size:var(--fs-xl)">Fertile window</span></div>
<div><small>lg 19 Figtree 600</small><span style="font-size:var(--fs-lg);font-weight:700">Next one around 27 Jan</span></div>
<div><small>md 16 Figtree 500</small><span>Log how today feels, or skip it.</span></div>
<div><small>sm 14</small><span style="font-size:var(--fs-sm)">Based on your last 6 cycles</span></div>
<div><small>xs 12</small><span style="font-size:var(--fs-xs)">Synced just now</span></div>
</div></div></div></section>

<section aria-labelledby="s-today"><h2 id="s-today">Today, light and night</h2>
<div class="pair"><div class="panel" data-theme="light">{today_card()}</div><div class="panel" data-theme="dark">{today_card()}</div></div></section>

<section aria-labelledby="s-pal"><h2 id="s-pal">Palette and icons</h2>
<div class="pair">{panel('light','Light')}{panel('dark','Warm night')}</div></section>

<footer>Fonts: Bagel Fat One and Figtree, SIL OFL 1.1, self-hosted. Every pair above is WCAG AA.</footer>
</main></body></html>'''
open('brand/brand-sheet.html','w').write(sheet)
print(len(sheet))
