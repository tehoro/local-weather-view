// A short English zone name depends on the locale as well as the instant.
// As in Weather Explorer, try several locales before falling back. Match the
// named season, never infer a zone from its offset or the viewer's device.
const localAbbreviations = {
  "Mountain Standard Time": "MST",
  "Mountain Daylight Time": "MDT",
  "Pacific Standard Time": "PST",
  "Pacific Daylight Time": "PDT",
  "Central Standard Time": "CST",
  "Central Daylight Time": "CDT",
  "Eastern Standard Time": "EST",
  "Eastern Daylight Time": "EDT",
  "New Zealand Standard Time": "NZST",
  "New Zealand Daylight Time": "NZDT",
  "Central European Standard Time": "CET",
  "Central European Summer Time": "CEST",
  "Western European Standard Time": "WET",
  "Western European Summer Time": "WEST",
  "Eastern European Standard Time": "EET",
  "Eastern European Summer Time": "EEST",
  "Greenwich Mean Time": "GMT",
  "British Summer Time": "BST",
  "Coordinated Universal Time": "UTC",
  "Japan Standard Time": "JST",
  "Korean Standard Time": "KST",
  "Singapore Standard Time": "SGT",
  "India Standard Time": "IST",
  "Nepal Time": "NPT",
  "China Standard Time": "CST",
  "Hong Kong Standard Time": "HKT",
  "Taipei Standard Time": "CST",
  "Philippine Standard Time": "PHT",
  "Malaysia Time": "MYT",
  "Indochina Time": "ICT",
  "Western Indonesia Time": "WIB",
  "Central Indonesia Time": "WITA",
  "Eastern Indonesia Time": "WIT",
  "Gulf Standard Time": "GST",
  "Pakistan Standard Time": "PKT",
  "Bangladesh Standard Time": "BST",
  "Moscow Standard Time": "MSK",
  "Türkiye Standard Time": "TRT",
  "Turkey Time": "TRT",
  "East Africa Time": "EAT",
  "West Africa Standard Time": "WAT",
  "Brasilia Standard Time": "BRT",
  "Brasilia Summer Time": "BRST",
  "Argentina Standard Time": "ART",
  "Peru Standard Time": "PET",
  "Chile Standard Time": "CLT",
  "Chile Summer Time": "CLST",
  "Israel Standard Time": "IST",
  "Israel Daylight Time": "IDT",
  "Taiwan Standard Time": "CST",
  "Arabian Standard Time": "AST",
  "Azores Standard Time": "AZOT",
  "Azores Summer Time": "AZOST",
  "Colombia Standard Time": "COT",
  "Venezuela Time": "VET",
  "Amazon Standard Time": "AMT",
  "Bolivia Time": "BOT",
  "Ecuador Time": "ECT",
  "Uruguay Standard Time": "UYT",
  "Cuba Standard Time": "CST",
  "Cuba Daylight Time": "CDT",
  "Norfolk Island Standard Time": "NFT",
  "Norfolk Island Daylight Time": "NFDT",
  "Tonga Standard Time": "TOT",
  "Samoa Standard Time": "WST",
  "American Samoa Standard Time": "SST",
  "Cook Islands Standard Time": "CKT",
  "New Caledonia Standard Time": "NCT",
  "Papua New Guinea Time": "PGT",
  "Vanuatu Standard Time": "VUT",
  "Solomon Islands Time": "SBT",
  "Fiji Standard Time": "FJT",
  "Tahiti Time": "TAHT",
};

export function localClock(timeZone, locale = "en-GB") {
  const time = new Intl.DateTimeFormat(locale, {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
  });
  const date = new Intl.DateTimeFormat(locale, {
    timeZone,
    weekday: "short",
    day: "numeric",
    month: "short",
  });
  const names = new Map();
  const long = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    timeZoneName: "long",
  });
  const part = (fmt, instant) =>
    fmt.formatToParts(instant).find((p) => p.type === "timeZoneName").value;
  function zoneAt(t) {
    const instant = new Date(t);
    const full = part(long, instant);
    if (names.has(full)) return names.get(full);
    let name = localAbbreviations[full];
    if (!name) {
      for (const lang of [
        "en-GB",
        "en-US",
        "en-NZ",
        "en-AU",
        "en-CA",
        "en-IE",
        "en-IN",
        "en-ZA",
      ]) {
        const short = part(
          new Intl.DateTimeFormat(lang, { timeZone, timeZoneName: "short" }),
          instant,
        );
        if (/^[A-Z]{2,6}$/.test(short)) {
          name = short;
          break;
        }
      }
    }
    // Use the actual civil name if no conventional abbreviation is available.
    // Fixed-offset ocean zones have no local civil name.
    if (!name && /^GMT[+−-]/.test(full) && !timeZone.startsWith("Etc/")) {
      const generic = part(
        new Intl.DateTimeFormat("en-GB", {
          timeZone,
          timeZoneName: "longGeneric",
        }),
        instant,
      );
      if (!/^GMT[+−-]/.test(generic)) name = generic;
    }
    name ||= full.replace(/^GMT([+−-])0?(\d+)(:00)?$/, "UTC$1$2");
    names.set(full, name);
    return name;
  }
  const formatTime = (t) => time.format(new Date(t));
  const option = (t) =>
    date.format(new Date(t)) + ", " + formatTime(t) + " " + zoneAt(t);
  return { formatTime, zoneAt, option };
}
