/*
 * Countries and cities: the bundled GeoNames data (every place with 5,000+
 * people), local search over it, and an online search for smaller places.
 */
(function () {
  const TJ = (window.TJ = window.TJ || {});
  const CONTINENTS = window.TJ_CONTINENTS;
  const PARENT = window.TJ_COUNTRY_PARENT;

  const ALIASES = {
    US: ['usa', 'america', 'united states of america'],
    GB: ['uk', 'britain', 'great britain', 'england', 'scotland', 'wales', 'northern ireland'],
    NL: ['holland'],
    AE: ['uae', 'emirates'],
    CZ: ['czech republic'],
    MM: ['burma'],
    TR: ['turkiye'],
    CV: ['cape verde'],
    TL: ['east timor'],
    SZ: ['swaziland'],
    CI: ["cote d'ivoire"],
    KR: ['korea'],
    VA: ['holy see'],
    CD: ['democratic republic of the congo', 'zaire'],
    CG: ['republic of the congo'],
    MK: ['macedonia'],
  };

  function normalize(s) {
    return String(s)
      .toLowerCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[‘’`]/g, "'")
      .replace(/ł/g, 'l')
      .replace(/ø/g, 'o')
      .replace(/æ/g, 'ae')
      .replace(/œ/g, 'oe')
      .replace(/ß/g, 'ss')
      .replace(/đ/g, 'd')
      .replace(/ı/g, 'i')
      .replace(/\s+/g, ' ')
      .trim();
  }

  // Countries. `un` marks the 195 UN member and observer states, which are
  // what "% of the world" is measured against; the rest are territories.
  const countries = new Map();
  for (const [cc, name, continent, capital, area, onMap, un] of window.TJ_COUNTRIES) {
    countries.set(cc, {
      cc,
      name,
      continent,
      continentName: CONTINENTS[continent] || '',
      capital,
      area,
      onMap: !!onMap,
      un: !!un,
      keys: [normalize(name), ...(ALIASES[cc] || [])],
    });
  }
  const UN_TOTAL = [...countries.values()].filter((c) => c.un).length;
  const continentTotals = new Map();
  for (const c of countries.values()) {
    if (c.un) continentTotals.set(c.continent, (continentTotals.get(c.continent) || 0) + 1);
  }

  // Emoji flag from a two-letter code, e.g. FR -> regional indicators F + R.
  function flag(cc) {
    return /^[A-Z]{2}$/.test(cc) ? String.fromCodePoint(...[...cc].map((ch) => 0x1f1a5 + ch.charCodeAt(0))) : '';
  }

  // Cities, stored column-wise; rows are sorted by population, largest first.
  const regions = window.TJ_CITIES.regions;
  const lines = window.TJ_CITIES.rows.split('\n');
  const N = lines.length;
  const ids = new Array(N);
  const names = new Array(N);
  const asciiNames = new Array(N);
  const ccs = new Array(N);
  const regionIdx = new Uint16Array(N);
  const lat = new Float32Array(N);
  const lon = new Float32Array(N);
  const pop = new Uint32Array(N);
  const capital = new Uint8Array(N);
  const byId = new Map();
  const byCountry = new Map();

  for (let i = 0; i < N; i++) {
    const p = lines[i].split('|');
    ids[i] = p[0];
    names[i] = p[1];
    asciiNames[i] = p[2] ? p[2].toLowerCase() : '';
    ccs[i] = p[3];
    regionIdx[i] = +p[4];
    lat[i] = +p[5];
    lon[i] = +p[6];
    pop[i] = +p[7];
    capital[i] = p[8] === '1' ? 1 : 0;
    byId.set(p[0], i);
    let list = byCountry.get(p[3]);
    if (!list) byCountry.set(p[3], (list = []));
    list.push(i);
  }
  window.TJ_CITIES = null;

  // The few cities per country that the map shows when you zoom in: the
  // capital and the largest ones. `rank` is the position within the country.
  const bigCities = [];
  for (const list of byCountry.values()) {
    let rank = 0;
    for (const i of list) {
      if (rank >= 10) break;
      if (rank < 3 || pop[i] >= 100000 || capital[i]) bigCities.push({ i, rank: capital[i] ? 0 : rank });
      rank++;
    }
  }
  bigCities.sort((a, b) => pop[b.i] - pop[a.i]);

  let keys = null;
  function ensureKeys() {
    if (keys) return;
    keys = new Array(N);
    for (let i = 0; i < N; i++) keys[i] = normalize(names[i]);
  }
  // Build the search keys when the browser is idle so the first search is instant.
  (window.requestIdleCallback || setTimeout)(ensureKeys);

  function city(i) {
    return {
      id: ids[i],
      name: names[i],
      region: regions[regionIdx[i]] || '',
      cc: ccs[i],
      lat: lat[i],
      lon: lon[i],
      pop: pop[i],
      capital: !!capital[i],
    };
  }

  // Exact > starts with > a later word starts with; bigger places rank higher.
  function matchTier(key, q) {
    if (key === q) return 3;
    if (key.startsWith(q)) return 2;
    if (key.includes(' ' + q) || key.includes('-' + q)) return 1;
    return 0;
  }

  function searchCities(query, { cc = null, limit = 8 } = {}) {
    const q = normalize(query);
    if (!q) return [];
    ensureKeys();
    const hits = [];
    const scan = (i) => {
      const tier = Math.max(matchTier(keys[i], q), asciiNames[i] ? matchTier(asciiNames[i], q) : 0);
      if (tier) hits.push({ i, score: tier * 1.2 + Math.log10(pop[i] + 10) });
    };
    if (cc) (byCountry.get(cc) || []).forEach(scan);
    else for (let i = 0; i < N && hits.length < 400; i++) scan(i);
    hits.sort((a, b) => b.score - a.score);
    return hits.slice(0, limit).map((h) => city(h.i));
  }

  function searchCountries(query, limit = 3) {
    const q = normalize(query);
    if (!q) return [];
    const hits = [];
    for (const c of countries.values()) {
      const tier = Math.max(...c.keys.map((k) => matchTier(k, q)));
      if (tier) hits.push({ c, score: tier * 10 + Math.log10(c.area + 10) });
    }
    hits.sort((a, b) => b.score - a.score);
    return hits.slice(0, limit).map((h) => h.c);
  }

  // Open-Meteo's geocoder is built on GeoNames, so ids match the bundled data.
  async function searchOnline(query, { cc = null, signal } = {}) {
    const url = new URL('https://geocoding-api.open-meteo.com/v1/search');
    url.searchParams.set('name', query.trim());
    url.searchParams.set('count', '20');
    url.searchParams.set('language', 'en');
    url.searchParams.set('format', 'json');
    if (cc) url.searchParams.set('countryCode', cc);
    const res = await fetch(url, { signal });
    if (!res.ok) throw new Error(`Place search returned ${res.status}`);
    const data = await res.json();
    return (data.results || [])
      .filter((r) => /^PPL/.test(r.feature_code || '') && r.country_code)
      .map((r) => ({
        id: String(r.id),
        name: r.name,
        region: r.admin1 || '',
        cc: PARENT[r.country_code] || r.country_code,
        lat: r.latitude,
        lon: r.longitude,
        pop: r.population || 0,
      }))
      .filter((c) => countries.has(c.cc) && (!cc || c.cc === cc));
  }

  TJ.places = {
    normalize,
    countries,
    country: (cc) => countries.get(cc) || null,
    countryName: (cc) => countries.get(cc)?.name || cc,
    continents: CONTINENTS,
    continentTotal: (code) => continentTotals.get(code) || 0,
    worldTotal: UN_TOTAL,
    flag,

    cityCount: N,
    cityIds: ids,
    cityCC: ccs,
    cityPop: pop,
    cityLat: lat,
    cityLon: lon,
    cityName: (i) => names[i],
    city,
    cityById: (id) => (byId.has(id) ? city(byId.get(id)) : null),
    bigCities,

    searchCities,
    searchCountries,
    searchOnline,
  };
})();
