// Hämtar vilka platser i tabellen som gav uppflyttning, kval, Europa och nedflyttning, för alla säsonger i arkivet.
// Körs en gång för gamla säsonger; därefter sparar nattjobbet den pågående säsongens platser (tools/zones.js).
// node tools/fetch-zones.js <utfil>   (API_FOOTBALL_KEY krävs; ZON_KODER="se.3s,se.4ng" begränsar, ZON_CAP = högsta antal anrop)
const fs=require("fs"),path=require("path"),{execSync}=require("child_process");
const KEY=(process.env.API_FOOTBALL_KEY||"").trim();if(!KEY){console.log("API_FOOTBALL_KEY saknas");process.exit(1);}
const BASE="https://v3.football.api-sports.io",UT=path.resolve(process.argv[2]||"zones_raw.json"),CAP=+(process.env.ZON_CAP||2600);
const src=fs.readFileSync(path.join(__dirname,"nightly.js"),"utf8"),a=src.indexOf("const API=["),b=src.indexOf("const NATIDS={}");
const API=new Function("fs","path","TOOLS","clubs",src.slice(a,b)+";return API;")(fs,path,__dirname,[]);
const sleep=ms=>execSync(`sleep ${ms/1000}`);let calls=0,gap=210;
const get=q=>{for(let i=0;i<4;i++){calls++;let j;try{j=JSON.parse(execSync(`curl -sS -m 60 -H "x-apisports-key: ${KEY}" "${BASE}/${q}"`,{encoding:"utf8",maxBuffer:256<<20}));}catch(e){sleep(4000);continue;}
  const errs=j.errors&&(Array.isArray(j.errors)?j.errors:Object.values(j.errors));if(errs&&errs.length){if(!Array.isArray(j.errors)&&j.errors.rateLimit){gap=Math.max(gap,400);sleep(61000);continue;}throw new Error(JSON.stringify(j.errors).slice(0,200));}
  sleep(gap);return j;}throw new Error("svarar inte: "+q);};
const st=get("status").response||{},kvar=st.requests?+st.requests.limit_day-+st.requests.current:0;console.log("anrop i dag:",st.requests&&st.requests.current,"av",st.requests&&st.requests.limit_day);
const tak=Math.min(CAP,kvar-300);if(tak<50){console.log("för lite kvar i dag");process.exit(1);}
const lg={};for(const x of get("leagues").response||[]){const k=x.country.name+"|"+String(x.league.name).toLowerCase().replace(/\s+/g," ").trim();lg[k]={id:x.league.id,seasons:x.seasons||[]};}
const ix=JSON.parse(fs.readFileSync(path.join(__dirname,"..","site","archive","index.json"),"utf8")),only=(process.env.ZON_KODER||"").split(",").filter(Boolean);
const ut={},stat={ok:0,tom:0,utan:0,saknas:0,fel:0};
for(const [code,,sk] of ix){if(only.length&&!only.includes(code))continue;const ent=API.find(x=>x[4]===code);if(!ent||ent[3]==="CUP"){stat.saknas++;continue;}
  const key=Object.keys(lg).find(k=>k.startsWith(ent[2]+"|")&&ent[5].test(k.split("|")[1]));if(!key){stat.saknas++;continue;}
  const yr=+sk.slice(0,4),L=lg[key],sy=L.seasons.find(z=>+z.year===yr);if(!sy||!(sy.coverage&&sy.coverage.standings)){stat.utan++;continue;}
  if(calls>=tak){stat.slut=(stat.slut||0)+1;continue;}
  try{const r=get(`standings?league=${L.id}&season=${yr}`).response||[],gs=(r[0]&&r[0].league&&r[0].league.standings)||[];if(!gs.length){stat.tom++;continue;}
    stat.ok++;(ut[code]=ut[code]||{})[sk]=gs.map(g=>[(g[0]&&g[0].group)||"",g.map(x=>[x.rank,x.team.id,x.team.name,x.all.played,x.points,x.description||""])]);}catch(e){stat.fel++;console.log(code,sk,String(e.message).slice(0,120));}
  if((stat.ok+stat.tom)%200===0)fs.writeFileSync(UT,JSON.stringify(ut));}
fs.writeFileSync(UT,JSON.stringify(ut));console.log(JSON.stringify(stat),"anrop:",calls,"serier:",Object.keys(ut).length);
