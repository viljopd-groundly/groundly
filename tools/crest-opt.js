// Gör klubbmärken små: palett-PNG (libimagequant via sharp), högst 400×200 px. Byter bara när filen blir minst 10 % mindre.
// Används av fetch-logos.js för nya märken och kan köras över hela mappen: node tools/crest-opt.js [filer...]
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
module.exports = { optimize, optimizeFiles, available: () => !!sharp };
if (require.main === module) {
  const DIR = path.join(__dirname, "..", "site", "logos", "c");
  const files = process.argv.length > 2 ? process.argv.slice(2) : fs.readdirSync(DIR).filter(f => f.endsWith(".png")).map(f => path.join(DIR, f));
  if (!sharp) { console.log("sharp saknas – inget gjort"); process.exit(0); }
  optimizeFiles(files).then(r => console.log(JSON.stringify({ klubbmärken: r })));
}
