// Firebase-projektets publika inställningar (Projektinställningar → Your apps → Web).
// Uppgifterna är publika; datan skyddas av reglerna i firebase/firestore.rules.
export default {
  apiKey: "AIzaSyAVmr2lHnq25McH0IZvhGVsg14pUy8yFPY",
  // inloggningens hjälpsida ligger på egna domänen (groundly.football/__/auth/, hämtas vid publicering), så att Google
  // visar "Fortsätt till groundly.football" och inloggningen fungerar i Safari. Kräver att adressen finns i Google Cloud:
  // OAuth-klienten "Web client" → https://groundly.football och https://groundly.football/__/auth/handler
  authDomain: "groundly.football",
  projectId: "groundly-d81f0",
  storageBucket: "groundly-d81f0.firebasestorage.app",
  messagingSenderId: "8335055376",
  appId: "1:8335055376:web:45c50b6219ed086bf4c895",

  // Spark-planen: ingen Firebase Storage, så bilduppladdning är avstängd.
  // Sätt till true efter byte till Blaze och när Storage är aktiverat.
  photos: false,

  // Logga in med Apple. Sätt till true när Apple är påslaget i Firebase-konsolen
  // (Authentication → Sign-in method → Apple; kräver Apple Developer-konto, se README).
  apple: false,

  // Påminnelser i telefonen (webbpush). Klistra in den publika nyckeln från Firebase-konsolen:
  // Projektinställningar → Cloud Messaging → Web Push certificates → Key pair. Tomt = påminnelserna döljs.
  vapidKey: "BEVy6PmUEjcS44fJRlyKy-t2t-9VwPhVY1gnag9c5vlMVkr9zOsP7dnE8hKgOQA4WnvFmoe_w-c4_UJxQeaxi0E",

  // Valfritt: adress till en egen AI-funktion. Tomt = AI-funktionerna döljs.
  aiEndpoint: ""
};
