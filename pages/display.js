// Adapted from tehoro/weather-explorer-web site/units.js (Neil Gordon, MIT).
// Preferences are local to this origin.
window.Units = (() => {
  const KEY = "weather-explorer-units";

  const ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

  // Time zones of the places that use °F, mph or inches. The region comes from the time zone, not
  // the language: many people elsewhere keep "English (US)", and Safari reports only the language.
  const IMPERIAL_ZONES = {
    US: /^(America\/(New_York|Detroit|Chicago|Denver|Phoenix|Boise|Los_Angeles|Anchorage|Juneau|Sitka|Metlakatla|Yakutat|Nome|Adak|Menominee|Indiana\/\w+|Kentucky\/\w+|North_Dakota\/\w+)|Pacific\/Honolulu|US\/\w+)$/,
    PR: /^America\/Puerto_Rico$/,
    VI: /^America\/St_Thomas$/,
    GU: /^Pacific\/Guam$/,
    MP: /^Pacific\/Saipan$/,
    AS: /^Pacific\/Pago_Pago$/,
    UM: /^Pacific\/(Midway|Wake)$/,
    BS: /^America\/Nassau$/,
    BZ: /^America\/Belize$/,
    KY: /^America\/Cayman$/,
    PW: /^Pacific\/Palau$/,
    FM: /^Pacific\/(Chuuk|Pohnpei|Kosrae)$/,
    MH: /^Pacific\/(Majuro|Kwajalein)$/,
    GB: /^(Europe\/London|GB)$/,
    IM: /^Europe\/Isle_of_Man$/,
    JE: /^Europe\/Jersey$/,
    GG: /^Europe\/Guernsey$/,
    LR: /^Africa\/Monrovia$/,
    MM: /^Asia\/(Yangon|Rangoon)$/,
  };

  function region() {
    for (const [r, re] of Object.entries(IMPERIAL_ZONES))
      if (re.test(ZONE)) return r;
    if (!/^(UTC|Etc\/|GMT)/.test(ZONE)) return "metric"; // a real zone elsewhere: °C, km/h, mm
    // No usable time zone (some privacy settings report UTC): fall back to the language.
    for (const tag of navigator.languages?.length
      ? navigator.languages
      : [navigator.language || "en-GB"]) {
      try {
        const r = new Intl.Locale(tag).maximize().region;
        if (r) return r;
      } catch {
        /* try the next one */
      }
    }
    return "GB";
  }

  // Countries that use Fahrenheit, miles per hour or inches of rain for weather.
  const F_REGIONS = new Set([
    "US",
    "PR",
    "GU",
    "VI",
    "AS",
    "MP",
    "UM",
    "BS",
    "BZ",
    "KY",
    "PW",
    "LR",
    "FM",
    "MH",
  ]);
  const MPH_REGIONS = new Set([
    "US",
    "PR",
    "GU",
    "VI",
    "AS",
    "MP",
    "UM",
    "GB",
    "IM",
    "JE",
    "GG",
    "LR",
    "MM",
  ]);
  const IN_REGIONS = new Set([
    "US",
    "PR",
    "GU",
    "VI",
    "AS",
    "MP",
    "UM",
    "LR",
    "MM",
  ]);

  const R = region();
  const DEVICE = {
    temperature: F_REGIONS.has(R) ? "F" : "C",
    height: MPH_REGIONS.has(R) ? "ft" : "m",
    wind: MPH_REGIONS.has(R) ? "mph" : "kmh",
    rain: IN_REGIONS.has(R) ? "in" : "mm",
  };

  const CHOICES = {
    temperature: [
      ["C", "°C"],
      ["F", "°F"],
    ],
    height: [["m", "metres"], ["ft", "feet"]],
    wind: [
      ["kmh", "km/h"],
      ["mph", "mph"],
      ["ms", "m/s"],
      ["kn", "knots"],
    ],
    rain: [
      ["mm", "mm"],
      ["in", "inches"],
    ],
  };

  let saved = {};
  try {
    saved = JSON.parse(localStorage.getItem(KEY) || "{}") || {};
  } catch {
    saved = {};
  }

  function choice(kind) {
    return saved[kind] || "auto";
  }
  function setChoice(kind, value) {
    saved = { ...saved, [kind]: value };
    try {
      localStorage.setItem(KEY, JSON.stringify(saved));
    } catch {
      /* not kept, still applied */
    }
  }
  function eff(kind) {
    const c = choice(kind);
    return c === "auto" ? DEVICE[kind] : c;
  }

  const WIND = {
    kmh: [3.6, "km/h"],
    mph: [2.236936, "mph"],
    ms: [1, "m/s"],
    kn: [1.943844, "kn"],
  };

  /** Display unit for a data unit. */
  function unit(u) {
    if (u === "m") return eff("height");
    if (u === "m/s") return WIND[eff("wind")][1];
    if (u === "°C") return eff("temperature") === "F" ? "°F" : "°C";
    if (u === "mm/h") return eff("rain") === "in" ? "in/h" : "mm/h";
    if (u === "mm") return eff("rain") === "in" ? "in" : "mm";
    return u;
  }

  /** A value in a data unit, converted to the display unit. */
  function convert(v, u) {
    if (u === "m") return eff("height") === "ft" ? v / 0.3048 : v;
    if (u === "m/s") return v * WIND[eff("wind")][0];
    if (u === "°C") return eff("temperature") === "F" ? (v * 9) / 5 + 32 : v;
    if (u === "mm/h" || u === "mm") return eff("rain") === "in" ? v / 25.4 : v;
    return v;
  }

  return { choice, setChoice, unit, convert, CHOICES, DEVICE };
})();
