// Gör klubbmärken små: palett-PNG (libimagequant via sharp), högst 400×200 px. Byter bara när filen blir minst 10 % mindre.
// Används av fetch-logos.js för nya märken och kan köras över hela mappen: node tools/crest-opt.js [--trim] [filer...]
const fs = require("fs"), path = require("path");
let sharp = null; try { sharp = require("sharp"); } catch (e) {}
async function optimize(buf) {
  if (!sharp) return null;
  try {
    const out = await sharp(buf).resize(400, 200, { fit: "inside", withoutEnlargement: true })
      .png({ palette: true, quality: 90, effort: 10, compressionLevel: 9, dither: 1 }).toBuffer();
    return out.length < buf.length * 0.9 ? out : null;
  } catch (e) { return null; }
}
async function optimizeFiles(files) {
  let n = 0, before = 0, after = 0;
  for (const f of files) {
    const buf = fs.readFileSync(f); before += buf.length;
    const o = await optimize(buf);
    if (o) { fs.writeFileSync(f, o); after += o.length; n++; } else after += buf.length;
  }
  return { optimerade: n, före_kB: Math.round(before / 1024), efter_kB: Math.round(after / 1024) };
}
// Tar bort genomskinlig kant runt märket (vissa bilder har 10–30 % luft runt sig och ser då mindre ut än andra i samma ruta).
// Beskärs bara när märket fyller under 90 % av bilden; 3 % luft lämnas kvar. Bilden visas med object-fit:contain, så formen spelar ingen roll.
async function trim(buf) {
  if (!sharp) return null;
  try {
    const { data, info } = await sharp(buf).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const W = info.width, H = info.height, ch = info.channels; let x0 = W, y0 = H, x1 = -1, y1 = -1;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (data[(y * W + x) * ch + ch - 1] > 16) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    if (x1 < 0) return null;
    const cw = x1 - x0 + 1, chh = y1 - y0 + 1, big = Math.max(cw, chh);
    if (big / Math.max(W, H) >= 0.9) return null;
    const m = Math.max(1, Math.round(big * 0.03)), left = Math.max(0, x0 - m), top = Math.max(0, y0 - m);
    const width = Math.min(W, x1 + 1 + m) - left, height = Math.min(H, y1 + 1 + m) - top;
    return await sharp(buf).extract({ left, top, width, height }).png({ palette: true, quality: 90, effort: 10, compressionLevel: 9, dither: 1 }).toBuffer();
  } catch (e) { return null; }
}
async function trimFiles(files) {
  let n = 0; for (const f of files) { const o = await trim(fs.readFileSync(f)); if (o) { fs.writeFileSync(f, o); n++; } }
  return n;
}
module.exports = { optimize, optimizeFiles, trim, trimFiles, available: () => !!sharp };
if (require.main === module) {
  const DIR = path.join(__dirname, "..", "site", "logos", "c");
  const doTrim = process.argv.includes("--trim"), args = process.argv.slice(2).filter(a => a !== "--trim");
  const files = args.length ? args : fs.readdirSync(DIR).filter(f => f.endsWith(".png")).map(f => path.join(DIR, f));
  if (!sharp) { console.log("sharp saknas – inget gjort"); process.exit(0); }
  if (doTrim) trimFiles(files).then(n => console.log(JSON.stringify({ klubbmärken: { beskurna: n } })));
  else optimizeFiles(files).then(r => console.log(JSON.stringify({ klubbmärken: r })));
}
