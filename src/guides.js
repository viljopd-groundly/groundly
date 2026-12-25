// Reseguider: site/guide/<slug>/ och översikten site/guide/. Byggs av scripts/build-guides.js (från build-pages.js).
// draft:true = sidan byggs på sin adress för granskning, men med noindex, utanför sitemap och utan länkar från andra sidor.
// Matcher, helgtips och klubbar hämtas ur appens data vid varje publicering. Siluetten ligger i src/guidebild/<slug>.svg.
module.exports = [{
  slug: "hamburg", draft: true, city: "Hamburg", country: "Tyskland", updated: "2026-12-25",
  title: "Fotbollsresa till Hamburg: HSV, St. Pauli och mindre arenor",
  desc: "Guide till en fotbollshelg i Hamburg: resväg till Volksparkstadion och Millerntor, biljetter, mindre arenor och helger med flera matcher.",
  lead: "Två stora klubbar som är varandras motsatser. Båda arenorna når du lätt med tunnelbana eller pendeltåg.",
  main: { hsv: 3, stp: 3, hsvw: 2 },          // klubbar som helgtipsen byggs kring (vikt)
  small: ["a93", "de5-victoriahamb", "eintr", "eimsb", "de5-hebc"], // mindre klubbar, vikt 1
  // avspark som klubben har bekräftat men källan inte hunnit få: "hemma|borta|källans tid" → rätt tid. Slutar gälla när källan ändras.
  ko: { "stp|ksv|2027-01-31T12:30:00.000Z": "2027-01-30T19:30:00.000Z" }, // fcstpauli.com 2026-12-22
  smallShow: ["a93", "de5-victoriahamb", "eintr"],
  smallNote: { a93: "Klassisk gammal arena i Oberliga Hamburg.", "de5-victoriahamb": "Också Oberliga, med plats för omkring 5 000.", eintr: "Regionalliga, strax norr om stan." },
  arenas: [{
    club: "hsv", name: "Volksparkstadion",
    text: ["HSV:s arena tar 57 000 åskådare och ligger vid Altonaer Volkspark, en bit utanför centrum.",
      "Köp bara via klubben. Biljetter från Viagogo och liknande sajter är ogiltiga och släpps inte in."],
    tickets: ["Biljetter hos HSV", "https://www.hsv.de/en/tickets/single-tickets/ticket-information"],
    route: [["Hamburg Hauptbahnhof", "Pendeltåg S3 eller S5", "line"], ["Stellingen", "Ungefär 15 minuter till fots, eller gratis buss från två timmar före avspark", "walk"], ["Arenan", "", "end"]],
    fare: ["Kollektivtrafiken ingår", "i matchbiljetten, både dit och hem på matchdagen."],
  }, {
    club: "stp", name: "Millerntor",
    text: ["FC St. Pauli spelar mitt i stan, ett stenkast från Reeperbahn. Arenan tar 29 546 åskådare.",
      "Biljetterna är svåra att få. De säljs i första hand till medlemmar som har varit med i minst tre månader, högst två var, och oftast planeras ingen försäljning till andra. Tänk ut resan i god tid, eller välj HSV eller en mindre arena.",
      "Köp inte via Viagogo eller Kleinanzeigen. Klubben spärrar de biljetterna och du blir inte insläppt."],
    tickets: ["Biljetter hos FC St. Pauli", "https://www.fcstpauli.com/"],
    route: [["Hamburg Hauptbahnhof", "Tunnelbana U3 mot Barmbek, ungefär 9 minuter", "line"], ["St. Pauli", "Ungefär 3 minuter till fots. Bortafans går av vid Feldstraße i stället.", "walk"], ["Arenan", "", "end"]],
    fare: ["Kollektivtrafiken ingår inte", "i matchbiljetten. Köp en egen resebiljett före resan."],
  }],
  quote: { h: "Jag var där", t: "Inramningen på Millerntor är fantastisk. Hells Bells med AC/DC dånar ur högtalarna när lagen går in, och de klassiska dödskalleflaggorna vajar över läktaren. Det här måste du uppleva på plats!", by: "Martin, på Millerntor", m: "FC St. Pauli – Karlsruher SC 1–1, 28 maj 2023" },
}];
