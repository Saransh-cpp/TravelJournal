/*
 * Journal data, kept in this browser's localStorage.
 *
 * Shape (version 2):
 *   countries: { [cc]: { visited?: time, want?: time } }   marks set by hand
 *   cities:    { [id]: { id, name, region, cc, lat, lon, status, addedAt } }
 *              status is 'visited' or 'want'
 *
 * A country's status is worked out from both:
 *   visited  marked visited by hand, or has a visited city
 *   want     otherwise, marked "want to visit" by hand or has a want-to-visit city
 *
 * City ids are GeoNames ids, shared by the bundled data and the online search,
 * so the same place is never stored twice. Version 1 data (everything visited)
 * is migrated on load and on import.
 */
(function () {
  const TJ = (window.TJ = window.TJ || {});
  const KEY = 'travel-journal:v2';
  const OLD_KEY = 'travel-journal:v1';
  const CC = /^[A-Z]{2}$/;
  const STATUSES = new Set(['visited', 'want']);
  const listeners = new Set();
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

  let state = read();
  let derived = derive();

  function empty() {
    return { version: 2, countries: {}, cities: {} };
  }

  function read() {
    try {
      const raw = localStorage.getItem(KEY) ?? localStorage.getItem(OLD_KEY);
      return raw ? sanitize(JSON.parse(raw)) : empty();
    } catch (err) {
      console.warn('Travel journal: stored data could not be read.', err);
      return empty();
    }
  }

  function cleanCity(id, c, fallbackStatus = 'visited') {
    if (!c || typeof c.name !== 'string' || !CC.test(c.cc)) return null;
    const lat = Number(c.lat);
    const lon = Number(c.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
    return {
      id: String(id),
      name: c.name,
      region: typeof c.region === 'string' ? c.region : '',
      cc: c.cc,
      lat,
      lon,
      status: STATUSES.has(c.status) ? c.status : fallbackStatus,
      addedAt: Number(c.addedAt) || Date.now(),
    };
  }

  // Accepts version 1 (no statuses: everything was visited) and version 2.
  function sanitize(s) {
    const out = empty();
    if (!s || typeof s !== 'object') return out;
    const v1 = s.version !== 2;
    for (const [cc, v] of Object.entries(s.countries || {})) {
      if (!CC.test(cc) || !v) continue;
      if (v1) out.countries[cc] = { visited: Number(v.addedAt) || Date.now() };
      else {
        const mark = {};
        if (v.visited) mark.visited = Number(v.visited) || Date.now();
        else if (v.want) mark.want = Number(v.want) || Date.now();
        if (mark.visited || mark.want) out.countries[cc] = mark;
      }
    }
    for (const [id, c] of Object.entries(s.cities || {})) {
      const city = cleanCity(id, c, 'visited');
      if (city) out.cities[city.id] = city;
    }
    return out;
  }

  function derive() {
    const counts = { visited: new Map(), want: new Map() };
    for (const c of Object.values(state.cities)) {
      const m = counts[c.status];
      m.set(c.cc, (m.get(c.cc) || 0) + 1);
    }
    const visited = new Set(counts.visited.keys());
    for (const [cc, mark] of Object.entries(state.countries)) if (mark.visited) visited.add(cc);
    const want = new Set();
    for (const cc of counts.want.keys()) if (!visited.has(cc)) want.add(cc);
    for (const [cc, mark] of Object.entries(state.countries)) if (mark.want && !visited.has(cc)) want.add(cc);
    return { counts, visited, want };
  }

  function commit() {
    derived = derive();
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch (err) {
      console.error(err);
      TJ.toast?.('Could not save. Browser storage is full or turned off.');
    }
    listeners.forEach((fn) => fn());
  }

  // Keep several open tabs in step.
  window.addEventListener('storage', (e) => {
    if (e.key !== KEY) return;
    state = read();
    derived = derive();
    listeners.forEach((fn) => fn());
  });

  const byName = (a, b) => a.name.localeCompare(b.name);

  TJ.store = {
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },

    // Cities

    city: (id) => state.cities[id] || null,
    cityStatus: (id) => (has(state.cities, id) ? state.cities[id].status : null),
    hasCity: (id) => has(state.cities, id) && state.cities[id].status === 'visited',
    cities: (status) => Object.values(state.cities).filter((c) => !status || c.status === status),
    citiesIn: (cc, status) =>
      Object.values(state.cities)
        .filter((c) => c.cc === cc && (!status || c.status === status))
        .sort(byName),
    cityCount(cc, status = 'visited') {
      if (cc) return derived.counts[status].get(cc) || 0;
      let n = 0;
      for (const v of derived.counts[status].values()) n += v;
      return n;
    },

    // Sets a city's status ('visited', 'want' or null to remove it).
    // Returns the previous record, for Undo, or undefined if nothing changed.
    setCityStatus(c, status) {
      const prev = c && has(state.cities, c.id) ? { ...state.cities[c.id] } : null;
      if ((prev?.status || null) === status) return undefined;
      if (!status) {
        delete state.cities[c.id];
      } else {
        const city = cleanCity(c.id, { ...c, status });
        if (!city) return undefined;
        if (prev) city.addedAt = prev.addedAt;
        state.cities[city.id] = city;
      }
      commit();
      return prev;
    },
    // Puts a city back exactly as it was, or removes it when `prev` is null.
    restoreCity(id, prev) {
      if (prev) state.cities[id] = { ...prev };
      else delete state.cities[id];
      commit();
    },

    // Countries

    countryStatus: (cc) => (derived.visited.has(cc) ? 'visited' : derived.want.has(cc) ? 'want' : null),
    isVisited: (cc) => derived.visited.has(cc),
    isWant: (cc) => derived.want.has(cc),
    mark: (cc) => state.countries[cc] || {},
    visitedCountries: () => [...derived.visited],
    wantCountries: () => [...derived.want],
    // Sets a country's status by hand: 'visited', 'want' or null. Its cities
    // follow so the map never contradicts itself:
    //   null      removes the country and all its cities
    //   'want'    turns its visited cities into want-to-visit cities
    //   'visited' leaves its cities as they are
    // Returns { snapshot, changed }: pass `snapshot` to restoreCountry to undo;
    // `changed` counts the cities removed or moved.
    setCountryStatus(cc, status) {
      if (!CC.test(cc)) return null;
      const snapshot = {
        cc,
        mark: has(state.countries, cc) ? { ...state.countries[cc] } : null,
        cities: Object.values(state.cities).filter((c) => c.cc === cc).map((c) => ({ ...c })),
      };
      const now = Date.now();
      let changed = 0;
      if (status === 'visited') {
        state.countries[cc] = { visited: now };
      } else if (status === 'want') {
        state.countries[cc] = { want: now };
        for (const c of Object.values(state.cities)) {
          if (c.cc === cc && c.status === 'visited') {
            c.status = 'want';
            changed++;
          }
        }
      } else {
        delete state.countries[cc];
        for (const [id, c] of Object.entries(state.cities)) {
          if (c.cc === cc) {
            delete state.cities[id];
            changed++;
          }
        }
      }
      commit();
      return { snapshot, changed };
    },
    // Puts a country and its cities back exactly as they were.
    restoreCountry(snapshot) {
      const { cc } = snapshot;
      if (snapshot.mark) state.countries[cc] = { ...snapshot.mark };
      else delete state.countries[cc];
      for (const [id, c] of Object.entries(state.cities)) if (c.cc === cc) delete state.cities[id];
      for (const c of snapshot.cities) state.cities[c.id] = { ...c };
      commit();
    },

    // Backup

    exportData: () => JSON.parse(JSON.stringify(state)),
    // Merges a backup into the current journal; nothing already here is lost.
    importData(obj) {
      const incoming = sanitize(obj);
      let cities = 0;
      let countries = 0;
      for (const [id, c] of Object.entries(incoming.cities)) {
        if (!has(state.cities, id)) {
          state.cities[id] = c;
          cities++;
        }
      }
      for (const [cc, v] of Object.entries(incoming.countries)) {
        if (!has(state.countries, cc)) {
          state.countries[cc] = v;
          countries++;
        }
      }
      commit();
      return { cities, countries };
    },
  };
})();
