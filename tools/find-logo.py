# Skriver ut bildadresser som kan vara klubbens märke: python3 tools/find-logo.py <adress> [<adress> ...]
import re, subprocess, sys
from urllib.parse import urljoin, urlsplit
def get(u):
    r = subprocess.run(["curl", "-sSL", "-m", "30", "-A", "Mozilla/5.0", "-w", "\n%{url_effective}", u], capture_output=True)
    t = r.stdout.decode("utf8", "replace"); b, _, e = t.rpartition("\n"); return b, e or u
IMG = r"[^\"'\s()<>]+?\.(?:png|svg|webp|jpe?g|gif|ico)(?:\?[^\"'\s()<>]*)?"
WORD = re.compile(r"logo|wappen|crest|badge|emblem|icon|vereins", re.I)
for u in sys.argv[1:]:
    h, e = get(u); print("##", u, "->", e, len(h)); seen = []
    for m in re.finditer(r"<(?:img|link|meta|source)[^>]+>", h):
        t = m.group(0)
        for s in re.findall(IMG, t):
            f = urljoin(e, s.split(",")[-1].strip())
            if f not in seen and (WORD.search(t) or len(seen) < 6): seen.append(f)
    js = [urljoin(e, s) for s in re.findall(r"src=[\"']([^\"']+\.js[^\"']*)", h)] if len(h) < 6000 else []
    for j in js[:4]:
        if urlsplit(j).netloc == urlsplit(e).netloc: seen += [urljoin(e, s) for s in re.findall(IMG, get(j)[0]) if WORD.search(s)]
    for f in seen[:25]: print("  BILD", f[:300])
