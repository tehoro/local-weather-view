// Selected RGB surveys from https://api.openaerialmap.org/meta
// Open Imagery Network contributors, CC BY 4.0. Use the CORS-enabled target of the tile redirects.
import ea from "./ea-index.js";
const surveys = [
  // Nendrum Monastic Site. Strangford · Centre for GIS and Geomatics Queens University Belfast
  [
    -5.650724,
    54.496746,
    -5.64522,
    54.499723,
    "5b0fa9322b6a08001185f20b/0/5b0fa9322b6a08001185f20c",
  ],
  // NEWRY CITY CORE. UAV SURVEY 2018. · www.opendatani.gov.uk
  [
    -6.345376,
    54.169331,
    -6.331411,
    54.181161,
    "5c8928cc225fc20007ab4e2f/0/5c8928cc225fc20007ab4e30",
  ],
  // CaiDafydd 29,08,24 · WebODM
  [
    -4.489097,
    53.27333,
    -4.465635,
    53.285359,
    "677e6bce3eeea90001cadfc8/0/677e6bce3eeea90001cadfc9",
  ],
  // Comber Estuary  · conor graham
  [
    -5.731877,
    54.542436,
    -5.724135,
    54.546112,
    "5c7e6e18f823900006d5f96f/0/5c7e6e18f823900006d5f970",
  ],
  // Abberfraw · WebODM
  [
    -4.461619,
    53.192787,
    -4.437127,
    53.202464,
    "677d2e803eeea90001cadf4e/0/677d2e803eeea90001cadf4f",
  ],
  // Suardal Forrest · John Watt
  [
    -5.977505,
    57.211035,
    -5.941107,
    57.228055,
    "68d3f0af9b87c9c2af15c41c/0/68d3f0af9b87c9c2af15c41d",
  ],
  // Dunseverick Ortho Cropped · David Craig
  [
    -6.450407,
    55.237601,
    -6.447323,
    55.239468,
    "61a61a9fca228100065cb992/0/61a61a9fca228100065cb993",
  ],
  // Tarradale and Gilchrist · Andy's Aerial Archaeology
  [
    -4.449203,
    57.501176,
    -4.409235,
    57.514284,
    "6638a73f6049ef00013b83bb/0/6638a73f6049ef00013b83bc",
  ],
  // Hay-on-Wye Summer 2026 · OSM
  [
    -3.143856,
    52.069092,
    -3.120588,
    52.078344,
    "6a70d144c02c01b6a7de1666/0/6a70d144c02c01b6a7de1667",
  ],
  // Oakpark_Full · NCG Maynooth
  [
    -6.933083,
    52.850612,
    -6.898324,
    52.870978,
    "60f698b642311e0006681a53/0/60f698b642311e0006681a54",
  ],
];
const mercator = (lat) =>
  0.5 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / (2 * Math.PI);
const flights = surveys.map(([w, s, e, n, id]) => ({
  left: w / 360 + 0.5,
  top: mercator(n),
  right: e / 360 + 0.5,
  bottom: mercator(s),
  id,
}));

// Check only the coarse tile keys around the camera, including the
// look-ahead margin. No network lookup outside known coverage.
export function nearIslandSurvey(x, y, margin) {
  if (!(x > 0.46 && x < 0.51 && y > 0.28 && y < 0.35)) return false;
  if (
    flights.some(
      (f) =>
        x >= f.left - margin &&
        x <= f.right + margin &&
        y >= f.top - margin &&
        y <= f.bottom + margin,
    )
  )
    return true;
  const n = 2 ** 15;
  for (let i = Math.floor((x - margin) * n); i <= (x + margin) * n; i++)
    for (let j = Math.floor((y - margin) * n); j <= (y + margin) * n; j++)
      if (ea[`15-${i}-${j}`]) return true;
  return false;
}

export function surveyTile(z, x, y) {
  if (z < 15 || z > 17) return;
  const key = [z, x, y].join("-");
  if (ea[key])
    return { source: "EA" + ea[key], url: "./ea-v1/" + key + ".webp" };
  const n = 2 ** z;
  const flight = flights.find(
    (f) =>
      f.left * n < x + 1 &&
      f.right * n > x &&
      f.top * n < y + 1 &&
      f.bottom * n > y,
  );
  if (!flight) return;
  const url =
    "https://oin-hotosm-temp.s3.us-east-1.amazonaws.com/" + flight.id + ".tif";
  return {
    source: "OAM",
    url: `https://titiler.hotosm.org/cog/tiles/WebMercatorQuad/${z}/${x}/${y}@1x.webp?url=${url}`,
  };
}
