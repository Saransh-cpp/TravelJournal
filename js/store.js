/*
 * Journal data, kept in this browser's localStorage.
 *
 * Shape (version 1):
 *   countries: { [cc]: { addedAt } }            countries marked visited by hand
 *   cities:    { [id]: { id, name, region, cc, lat, lon, addedAt } }
 *
 * A country counts as visited when it is marked by hand or has at least one
 * visited city. City ids are GeoNames ids, shared by the bundled data and the
 * online search, so the same place is never stored twice.
 */
(function () {
  const TJ = (window.TJ = window.TJ || {});
  const KEY = 'travel-journal:v1';
  const CC = /^[A-Z]{2}$/;
  const listeners = new Set();

  let state = read();
  let derived = derive();

  function empty() {
    return { version: 1, countries: {}, cities: {} };
  }

  function read() {
    try {
      const raw = localStorage.getItem(KEY);
      return raw ? sanitize(JSON.parse(raw)) : empty();
    } catch (err) {
      console.warn('Travel journal: stored data could not be read.', err);
      return empty();
    }
  }

  function cleanCity(id, c) {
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
      addedAt: Number(c.addedAt) || Date.now(),
    };
  }

  function sanitize(s) {
    const out = empty();
    if (!s || typeof s !== 'object') return out;
    for (const [cc, v] of Object.entries(s.countries || {})) {
      if (CC.test(cc) && v) out.countries[cc] = { addedAt: Number(v.addedAt) || Date.now() };
    }
    for (const [id, c] of Object.entries(s.cities || {})) {
      const city = cleanCity(id, c);
      if (city) out.cities[city.id] = city;
    }
    return out;
  }

  function derive() {
    const cityCount = new Map();
    for (const c of Object.values(state.cities)) {
      cityCount.set(c.cc, (cityCount.get(c.cc) || 0) + 1);
    }
    const visited = new Set([...Object.keys(state.countries), ...cityCount.keys()]);
    return { cityCount, visited };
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

  TJ.store = {
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },

    hasCity: (id) => Object.prototype.hasOwnProperty.call(state.cities, id),
    city: (id) => state.cities[id] || null,
    cities: () => Object.values(state.cities),
    citiesIn: (cc) =>
      Object.values(state.cities)
        .filter((c) => c.cc === cc)
        .sort((a, b) => a.name.localeCompare(b.name)),
    cityCount: (cc) => (cc ? derived.cityCount.get(cc) || 0 : Object.keys(state.cities).length),

    addCity(c) {
      const city = c && cleanCity(c.id, c);
      if (!city || state.cities[city.id]) return false;
      state.cities[city.id] = city;
      commit();
      return true;
    },
    // Puts back a city exactly as it was (used by Undo).
    restoreCity(c) {
      const city = c && cleanCity(c.id, c);
      if (!city) return;
      city.addedAt = c.addedAt;
      state.cities[city.id] = city;
      commit();
    },
    removeCity(id) {
      const c = state.cities[id];
      if (!c) return null;
      delete state.cities[id];
      commit();
      return c;
    },

    isVisited: (cc) => derived.visited.has(cc),
    isMarked: (cc) => Object.prototype.hasOwnProperty.call(state.countries, cc),
    visitedCountries: () => [...derived.visited],
    setMarked(cc, on) {
      if (!CC.test(cc) || on === this.isMarked(cc)) return;
      if (on) state.countries[cc] = { addedAt: Date.now() };
      else delete state.countries[cc];
      commit();
    },

    exportData: () => JSON.parse(JSON.stringify(state)),
    // Merges a backup into the current journal; nothing already here is lost.
    importData(obj) {
      const incoming = sanitize(obj);
      let cities = 0;
      let countries = 0;
      for (const [id, c] of Object.entries(incoming.cities)) {
        if (!state.cities[id]) {
          state.cities[id] = c;
          cities++;
        }
      }
      for (const [cc, v] of Object.entries(incoming.countries)) {
        if (!state.countries[cc]) {
          state.countries[cc] = v;
          countries++;
        }
      }
      commit();
      return { cities, countries };
    },
  };
})();
