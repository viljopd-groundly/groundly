#!/usr/bin/env python3
"""Ordbilden GROUNDLY som vektor (startskärmen i src/template.html). Namnet är alltid i en färg, utan utsmyckning.
Formerna tas ur rubriktypsnittet (Big Shoulders, vikt 800), så att startskärmen ser likadan ut innan typsnittet hunnit laddas
och kan ritas likadant i iPhones startbild (iosSplash). Skriver ut <svg>-koden: python3 tools/ordbild.py
Lägena (L och Y kernade) är uppmätta i webbläsaren med letter-spacing .005em."""
import re, os
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from fontTools.pens.svgPathPen import SVGPathPen

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
ORD, X = "GROUNDLY", [0, 924, 1823, 2757, 3673, 4699, 5631, 6211]
f = instantiateVariableFont(TTFont(os.path.join(ROOT, "site/fonts/BigShoulders.woff")), {"wght": 800})
gs, cm = f.getGlyphSet(), f.getBestCmap()
S, TOP = 5, 1618.5  # 1 enhet i bilden = 5 i typsnittet, y vänds nedåt

def forma(ch):
    p = SVGPathPen(gs); gs[cm[ord(ch)]].draw(p); return p.getCommands()

def flytta(d, dx):
    """absoluta kommandon -> relativa heltal"""
    ut, cx, cy, sx, sy, ax, ay = [], 0, 0, 0, 0, 0.0, 0.0
    for c, a in re.findall(r"([MLHVQZ])([^MLHVQZ]*)", d):
        v = [float(z) for z in re.findall(r"-?\d+\.?\d*", a)]
        if c == "Z":
            ut.append("z"); cx, cy = sx, sy
            continue
        if c == "H": pts = [(v[0], ay)]
        elif c == "V": pts = [(ax, v[0])]
        else: pts = list(zip(v[::2], v[1::2]))
        ax, ay = pts[-1]
        q = [(round((x + dx) / S), round((TOP - y) / S)) for x, y in pts]
        if c == "M": ut.append("M%d %d" % q[0]); sx, sy = q[0]
        elif c == "H" or (c == "L" and q[0][1] == cy): ut.append("h%d" % (q[0][0] - cx))
        elif c == "V" or (c == "L" and q[0][0] == cx): ut.append("v%d" % (q[0][1] - cy))
        elif c == "L": ut.append("l%d %d" % (q[0][0] - cx, q[0][1] - cy))
        else: ut.append("q" + " ".join("%d %d" % (x - cx, y - cy) for x, y in q))
        cx, cy = q[-1]
    return "".join(ut).replace(" -", "-")

bok = "".join(flytta(forma(ch), dx) for ch, dx in zip(ORD, X))
W, H = round((7081 - 10) / S), round((1618.5 + 18.5) / S)
print(f'<svg viewBox="0 0 {W} {H}" width="150" height="35" aria-hidden="true"><path fill="currentColor" d="{bok}"/></svg>')
