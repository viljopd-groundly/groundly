// Vilka platser i en serietabell som gav uppflyttning, kval, Europaspel och nedflyttning, säsong för säsong → site/archive/zones.json
// Appen drar strecken i färdigspelade tabeller efter den. Form: {d:[källans beskrivningar], z:{kod:{säsong:[[från,till,nr i d],…]}},
// l:[lånade säsonger], x:[säsonger som delades i grupper, där en gemensam tabell inte säger vem som gick upp eller ner]}
//   node tools/zones.js                 varje natt: läser nattens officiella tabeller (site/data/standings.json) och fyller luckor
//   node tools/zones.js <rådata.json.gz>  en gång: gamla säsonger hämtade med tools/fetch-zones.js
// Saknar en säsong uppgift lånas den från närmaste säsong i samma serie med lika många lag (högst tre år bort), annars från en systerserie
// eller från REGLER här nedanför (serier där källan aldrig skickar med platserna).
const fs=require("fs"),path=require("path"),SITE=path.join(__dirname,"..","site"),A=path.join(SITE,"archive"),UT=path.join(A,"zones.json");
const read=f=>{try{return JSON.parse(fs.readFileSync(f,"utf8"));}catch(e){return null;}};
// grupper av samma serie har samma regler
const SYSKON=[["es.4a","es.4b","es.4c","es.4d","es.4e"],["it.4c","it.4d","it.4e","it.4f","it.4a","it.4b","it.4g","it.4h","it.4i"],["it.3a","it.3b","it.3c"],["se.3s","se.3n"],["se.4ng","se.4sg","se.4vg","se.4nsv","se.4ssv","se.4nl"],["es.3a","es.3b"],["en.6n","en.6s"],["no.3a","no.3b"]];
// kod: [[antal lag, första säsongen, sista säsongen, [[från, till, beskrivning], …]], …]
const UPP="Promotion",KVALUPP="Promotion Play-off",NER="Relegation",CL="Champions League";
const REGLER={
  // England före 2008: källan har inga uppgifter. Champions League-platser: mästaren till 1996, två lag till 1998, tre till 2001, sedan fyra
  "en.1":[[22,1992,1993,[[1,1,CL],[20,22,NER]]],[22,1994,1994,[[1,1,CL],[19,22,NER]]],[20,1995,1995,[[1,1,CL],[18,20,NER]]],[20,1996,1997,[[1,2,CL],[18,20,NER]]],[20,1998,2000,[[1,3,CL],[18,20,NER]]],[20,2001,2007,[[1,4,CL],[18,20,NER]]],[20,2008,2009,[[1,4,CL],[5,7,"UEFA Europa League"],[18,20,NER]]]],
  "it.1":[[20,2017,2017,[[1,4,CL],[18,20,NER]]]],
  "fr.1":[[20,2019,2019,[[1,3,CL],[19,20,NER]]]],// avbruten våren 2020, inget kval
  "se.1":[[16,2018,2018,[[1,1,"Champions League Qualification"],[2,3,"Europa League Qualification"],[14,14,"Relegation Play-off"],[15,16,NER]]]],
  "en.2":[[24,1995,2007,[[1,2,UPP],[3,6,KVALUPP],[22,24,NER]]]],
  "en.3":[[24,1995,2007,[[1,2,UPP],[3,6,KVALUPP],[21,24,NER]]]],
  "en.4":[[24,1995,2001,[[1,3,UPP],[4,7,KVALUPP],[24,24,NER]]],[24,2002,2007,[[1,3,UPP],[4,7,KVALUPP],[23,24,NER]]]]
};
// Englands nivå 7 (22 lag): mästaren upp, 2–5 i kval, de fyra sista ner (några räddas ibland när platser blir lediga)
for(const k of ["en.7i","en.7n","en.7s","en.7c"])REGLER[k]=[[22,2023,2030,[[1,1,UPP],[2,5,KVALUPP],[19,22,NER]]]];
const INGA=new Set(["de.4w/2019-20"]);// avbruten säsong utan nedflyttning
// platser som bara säger vilken grupp laget hamnade i när serien delades mitt i säsongen
const delad=/\bgroup\b|\bround\b|losers stage|winners stage|first stage/i,cup=/champions|europa|conference|libertadores|sudamericana|\bcup\b/i;
const grupp=b=>delad.test(b)&&!cup.test(b);
// källans rader [plats, beskrivning] → de som säger något om slutplaceringen. Delad serie: null
function tvatta(rows){const n=rows.length,g=rows.filter(r=>grupp(r[1])).length,po=rows.filter(r=>/^play-?offs?$/i.test(r[1])&&r[0]<=n/2).length;
  if(g>3||po>=4&&rows.some(r=>r[0]>n/2&&/relegation play/i.test(r[1])))return null;
  // "Promotion round" på en enda plats är kvalet, inte en grupp
  return rows.map(([p,b])=>[p,grupp(b)?(/promotion|championship/i.test(b)?KVALUPP:/relegation/i.test(b)?"Relegation Play-off":""):b]);}
// raderna [plats, beskrivning] → [[från,till,nr]]
function pack(rows,D){const nr=x=>{let i=D.indexOf(x);if(i<0){D.push(x);i=D.length-1;}return i;},ut=[];
  for(const [p,b] of rows.filter(r=>r[1]).sort((x,y)=>x[0]-y[0])){const L=ut[ut.length-1],k=nr(b);if(L&&L[1]===p-1&&L[2]===k)L[1]=p;else ut.push([p,p,k]);}return ut;}
// lagen som räknas i arkivets tabell (kvallag med ett par matcher är inte med)
function antalLag(j){const c={};for(const m of j.m)if(m[4]!=null&&m[5]!=null&&!m[7]){c[m[0]]=(c[m[0]]||0)+1;c[m[1]]=(c[m[1]]||0)+1;}const v=Object.values(c),mx=Math.max(0,...v);return v.filter(x=>x>=mx*.5).length;}
function kor(rafil){const ix=read(path.join(A,"index.json"))||[],gammal=read(UT)||{d:[],z:{}},D=[],Z={},N={},TIER={},SENAST={},egen={},X=new Set(gammal.x||[]);
  const satt=(kod,s,rows)=>{const p=pack(rows,D);if(!p.length)return false;(Z[kod]=Z[kod]||{})[s]=p;egen[kod+"/"+s]=1;return true;};
  // 1. det som redan finns (uppgifter från källan, inte lånade)
  for(const kod in gammal.z)for(const s in gammal.z[kod])if(!(gammal.l&&gammal.l.includes(kod+"/"+s)))satt(kod,s,gammal.z[kod][s].flatMap(([a,b,k])=>Array.from({length:b-a+1},(_,i)=>[a+i,gammal.d[k]])));
  for(const [kod,,s] of ix){const j=read(path.join(A,kod,s+".json"));if(!j||j.tier==="CUP"||!Array.isArray(j.m))continue;N[kod+"/"+s]=antalLag(j)||(j.t||[]).length;TIER[kod]=j.tier;if(!SENAST[kod])SENAST[kod]=s;}
  // 2. gamla säsonger ur rådatan
  if(rafil){const R=JSON.parse(/\.gz$/.test(rafil)?require("zlib").gunzipSync(fs.readFileSync(rafil)):fs.readFileSync(rafil,"utf8"));
    for(const kod in R)for(const s in R[kod]){const n=N[kod+"/"+s];if(!n)continue;const g=R[kod][s].filter(x=>x[1].length===n&&x[1].some(r=>r[5])).map(x=>tvatta(x[1].map(r=>[r[0],r[5]]))).find(Boolean);if(g)satt(kod,s,g);else if(R[kod][s].some(x=>x[1].filter(r=>grupp(r[5])).length>2)||R[kod][s].some(x=>x[1].length===n&&x[1].some(r=>r[5])))X.add(kod+"/"+s);}}
  // 3. nattens officiella tabeller (den pågående säsongen)
  const st=(read(path.join(SITE,"data","standings.json"))||{}).leagues||{},kodAv={};for(const [kod,l,s] of ix)if(!kodAv[l])kodAv[l]=[kod,s];
  for(const l in st){const t=st[l],k=kodAv[l];if(!k||!t.groups||t.groups.length!==1)continue;const s=ix.filter(x=>x[0]===k[0]).map(x=>x[2]).find(x=>x.startsWith(String(t.season)));if(!s)continue;
    const rows=t.groups[0].rows;if(!rows.length||!rows.some(r=>r[11]))continue;const g=tvatta(rows.map((r,i)=>[+r[2]||i+1,r[11]||""]));if(g)satt(k[0],s,g);else X.add(k[0]+"/"+s);}
  // 4. luckor: samma serie, annars en systerserie, annars REGLER
  const L=[],ar=s=>+s.slice(0,4),lana=(kod,s,fran)=>{const n=N[kod+"/"+s];return fran.flatMap(k=>Object.keys(Z[k]||{}).filter(x=>egen[k+"/"+x]&&N[k+"/"+x]===n&&Math.abs(ar(x)-ar(s))<=3).map(x=>[Math.abs(ar(x)-ar(s))+(ar(x)>ar(s)?.5:0),k,x])).sort((a,b)=>a[0]-b[0])[0];};
  for(const [kod,,s] of ix){if((Z[kod]||{})[s]||!N[kod+"/"+s]||X.has(kod+"/"+s)||INGA.has(kod+"/"+s))continue;const sy=(SYSKON.find(x=>x.includes(kod))||[]).filter(x=>x!==kod),q=lana(kod,s,[kod])||lana(kod,s,sy);
    const r=(REGLER[kod]||[]).find(x=>x[0]===N[kod+"/"+s]&&ar(s)>=x[1]&&ar(s)<=x[2]);
    if(r)(Z[kod]=Z[kod]||{})[s]=pack(r[3].flatMap(([a,b,t])=>Array.from({length:b-a+1},(_,i)=>[a+i,t])),D);else if(q){let z=Z[q[1]][q[2]];if(+TIER[kod]===1&&s!==SENAST[kod])z=z.filter(x=>!/europa|conference/i.test(D[x[2]]));
      // en Europaplats långt ner i tabellen gällde förra årets cupvinnare och lånas inte
      let nasta=1;z=z.filter(x=>{if(!cup.test(D[x[2]])&&!/qualifying/i.test(D[x[2]]))return true;if(x[0]!==nasta)return false;nasta=x[1]+1;return true;});if(!z.length)continue;(Z[kod]=Z[kod]||{})[s]=z;}else continue;L.push(kod+"/"+s);}
  // bara beskrivningar som används, i fast ordning (så att filen inte ändras i onödan)
  const anv=new Set();for(const k in Z)for(const s in Z[k])Z[k][s].forEach(x=>anv.add(D[x[2]]));const D2=[...anv].sort(),ut={};
  for(const k of Object.keys(Z).sort()){ut[k]={};for(const s of Object.keys(Z[k]).sort())ut[k][s]=Z[k][s].map(([a,b,i])=>[a,b,D2.indexOf(D[i])]);}
  fs.writeFileSync(UT,JSON.stringify({d:D2,z:ut,l:L.sort(),x:[...X].filter(k=>!egen[k]).sort()}));
  return{säsonger:Object.values(ut).reduce((a,x)=>a+Object.keys(x).length,0),av:Object.keys(N).length,lånade:L.length,utan:Object.keys(N).filter(k=>{const[a,b]=k.split("/");return!(ut[a]&&ut[a][b]);})};}
module.exports={kor};
if(require.main===module){const r=kor(process.argv[2]);console.log(`zones.json: ${r.säsonger} av ${r.av} säsonger (${r.lånade} lånade), ${Math.round(fs.statSync(UT).size/1024)} kB`);if(process.env.VISA)console.log("utan:",r.utan.join(" "));}
