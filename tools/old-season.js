// Mellan två säsonger: när källan har bytt till en ny säsong som inte kommit igång försvann förra säsongens resultat ur
// schemat (Allsvenskan i december, Premier League i juli), och därmed ur matchkalendern, klubbkorten och formen.
// Här läggs de senaste 240 dagarnas resultat tillbaka från arkivet, tills lagen har spelat ungefär fyra omgångar av den nya säsongen.
// Raderna märks med en etta sist, så att tabellen för den nya säsongen inte räknar in dem.
const fs=require("fs"),path=require("path");
function addOldSeason(rows,out,days=240){const A=path.join(out,"archive"),since=new Date(Date.now()-days*864e5).toISOString().slice(0,10),stat={};
  const have=new Set(rows.map(r=>r[0]+"|"+r[1]+"|"+r[3])),live=new Set(rows.map(r=>r[5]));
  const read=f=>{try{return JSON.parse(fs.readFileSync(f,"utf8"));}catch(e){return null;}};
  for(const code of fs.readdirSync(A).sort()){const dir=path.join(A,code);if(!fs.statSync(dir).isDirectory())continue;
    const S=fs.readdirSync(dir).filter(f=>/^\d{4}(-\d{2})?\.json$/.test(f)).sort().reverse();if(S.length<2)continue;
    const n=read(path.join(dir,S[0]));if(!n||n.tier==="CUP"||!live.has(n.l)||!Array.isArray(n.m))continue;
    if(n.m.filter(m=>m[4]!=null).length>=2*(n.t||[]).length)continue; // fyra omgångar är spelade
    const p=read(path.join(dir,S[1]));if(!p||p.tier==="CUP")continue;let k=0;
    for(const m of p.m){if(m[4]==null||m[5]==null||m[9]||!m[2]||m[2]<since)continue;const h=(p.t[m[0]]||[])[1],a=(p.t[m[1]]||[])[1];if(!h||!a)continue;
      const key=h+"|"+a+"|"+m[2];if(have.has(key))continue;have.add(key);
      rows.push([h,a,m[3]?`${m[2]}T${m[3]}:00.000Z`:null,m[2],`${m[4]}–${m[5]}`,p.l,String(p.tier),1]);k++;}
    if(k)stat[p.l]=k;}
  return stat;}
module.exports={addOldSeason};
if(require.main===module){const out=path.resolve(process.argv[2]||path.join(__dirname,"..","site")),f=path.join(out,"data","fixtures.json");const j=JSON.parse(fs.readFileSync(f,"utf8"));const s=addOldSeason(j.rows,out);
  fs.writeFileSync(f,JSON.stringify(j));console.log(JSON.stringify(s),require("./split-fixtures.js").splitFixtures(out));}
