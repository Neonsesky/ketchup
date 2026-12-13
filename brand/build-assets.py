#!/usr/bin/env python3
"""Generates brand SVGs + PNG icons. Run from repo root. Chrome runs headless only."""
import json, subprocess, os, tempfile
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen

RED='#D8321F'; CREAM='#FFF4E4'; INK='#2B1612'; PICKLE='#3F7A3C'; CHEEK='#F58B78'
DROP="M32 6 C36.5 15 52 27 52 40.5 A20 20 0 0 1 12 40.5 C12 27 27.5 15 32 6Z"
LEAF="M32.6 11.4 C31 5.6 36 2 44.5 3.4 C45 9.6 40 13.6 32.6 11.4Z"

def mark_inner(body=RED, face=True, leaf=True, ink=INK, glint=CREAM):
    s=f'<path d="{DROP}" fill="{body}"/>'
    s+=f'<path d="M19.6 41 C19.2 35 21.6 30.2 25.4 26" fill="none" stroke="{glint}" stroke-opacity=".55" stroke-width="3.2" stroke-linecap="round"/>'
    if face:
        s+=f'<ellipse cx="22.6" cy="46.6" rx="3.2" ry="2.1" fill="{CHEEK}" opacity=".85"/><ellipse cx="41.4" cy="46.6" rx="3.2" ry="2.1" fill="{CHEEK}" opacity=".85"/>'
        s+=f'<circle cx="26.6" cy="41.6" r="2.5" fill="{ink}"/><circle cx="37.4" cy="41.6" r="2.5" fill="{ink}"/>'
        s+=f'<path d="M28.4 46.6 Q32 50.4 35.6 46.6" fill="none" stroke="{ink}" stroke-width="2.4" stroke-linecap="round"/>'
    if leaf: s+=f'<path d="{LEAF}" fill="{PICKLE}"/>'
    return s

def svg(vb,inner,extra=''): return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb}" {extra}>{inner}</svg>\n'

def app_icon(size_vb=64, scale=1.0, rounded=True, face=False, plate=RED, drop=CREAM, ink=RED):
    # cream drop on tomato plate; details drawn in red/green
    c=32; t=f'translate({c-c*scale} {c-c*scale+ (1.5*scale)}) scale({scale})'
    inner=(f'<rect width="64" height="64" rx="{14 if rounded else 0}" fill="{plate}"/>'
           f'<g transform="{t}"><path d="{DROP}" fill="{drop}"/>'
           f'<path d="M19.6 41 C19.2 35 21.6 30.2 25.4 26" fill="none" stroke="{plate}" stroke-opacity=".28" stroke-width="3.2" stroke-linecap="round"/>')
    if face:
        inner+=(f'<circle cx="26.6" cy="41.6" r="2.5" fill="{INK}"/><circle cx="37.4" cy="41.6" r="2.5" fill="{INK}"/>'
                f'<path d="M28.4 46.6 Q32 50.4 35.6 46.6" fill="none" stroke="{INK}" stroke-width="2.4" stroke-linecap="round"/>'
                f'<ellipse cx="22.6" cy="46.6" rx="3.2" ry="2.1" fill="{CHEEK}"/><ellipse cx="41.4" cy="46.6" rx="3.2" ry="2.1" fill="{CHEEK}"/>')
    inner+=f'<path d="{LEAF}" fill="{PICKLE}"/></g>'
    return svg('0 0 64 64',inner)

# wordmark paths
f=TTFont('public/fonts/bagel-fat-one-latin-400-normal.woff2'); gs=f.getGlyphSet(); cm=f.getBestCmap(); upm=f['head'].unitsPerEm
def text_path(text,size,x0,base,track=0):
    s=size/upm; x=x0; d=''
    for ch in text:
        g=cm[ord(ch)]; pen=SVGPathPen(gs); gs[g].draw(TransformPen(pen,(s,0,0,-s,x,base))); d+=pen.getCommands(); x+=gs[g].width*s+track
    return d,x-track
def wordmark(color=INK, with_mark=True):
    size=64; d,w=text_path('ketchup',size,0,0,-0.5)
    # mark 56 tall at left, text baseline aligned
    if with_mark:
        mk=f'<g transform="translate(0 -52) scale(.9)">{mark_inner()}</g>'
        tx=62; d,w=text_path('ketchup',size,tx,0,-0.5)
        vb=f'-2 -58 {w+6} 74'
        return svg(vb,mk+f'<path d="{d}" fill="{color}"/>','role="img" aria-label="Ketchup"')
    return svg(f'-2 -50 {w+4} 68',f'<path d="{d}" fill="{color}"/>','role="img" aria-label="Ketchup"')

W=lambda p,s: open(p,'w').write(s)
W('brand/logo-mark.svg', svg('0 0 64 64',mark_inner(),'role="img" aria-label="Ketchup"'))
W('brand/logo-mark-mono.svg', svg('0 0 64 64',f'<path d="{DROP}" fill="{INK}"/>','role="img" aria-label="Ketchup"'))
W('brand/logo-wordmark.svg', wordmark())
W('brand/logo-wordmark-cream.svg', wordmark(CREAM))
W('public/icons/favicon.svg', app_icon(face=False))
W('brand/app-icon.svg', app_icon(face=True))
W('brand/src/maskable.svg', app_icon(rounded=False, scale=.66, face=True))
W('brand/src/full.svg', app_icon(rounded=False, scale=.82, face=True))
W('brand/src/f32.svg', app_icon(rounded=True, scale=.92, face=False))

CHROME='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
def png(svgfile,out,size,transparent=False):
    h=f'<html><body style="margin:0;background:transparent"><img src="file://{os.path.abspath(svgfile)}" width="{size}" height="{size}" style="display:block"></body></html>'
    p=os.path.join(os.environ.get('TMPDIR','/tmp'),'r.html'); open(p,'w').write(h)
    subprocess.run([CHROME,'--headless=new','--disable-gpu','--hide-scrollbars','--allow-file-access-from-files',
      '--default-background-color='+('00000000' if transparent else 'FFFFFFFF'),f'--screenshot={out}',f'--window-size={size},{size}',f'file://{p}'],check=True,capture_output=True)
png('brand/src/f32.svg','public/icons/favicon-32.png',32,True)
png('brand/src/full.svg','public/icons/apple-touch-icon.png',180)
png('brand/src/full.svg','public/icons/icon-192.png',192)
png('brand/src/full.svg','public/icons/icon-512.png',512)
png('brand/src/maskable.svg','public/icons/icon-maskable-512.png',512)
print('done')
