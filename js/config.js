// Site settings. Set CONTACT_ENDPOINT to a server address to turn on the contact form (see README).
window.RS = window.RS || {};
RS.config = {
  CONTACT_ENDPOINT: "",
  SMT_ENDPOINT: "", // Use the reviewed email flow until the private intake service is connected.
  // Short zone names and chart colours (checked for colour-blind readers). Zones belong to the one market we hold data for, ERCOT.
  zoneShort: { LZ_NORTH: ["North", "#2f78b0"], LZ_HOUSTON: ["Houston", "#b8860b"], LZ_SOUTH: ["South", "#7a4fb5"], LZ_WEST: ["West", "#1b9a72"] },
  contact: { name: "Eric Rothschild", company: "Red Shield Consulting", phone: "512-791-4283", email: "eric@redshieldenergyservices.com" },
  zones: { LZ_NORTH: "North (Dallas–Fort Worth area)", LZ_HOUSTON: "Houston", LZ_SOUTH: "South (Austin, San Antonio, Corpus Christi, the Valley)", LZ_WEST: "West (Midland–Odessa, Abilene, San Angelo)" },
};
