// Klubbarnas officiella webbplatser. Källa: klubbens Wikipedia-artikel (infobox/officiell webbplats), hämtad okt 2026.
const MORE=require("./web_more.json");
const WEB=Object.assign({
"aik":"www.aikfotboll.se","ifkg":"ifkgoteborg.se","sir":"www.siriusfotboll.se","elf":"www.elfsborg.se","vsk":"www.vskfotboll.nu","mjä":"maif.se","ois":"fotboll.ois.se","gais":"www.gais.se","mff":"www.mff.se","häc":"bkhacken.se","hbk":"www.hbk.se","ham":"www.hammarbyfotboll.se","deg":"degerforsif.se","kff":"www.kalmarff.se","dif":"www.dif.se","bp":"ifbp.se",
"fff":"falkenbergsff.se","gif":"www.gifsundsvall.se","hif":"www.hif.se","ifkn":"www.ifknorrkoping.se","ifkv":"ifkvarnamo.se","bra":"ikbrage.se","odd":"www.oddevold.se","lbois":"landskronabois.se","lsk":"lsk.se","nor":"www.norrbyif.se","san":"www.sandvikensiffotboll.se","vbois":"www.boisfc.nu","ösk":"oskfotboll.se","öst":"www.ostersif.se","öfk":"ostersundsfk.se",
"jsö":"jonkopingssodra.se","tff":"www.trelleborgsff.se","de5-mecklenburgs":"fcm-schwerin.de","de5-ankerwismar":"www.fc-anker.de","de5-victoriahamb":"sc-victoria.de","de5-hansarostock":"www.fch.de","utb":"www.utsiktensbk.se","hff":"www.husqvarnaff.se"
},MORE,require("./overrides.js").web); // sist: rättningar som är godkända i appen
// damlag och andralag utan egen webbplats får huvudklubbens
{const C=require("./clubs.js"),by={};for(const r of C)if(WEB[r[0]])by[r[1]+"|"+r[3]]=WEB[r[0]];
  for(const r of C){if(WEB[r[0]]||/landslag/i.test(r[6]||""))continue;const bas=r[1].replace(/ \(dam\)/,"").replace(/ II$/,"");if(bas!==r[1]&&by[bas+"|"+r[3]])WEB[r[0]]=by[bas+"|"+r[3]];}}
module.exports=WEB;
