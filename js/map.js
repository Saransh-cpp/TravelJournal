/*
 * The world map, drawn with MapLibre GL: a slippy Mercator map that wraps
 * sideways forever, styled like a sketchbook page. Visited countries are
 * colored in with pencil hatching; want-to-visit countries get a second, plain
 * color. City pins and labels are HTML in an overlay so they can look
 * like stickers.
 *
 * What shows when:
 *   world view      colored-in countries only
 *   zoomed in       country names, the biggest cities, and pins for your cities
 *   country picked  its pins and its biggest cities, at any zoom
 */
(function () {
  const TJ = (window.TJ = window.TJ || {});
  const { store, places } = TJ;

  const C = {
    water: '#bfe0e8',
    ripple: '#9ccbd8',
    paper: '#fffcf5',
    pencil: '#5e5a52',
    ink: '#2d2b33',
    visited: '#ffc69e',
    want: '#d8cdf5',
  };
  const SHOW_CITIES_ZOOM = 3.4; // big cities and your pins appear past this
  const SHOW_COUNTRY_NAMES_ZOOM = 2.2;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  const wrap = document.getElementById('map-wrap');
  const overlay = document.getElementById('overlay');
  const tooltip = document.getElementById('tooltip');

  // Shapes

  const world = window.TJ_WORLD;
  const obj = world.objects.countries;
  const shapes = topojson.feature(world, obj).features;
  const countryFC = {
    type: 'FeatureCollection',
    features: shapes.map((f) => ({
      type: 'Feature',
      properties: { cc: f.id || '' },
      geometry: flatGeometry(f.geometry),
    })),
  };
  const coastFC = lines(topojson.mesh(world, obj, (a, b) => a === b));
  const borderFC = lines(topojson.mesh(world, obj, (a, b) => a !== b && a.id !== b.id));
  window.TJ_WORLD = null;

  // The shapes are drawn on a sphere, so a few (Russia, Fiji, Antarctica)
  // jump from +180 to -180 longitude. A flat map needs them continuous: keep
  // each ring's longitudes unbroken, and close rings that circle a pole
  // (Antarctica) by running along the pole.
  function flatGeometry(g) {
    if (!g) return g;
    const ring = (r) => {
      const out = [r[0].slice()];
      for (let i = 1; i < r.length; i++) {
        const prev = out[i - 1][0];
        let lon = r[i][0];
        while (lon - prev > 180) lon -= 360;
        while (prev - lon > 180) lon += 360;
        out.push([lon, r[i][1]]);
      }
      const first = out[0];
      const last = out[out.length - 1];
      if (Math.abs(last[0] - first[0]) > 180) {
        const pole = out.reduce((s, p) => s + p[1], 0) < 0 ? -90 : 90;
        out.push([last[0], pole], [first[0], pole], first.slice());
      }
      return out;
    };
    if (g.type === 'Polygon') return { type: 'Polygon', coordinates: g.coordinates.map(ring) };
    if (g.type === 'MultiPolygon') return { type: 'MultiPolygon', coordinates: g.coordinates.map((p) => p.map(ring)) };
    return g;
  }

  // Lines break where they cross the date line, and the straight cut edges
  // along the date line and the south pole are dropped (they are not borders).
  function lines(mesh) {
    const out = [];
    for (const line of mesh.coordinates) {
      let cur = [];
      for (const p of line) {
        const q = cur[cur.length - 1];
        if (q && (Math.abs(p[0] - q[0]) > 180 || (Math.abs(p[0]) > 179.99 && Math.abs(q[0]) > 179.99) || (p[1] < -89.9 && q[1] < -89.9))) {
          if (cur.length > 1) out.push(cur);
          cur = [];
        }
        cur.push(p);
      }
      if (cur.length > 1) out.push(cur);
    }
    return { type: 'Feature', properties: {}, geometry: { type: 'MultiLineString', coordinates: out } };
  }

  // Per country: main landmass parts (for framing) and a label point.
  const countryInfo = new Map();
  function info(cc) {
    if (countryInfo.has(cc)) return countryInfo.get(cc);
    const polys = [];
    for (const f of shapes) {
      if (f.id !== cc || !f.geometry) continue;
      const g = f.geometry;
      if (g.type === 'Polygon') polys.push(g.coordinates);
      else if (g.type === 'MultiPolygon') polys.push(...g.coordinates);
    }
    if (!polys.length) return countryInfo.set(cc, null).get(cc);
    const parts = polys.map((coordinates) => {
      const geo = { type: 'Polygon', coordinates };
      return { geo, area: d3.geoArea(geo) };
    });
    const biggest = parts.reduce((a, b) => (b.area > a.area ? b : a));
    const main = parts.filter((p) => p.area >= biggest.area * 0.2).map((p) => p.geo);
    const out = { main, area: biggest.area, label: labelPoint(biggest.geo) };
    countryInfo.set(cc, out);
    return out;
  }

  // Centroid of the largest shape, nudged inside it when the shape is concave.
  function labelPoint(geo) {
    const c = d3.geoCentroid(geo);
    if (d3.geoContains(geo, c)) return c;
    const [[x0, y0], [x1, y1]] = d3.geoBounds(geo);
    let best = null;
    let bestD = Infinity;
    for (let i = 1; i < 12; i++) {
      for (let j = 1; j < 12; j++) {
        const p = [x0 + ((x1 - x0) * i) / 12, y0 + ((y1 - y0) * j) / 12];
        const d = (p[0] - c[0]) ** 2 + (p[1] - c[1]) ** 2;
        if (d < bestD && d3.geoContains(geo, p)) {
          best = p;
          bestD = d;
        }
      }
    }
    return best || c;
  }

  // Map

  const map = new maplibregl.Map({
    container: 'map',
    style: {
      version: 8,
      sources: {},
      layers: [{ id: 'water', type: 'background', paint: { 'background-color': C.water } }],
    },
    center: [12, 28],
    zoom: 1.6,
    minZoom: 0,
    maxZoom: 11,
    renderWorldCopies: true,
    attributionControl: false,
    dragRotate: false,
    pitchWithRotate: false,
    touchPitch: false,
    fadeDuration: 0,
  });
  map.touchZoomRotate.disableRotation();
  map.keyboard.disableRotation();

  let ready = false;
  let selected = null;
  let focus = null;
  let hovered = null;
  let inset = 0; // part of the map hidden under the phone sheet, in px
  const moveHooks = [];

  map.on('load', () => {
    map.addImage('hatch', hatch(), { pixelRatio: 2 });
    map.addSource('countries', { type: 'geojson', data: countryFC, promoteId: 'cc', tolerance: 0.3 });
    map.addSource('coast', { type: 'geojson', data: coastFC, tolerance: 0.3 });
    map.addSource('borders', { type: 'geojson', data: borderFC, tolerance: 0.3 });
    map.addSource('selected', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });

    const zoomed = (a, b) => ['interpolate', ['linear'], ['zoom'], 1, a, 7, b];
    map.addLayer({ id: 'ripple-outer', type: 'line', source: 'coast', paint: { 'line-color': C.ripple, 'line-width': zoomed(5, 26), 'line-opacity': 0.28, 'line-blur': zoomed(3, 10) } });
    map.addLayer({ id: 'ripple-inner', type: 'line', source: 'coast', paint: { 'line-color': C.ripple, 'line-width': zoomed(2, 8), 'line-opacity': 0.55, 'line-blur': 1 } });
    map.addLayer({ id: 'land', type: 'fill', source: 'countries', paint: { 'fill-color': C.paper } });
    map.addLayer({ id: 'want', type: 'fill', source: 'countries', filter: inList([]), paint: { 'fill-color': C.want } });
    map.addLayer({ id: 'visited', type: 'fill', source: 'countries', filter: inList([]), paint: { 'fill-color': C.visited } });
    map.addLayer({ id: 'visited-hatch', type: 'fill', source: 'countries', filter: inList([]), paint: { 'fill-pattern': 'hatch' } });
    map.addLayer({
      id: 'hover', type: 'fill', source: 'countries',
      paint: { 'fill-color': C.ink, 'fill-opacity': ['case', ['boolean', ['feature-state', 'hover'], false], 0.06, 0] },
    });
    // A faint second stroke, slightly offset, makes borders look sketched.
    map.addLayer({ id: 'borders-sketch', type: 'line', source: 'borders', paint: { 'line-color': C.pencil, 'line-width': zoomed(0.5, 1.1), 'line-opacity': 0.3, 'line-translate': [1.2, 0.9] } });
    map.addLayer({ id: 'borders', type: 'line', source: 'borders', layout: { 'line-join': 'round' }, paint: { 'line-color': C.pencil, 'line-width': zoomed(0.6, 1.4), 'line-opacity': 0.7 } });
    map.addLayer({ id: 'coast', type: 'line', source: 'coast', layout: { 'line-join': 'round' }, paint: { 'line-color': C.pencil, 'line-width': zoomed(0.7, 1.6), 'line-opacity': 0.85 } });
    map.addLayer({ id: 'selected-halo', type: 'line', source: 'selected', layout: { 'line-join': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': 6, 'line-opacity': 0.8 } });
    map.addLayer({ id: 'selected-line', type: 'line', source: 'selected', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': C.ink, 'line-width': 2, 'line-dasharray': [2.4, 1.8] } });

    ready = true;
    fitMinZoom();
    map.setPadding({ top: 0, left: 0, right: 0, bottom: inset });
    map.jumpTo({ center: [12, 28], zoom: homeZoom() });
    paint();
    drawSelected();
    refresh();
    wrap.classList.add('is-ready');
  });

  // Colored-pencil hatching laid over visited countries.
  function hatch() {
    const size = 48;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');
    ctx.strokeStyle = 'rgba(70, 60, 50, 0.16)';
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';
    for (let k = -size; k <= size * 2; k += 8) {
      ctx.beginPath();
      ctx.moveTo(k, size);
      ctx.lineTo(k + size, 0);
      ctx.stroke();
    }
    return ctx.getImageData(0, 0, size, size);
  }

  function inList(list) {
    return ['in', ['get', 'cc'], ['literal', list]];
  }

  function paint() {
    if (!ready) return;
    const visited = inList(store.visitedCountries());
    const want = inList(store.wantCountries());
    map.setFilter('visited', visited);
    map.setFilter('visited-hatch', visited);
    map.setFilter('want', want);
  }

  function drawSelected() {
    if (!ready) return;
    // Every edge of the picked country, except edges between its own parts.
    const edge = (a, b) => (a === b ? a.id === selected : (a.id === selected) !== (b.id === selected));
    const data = selected ? lines(topojson.mesh(world, obj, edge)) : { type: 'FeatureCollection', features: [] };
    map.getSource('selected').setData(data);
  }

  // Zoom limits: never zoom out so far that the world no longer fills the height.
  function fitMinZoom() {
    map.setMinZoom(Math.max(0, Math.log2(wrap.clientHeight / 512)));
  }
  function homeZoom() {
    return Math.max(map.getMinZoom(), Math.log2(wrap.clientWidth / 512) + 0.15);
  }
  map.on('resize', () => {
    fitMinZoom();
    refresh();
  });

  // Country hover (mouse only) and tap

  // Taps on touch screens also send mouse events; only a real mouse hovers.
  let pointerType = 'mouse';
  wrap.addEventListener('pointerdown', (e) => (pointerType = e.pointerType), true);
  wrap.addEventListener('pointermove', (e) => (pointerType = e.pointerType), true);

  function setHover(cc) {
    if (cc === hovered) return;
    if (hovered) map.setFeatureState({ source: 'countries', id: hovered }, { hover: false });
    hovered = cc;
    if (hovered) map.setFeatureState({ source: 'countries', id: hovered }, { hover: true });
    map.getCanvas().style.cursor = hovered ? 'pointer' : '';
  }

  map.on('mousemove', (e) => {
    if (!ready) return;
    if (pointerType !== 'mouse') {
      setHover(null);
      return hideTooltip();
    }
    const f = map.queryRenderedFeatures(e.point, { layers: ['land'] })[0];
    setHover((f && f.properties.cc) || null);
    if (!hovered) return hideTooltip();
    showTooltip(e.point, `${places.flag(hovered)} ${places.countryName(hovered)}`, statusText(hovered));
  });
  map.getCanvas().addEventListener('mouseleave', () => {
    setHover(null);
    hideTooltip();
  });
  map.on('movestart', hideTooltip);

  map.on('click', (e) => {
    hideTooltip();
    const f = map.queryRenderedFeatures(e.point, { layers: ['land'] })[0];
    const cc = f && f.properties.cc;
    if (cc) TJ.app.openCountry(cc, [e.lngLat.lng, e.lngLat.lat]);
    else TJ.app.clearSelection();
  });

  function statusText(cc) {
    const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
    const v = store.cityCount(cc, 'visited');
    const w = store.cityCount(cc, 'want');
    if (store.isVisited(cc)) return v ? `Visited, ${plural(v, 'city', 'cities')}` : 'Visited';
    if (store.isWant(cc)) return w ? `Want to visit, ${plural(w, 'city', 'cities')}` : 'Want to visit';
    return 'Not visited';
  }

  function showTooltip(pt, title, detail) {
    tooltip.innerHTML = '';
    const t = document.createElement('strong');
    t.textContent = title;
    const s = document.createElement('span');
    s.textContent = detail;
    tooltip.append(t, s);
    tooltip.hidden = false;
    const flip = pt.x > wrap.clientWidth - 200;
    tooltip.style.transform = `translate(${flip ? pt.x - 16 : pt.x + 16}px, ${pt.y + 16}px) translateX(${flip ? '-100%' : '0'})`;
  }
  function hideTooltip() {
    tooltip.hidden = true;
  }

  // Overlay: pins, city labels, country names

  const items = new Map(); // key -> { el, lon, lat }

  // Screen position of a place, using the copy of the world nearest the centre.
  function project(lon, lat) {
    const c = map.getCenter().lng;
    const p = map.project([lon + 360 * Math.round((c - lon) / 360), lat]);
    return [p.x, p.y];
  }

  function position() {
    for (const it of items.values()) {
      const [x, y] = project(it.lon, it.lat);
      it.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    }
    moveHooks.forEach((fn) => fn());
  }

  function make(key, build) {
    let it = items.get(key);
    if (!it) {
      it = build();
      overlay.append(it.el);
      items.set(key, it);
    }
    it.seen = true;
    return it;
  }

  // kind: 'visited' | 'want' (saved pins), 'focus' (searched, not saved), 'city'
  function cityMarker(city, kind) {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = `marker marker-${kind}`;
    if (kind === 'city') {
      el.innerHTML = '<svg class="ring" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 2.2c3.4-.1 5.9 2.4 5.8 5.7-.1 3.3-2.6 5.9-5.9 5.9S2.1 11.3 2.2 8C2.3 4.9 4.7 2.3 8.3 2.6"/></svg>';
    } else {
      const tilt = ((parseInt(city.id, 10) || 0) % 15) - 7;
      el.innerHTML =
        `<svg class="pin" viewBox="0 0 30 38" style="transform: rotate(${tilt}deg)" aria-hidden="true">` +
        '<path d="M15 36s11.5-12 11.5-21A11.5 11.5 0 0 0 3.5 15c0 9 11.5 21 11.5 21z"/><circle cx="15" cy="15" r="4.2"/></svg>';
    }
    const label = document.createElement('span');
    label.className = 'marker-label';
    label.textContent = city.name;
    el.append(label);
    const status = kind === 'visited' ? ', visited' : kind === 'want' ? ', want to visit' : '';
    el.setAttribute('aria-label', city.name + status);
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      TJ.app.openCity(it.city);
    });
    el.addEventListener('pointerenter', () => {
      hideTooltip();
      el.classList.add('is-hover');
    });
    el.addEventListener('pointerleave', () => el.classList.remove('is-hover'));
    const it = { el, lon: city.lon, lat: city.lat, city, label };
    return it;
  }

  function countryLabel(cc, pt, size) {
    const el = document.createElement('span');
    el.className = 'country-label';
    el.textContent = places.countryName(cc);
    el.style.fontSize = `${size}px`;
    return { el, lon: pt[0], lat: pt[1] };
  }

  let refreshQueued = 0;
  let lastRefresh = 0;
  function refresh() {
    if (refreshQueued) return;
    const wait = Math.max(0, 90 - (performance.now() - lastRefresh));
    refreshQueued = setTimeout(() => {
      refreshQueued = 0;
      lastRefresh = performance.now();
      layout();
    }, wait);
  }

  // Decide what to show, keeping labels from overlapping.
  function layout() {
    if (!ready) return;
    const z = map.getZoom();
    const W = wrap.clientWidth;
    const H = wrap.clientHeight;
    const boxes = [];
    const free = (b) => !boxes.some((o) => b.x0 < o.x1 && b.x1 > o.x0 && b.y0 < o.y1 && b.y1 > o.y0);
    const inView = (x, y) => x > -40 && x < W + 40 && y > -40 && y < H + 40;
    const labelBox = (x, y, text, size, offset) => {
      const w = text.length * size * 0.6 + 6;
      return { x0: x - 8, x1: x + offset + w, y0: y - size * 0.7, y1: y + size * 0.7 };
    };
    for (const it of items.values()) it.seen = false;

    // 1. Pins for your cities: visited first, then want to visit.
    const showAllPins = z >= SHOW_CITIES_ZOOM;
    const mine = [...store.cities('visited'), ...store.cities('want')];
    for (const c of mine) {
      if (!showAllPins && c.cc !== selected) continue;
      const [x, y] = project(c.lon, c.lat);
      if (!inView(x, y)) continue;
      const b = labelBox(x, y, c.name, 13, 14);
      const it = make(`${c.status}:${c.id}`, () => cityMarker(c, c.status));
      it.city = c;
      it.label.hidden = !free(b);
      boxes.push(it.label.hidden ? { x0: x - 9, x1: x + 9, y0: y - 30, y1: y + 2 } : b);
    }

    // 2. A searched-for city that isn't saved yet.
    if (focus && !store.cityStatus(focus.id)) {
      const [x, y] = project(focus.lon, focus.lat);
      const it = make(`focus:${focus.id}`, () => cityMarker(focus, 'focus'));
      it.city = focus;
      boxes.push(labelBox(x, y, focus.name, 13, 14));
    }

    // 3. The biggest cities, only once zoomed in (or in the picked country).
    const limit = z < SHOW_CITIES_ZOOM ? 0 : z < 4.5 ? 3 : z < 5.5 ? 6 : 10;
    for (const { i, rank } of places.bigCities) {
      const cc = places.cityCC[i];
      const max = cc === selected ? Math.max(limit, 6) : limit;
      if (rank >= max) continue;
      const id = places.cityIds[i];
      if (store.cityStatus(id) || (focus && focus.id === id)) continue;
      const [x, y] = project(places.cityLon[i], places.cityLat[i]);
      if (!inView(x, y)) continue;
      const name = places.cityName(i);
      const b = labelBox(x, y, name, 12, 10);
      if (!free(b)) continue;
      boxes.push(b);
      make(`city:${id}`, () => cityMarker(places.city(i), 'city'));
    }

    // 4. Country names, where the country is big enough on screen.
    if (z >= SHOW_COUNTRY_NAMES_ZOOM) {
      const scale = (512 * 2 ** z) / (2 * Math.PI);
      for (const c of places.countries.values()) {
        const inf = c.onMap && info(c.cc);
        if (!inf) continue;
        const lat = inf.label[1];
        const px = (Math.sqrt(inf.area) * scale) / Math.cos((lat * Math.PI) / 180);
        const size = Math.min(17, Math.max(11, px / 12));
        if (px < c.name.length * size * 0.65) continue;
        const [x, y] = project(inf.label[0], lat);
        if (!inView(x, y)) continue;
        const w = c.name.length * size * 0.6;
        const b = { x0: x - w / 2, x1: x + w / 2, y0: y - size * 0.6, y1: y + size * 0.6 };
        if (!free(b)) continue;
        boxes.push(b);
        const it = make(`country:${c.cc}:${Math.round(size)}`, () => countryLabel(c.cc, inf.label, Math.round(size)));
        it.el.classList.toggle('is-visited', store.isVisited(c.cc));
        it.el.classList.toggle('is-want', store.isWant(c.cc));
      }
    }

    for (const [key, it] of items) {
      if (!it.seen) {
        it.el.remove();
        items.delete(key);
      }
    }
    position();
  }

  map.on('move', () => {
    position();
    refresh();
  });
  map.on('moveend', layout);

  // Camera

  function ms(n) {
    return reducedMotion.matches ? 0 : n;
  }

  function nearest(lon) {
    const c = map.getCenter().lng;
    return lon + 360 * Math.round((c - lon) / 360);
  }

  function zoomToCountry(cc) {
    const inf = info(cc);
    if (!inf) return;
    let [[w, s], [e, n]] = d3.geoBounds({ type: 'GeometryCollection', geometries: inf.main });
    if (w > e) e += 360; // crosses the date line
    const shift = nearest((w + e) / 2) - (w + e) / 2;
    const pad = Math.min(70, wrap.clientWidth * 0.08);
    map.fitBounds([[w + shift, s], [e + shift, n]], { padding: pad, maxZoom: 8, duration: ms(900) });
  }

  function flyToCity(city, minZoom = 6) {
    map.flyTo({ center: [nearest(city.lon), city.lat], zoom: Math.max(map.getZoom(), minZoom), duration: ms(1100) });
  }

  store.subscribe(() => {
    paint();
    layout();
  });

  TJ.map = {
    get width() {
      return wrap.clientWidth;
    },
    get height() {
      return wrap.clientHeight;
    },
    // Height of the map that isn't covered by the phone sheet.
    get visibleHeight() {
      return wrap.clientHeight - inset;
    },
    screenPoint: project,
    onMove: (fn) => moveHooks.push(fn),
    setInset(px) {
      if (px === inset) return;
      inset = px;
      if (ready) map.setPadding({ top: 0, left: 0, right: 0, bottom: inset });
    },
    setSelected(cc) {
      selected = cc;
      drawSelected();
      layout();
    },
    setFocus(city) {
      focus = city;
      layout();
    },
    labelPoint: (cc) => info(cc)?.label || null,
    zoomToCountry,
    flyToCity,
    zoomIn: () => map.zoomIn({ duration: ms(300) }),
    zoomOut: () => map.zoomOut({ duration: ms(300) }),
    reset: () => map.flyTo({ center: [12, 28], zoom: homeZoom(), duration: ms(900) }),
    get zoom() {
      return map.getZoom();
    },
    _map: map,
  };
})();
