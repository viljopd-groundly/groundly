// Letar webbplatser åt klubbar som saknar (Wikidata har dem inte): provar troliga adresser och godkänner bara sidor vars rubrik
// innehåller hela klubbnamnet. Resultatet granskas för hand innan det läggs i src/web_more.json.
// node scripts/find-web3.js <utfil> [land,…]   Körs i GitHub Actions (find-web.yml på en sidogren), eftersom det behöver öppet nät.
const fs=require("fs"),path=require("path"),UT=process.argv[2]||"web3.json",LAND=(process.argv[3]||"").split(",").filter(Boolean);
const C=require(path.join(__dirname,"..","src","clubs.js")),W=require(path.join(__dirname,"..","src","web.js"));
const TLD={Sverige:["se","com","nu"],Tyskland:["de","com"],England:["com","co.uk","org.uk","uk"],Skottland:["co.uk","com","org.uk","scot"],Wales:["co.uk","com","cymru"],Nordirland:["com","co.uk"],Irland:["ie","com"],Norge:["no","com"],Danmark:["dk","com"],Finland:["fi","com"],Island:["is"],Österrike:["at"],Schweiz:["ch"],Nederländerna:["nl"],Belgien:["be"],Frankrike:["fr","com"],Italien:["it","com"],Spanien:["com","es","net","cat","eus"],Portugal:["pt","com"],Polen:["pl","com"],Tjeckien:["cz"],Turkiet:["com.tr","org.tr","com"],USA:["com"],Brasilien:["com.br"]};
const GEN=new Set("fc fk ff if bk sk ik ifk bois ais gif aif goif fotboll football club cf sc sv tsv vfl vfb tus tsg fsv ssv sg spvgg bsc afc cd ud ad ac as us ss asd acd calcio de la el und och and the 1 04 05 07 08 09 1899".split(" "));
const N=s=>String(s||"").toLowerCase().replace(/ß/g,"ss").replace(/ø/g,"o").replace(/æ/g,"ae").replace(/ł/g,"l").replace(/đ/g,"d").normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/&/g," and ").replace(/['’.]/g,"").replace(/[^a-z0-9]+/g," ").trim();
const NDE=s=>N(String(s||"").replace(/ä/g,"ae").replace(/ö/g,"oe").replace(/ü/g,"ue").replace(/Ä/g,"Ae").replace(/Ö/g,"Oe").replace(/Ü/g,"Ue"));
function kand(r){const namn=[r[1]].concat(Array.isArray(r[2])?r[2]:String(r[2]||"").split(/[,;|]/)).map(x=>x.trim()).filter(x=>x.length>4).slice(0,4),ut=new Set(),bas=new Set();
  for(const nm of namn)for(const f of [N,NDE]){const o=f(nm).split(" ").filter(Boolean),u=o.filter(x=>!GEN.has(x));for(const l of [o,u])if(l.join("").length>4){bas.add(l.join(""));if(l.length>1)bas.add(l.join("-"));}
    if(u.length&&o.length>u.length){const g=o.filter(x=>GEN.has(x)&&/[a-z]/.test(x));if(g[0]){bas.add(g[0]+u.join(""));bas.add(u.join("")+g[0]);bas.add(g[0]+"-"+u.join("-"));bas.add(u.join("-")+"-"+g[0]);}}}
  const T=TLD[r[3]]||["com"];for(const b of bas)for(const t of T)ut.add(`https://${b}.${t}/`);
  if(r[3]==="Sverige")for(const b of [...bas].filter(x=>!x.includes("-")))ut.add(`https://www.laget.se/${b}`),ut.add(`https://www.svenskalag.se/${b}`);
  return[...ut].slice(0,46);}
const PARK=/domain (is )?for sale|buy this domain|parked|sedo|hugedomains|dan\.com|domän(en)? (är )?(till salu|parkerad|reserverad)|loopia|one\.com|strato|ionos|godaddy|under construction|coming soon|casino|betting site|index of \//i;
const FOT=/fotball|fotboll|fodbold|fußball|fussball|football|soccer|calcio|fútbol|futbol|futebol|voetbal|jalkapallo|knattspyrna|piłka|match|spieltag|mannschaft|seniorlag|a-lag|herrlag/i;
async function prova(r,url){const ac=new AbortController(),t=setTimeout(()=>ac.abort(),9000);try{const s=await fetch(url,{signal:ac.signal,redirect:"follow",headers:{"user-agent":"Mozilla/5.0 (compatible; GroundlyBot/1.0; +https://groundly.football)","accept-language":"sv,de,en;q=0.8"}});
    if(!s.ok||!/html/i.test(s.headers.get("content-type")||""))return null;const h=(await s.text()).slice(0,400000),g=re=>((h.match(re)||[])[1]||"").replace(/&amp;/g,"&").replace(/&#?\w+;/g," ").replace(/\s+/g," ").trim();
    const ti=g(/<title[^>]*>([\s\S]*?)<\/title>/i),og=g(/property=["']og:site_name["'][^>]*content=["']([^"']*)/i)||g(/content=["']([^"']*)["'][^>]*property=["']og:site_name/i),ot=g(/property=["']og:title["'][^>]*content=["']([^"']*)/i),de=g(/name=["']description["'][^>]*content=["']([^"']*)/i),h1=g(/<h1[^>]*>([\s\S]*?)<\/h1>/i).replace(/<[^>]+>/g," ");
    const rub=[ti,og,ot,h1].join(" | ");if(PARK.test(rub+" "+de)||rub.replace(/\W/g,"").length<4)return null;
    const slut=new URL(s.url);if(slut.hostname.replace(/^www\./,"").split(".")[0].length<3)return null;
    const R=" "+N(rub)+" "+NDE(rub)+" ",tok=N(r[1]).split(" ").filter(x=>!GEN.has(x)),tde=NDE(r[1]).split(" ").filter(x=>!GEN.has(x));const har=l=>l.length&&l.every(x=>R.includes(" "+x)||R.replace(/ /g,"").includes(x)&&x.length>5);
    if(!har(tok)&&!har(tde))return null;const text=N(h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<[^>]+>/gi," ")),fot=FOT.test(h),ort=r[4]&&text.includes(N(r[4]).split(" ")[0]);
    let p=2;if(fot)p+=2;if(ort)p+=1;if(new RegExp("(^|[^a-z])("+N(r[1]).split(" ").join("[^a-z0-9]*")+")([^a-z]|$)").test(N(rub)))p+=2;if(/laget\.se|svenskalag\.se/.test(slut.hostname))p-=slut.pathname.length>1?0:9;
    return{u:slut.href,ti:ti.slice(0,90),og:og.slice(0,50),p,fot,ort:!!ort};}catch(e){return null;}finally{clearTimeout(t);}}
(async()=>{const L=C.filter(r=>r[6]!=="Landslag"&&!/landslag/i.test(r[6]||"")&&!W[r[0]]&&!/\(dam\)|\bII\b/.test(r[1])&&(!LAND.length||LAND.includes(r[3])));console.log("klubbar:",L.length);const ut={};let i=0,klar=0;
  const jobb=async()=>{while(i<L.length){const r=L[i++],K=kand(r),T=[];for(let k=0;k<K.length;k+=12)T.push(...(await Promise.all(K.slice(k,k+12).map(u=>prova(r,u)))).filter(Boolean));
      const b=T.sort((a,b)=>b.p-a.p||a.u.length-b.u.length)[0];if(b)ut[r[0]]={n:r[1],c:r[3],s:r[4],l:r[6],...b};if(++klar%100===0){console.log(klar,Object.keys(ut).length);fs.writeFileSync(UT,JSON.stringify(ut));}}};
  await Promise.all(Array.from({length:14},jobb));fs.writeFileSync(UT,JSON.stringify(ut,null,1));console.log("hittade",Object.keys(ut).length,"av",L.length);process.exit(0);})();
