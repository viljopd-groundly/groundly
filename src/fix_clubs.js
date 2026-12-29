// Rättningar av arena, ort och antal platser: klubbens id -> [arena, ort, platser]. Läggs på sist i src/clubs.js, så att de står kvar när listorna hämtas på nytt.
// (Filen får inte heta clubs…: tools/update-leagues.js läser alla src/clubs*.js som klubblistor.)
// Mest arenor som delas av två klubbar men som källan hade under två namn, på två orter eller med olika antal platser (granskat 2026-12-29).
// Orten är där arenan ligger, för det är dit man ska resa: Sassuolo spelar i Reggio Emilia.
module.exports = {
  sas: ["Mapei Stadium", "Reggio Emilia", 21525], "it-reggiana": ["Mapei Stadium", "Reggio Emilia", 21525],
  "usw-njnygotham": ["Sports Illustrated Stadium (Harrison)", "New York", 25000], "usw-utahroyals": ["America First Field (Sandy)", "Salt Lake City", 20213],
  "bew-ohleuvendam": ["Den Dreef", "Leuven", 10000], "be3-oudheverleel": ["Den Dreef", "Leuven", 10000],
  "no4-vikingii": ["Lyse Arena", "Stavanger", 15900], "no4-ranheimii": ["EXTRA Arena", "Trondheim", 3000], "no-lrenskogif": ["Strømmen Stadion", "Lillestrøm", 2000],
  pk35: ["Markku.fi Areena", "Helsingfors", 2700], vps: ["Lemonsoft Stadion", "Vasa", 6009], vifkw: ["Lemonsoft Stadion", "Vasa", 6009],
  "ptw-benficadam": ["Benfica Campus", "Seixal", 2644], "ptw-torreensedam": ["Estádio Manuel Marques", "Torres Vedras", 2431], "ptw-sportingcpda": ["Estádio Aurélio Pereira", "Alcochete", 1180],
  "pl3-resoviarzesz": ["Stadion Stali", "Rzeszów", 11547], "lt2-zalgirisii": ["LFF stadionas", "Vilnius", 5067], "lt-trakai": ["LFF stadionas", "Vilnius", 5067],
  "sm-cosmos": ["San Marino Stadium", "Serravalle", 6664], "sm-juvenesdogan": ["San Marino Stadium", "Serravalle", 6664],
  "tr2-fatihkaragum": ["Atatürk Olympic Stadium", "Istanbul", 74753], "tn-africain": ["Stade olympique Hammadi-Agrebi", "Tunis", 65000], "nt-tn": ["Stade olympique Hammadi-Agrebi", "Tunis", 65000],
  lclw: ["Hayes Lane", "London", 6100], cryw: ["Gander Green Lane", "London", 5013], whuw: ["Victoria Road", "London", 6078],
  "fj-nasinu": ["HFC Bank Stadium", "Suva", 10000], "at2-liefering": ["Red Bull Arena", "Salzburg", 30188], "nlw-ajaxdam": ["Sportpark De Toekomst", "Amsterdam", 5000],
  "it4-fiorenzuola": ["Velodromo Attilio Pavesi", "Fiorenzuola d'Arda", 4000], // hette Stadio Comunale i källan, som arenan i Palazzolo sull'Oglio
};
