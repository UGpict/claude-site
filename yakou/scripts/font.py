"""Cut Zen Kaku Gothic New down to the characters this piece uses (6.4) and write one woff2.

Run after changing any on-screen text:  python scripts/font.py
Source: @fontsource/zen-kaku-gothic-new (SIL OFL 1.1), weight 400 chunks.
"""
import glob
import io
import os
import re
import sys

from fontTools.merge import Merger
from fontTools.subset import Options, Subsetter
from fontTools.ttLib import TTFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, 'node_modules', '@fontsource', 'zen-kaku-gothic-new', 'files')
OUT = os.path.join(ROOT, 'public', 'fonts', 'zen-kaku-gothic-new-subset.woff2')

# every character that can reach the screen: page text and string literals in src/
texts = [open(os.path.join(ROOT, 'index.html'), encoding='utf8').read()]
for p in glob.glob(os.path.join(ROOT, 'src', '**', '*.ts'), recursive=True):
    texts.append(open(p, encoding='utf8').read())
chars = {c for t in texts for c in t if ord(c) > 0x7E}
chars |= {chr(c) for c in range(0x20, 0x7F)}
chars |= set('　、。・…「」（）')
codepoints = {ord(c) for c in chars if not re.match(r'\s', c) or c == ' '}

parts = []
for path in sorted(glob.glob(os.path.join(SRC, 'zen-kaku-gothic-new-*-400-normal.woff2'))):
    font = TTFont(path)
    cmap = font.getBestCmap()
    hit = codepoints & set(cmap)
    if not hit:
        continue
    opts = Options()
    opts.flavor = None
    opts.layout_features = ['*']
    opts.name_IDs = ['*']
    opts.notdef_outline = True
    sub = Subsetter(opts)
    sub.populate(unicodes=hit)
    sub.subset(font)
    buf = io.BytesIO()
    font.flavor = None
    font.save(buf)
    buf.seek(0)
    parts.append(buf)
    codepoints -= hit

if not parts:
    sys.exit('no source chunks found; run npm install first')
merged = Merger().merge(parts) if len(parts) > 1 else TTFont(parts[0])
merged.flavor = 'woff2'
os.makedirs(os.path.dirname(OUT), exist_ok=True)
merged.save(OUT)
missing = ''.join(sorted(chr(c) for c in codepoints if c > 0x7E))
print(f'{OUT}: {os.path.getsize(OUT) / 1024:.1f} KB from {len(parts)} chunks; '
      f'{len(chars)} characters' + (f'; not in font: {missing}' if missing else ''))
