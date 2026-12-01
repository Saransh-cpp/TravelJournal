/*
 * Wires the pieces together: selection, the city card on the map, toasts,
 * keyboard shortcuts, and export / import of the journal.
 */
(function () {
  const TJ = (window.TJ = window.TJ || {});
  const { store, places, map, panel } = TJ;

  const popover = document.getElementById('popover');
  const toastEl = document.getElementById('toast');
  const wrap = document.getElementById('map-wrap');

  let selected = null;
  let openCity = null;

  // Selection

  function selectCountry(cc, { zoom = false } = {}) {
    if (!places.country(cc)) return;
    selected = cc;
    map.setSelected(cc);
    panel.showCountry(cc);
    if (zoom) map.zoomToCountry(cc);
  }

  function clearSelection() {
    selected = null;
    closeCity();
    map.setSelected(null);
    panel.showOverview();
  }

  // City card

  function showCity(city, { fly = false } = {}) {
    openCity = city;
    map.setFocus(city);
    if (city.cc !== selected) selectCountry(city.cc);
    if (fly) map.flyToCity(city);
    drawCity();
  }

  function closeCity() {
    openCity = null;
    map.setFocus(null);
    popover.hidden = true;
  }

  function drawCity() {
    if (!openCity) return;
    const c = openCity;
    const visited = store.hasCity(c.id);
    popover.innerHTML = '';
    popover.setAttribute('aria-label', c.name);

    const close = button('pop-close', '');
    close.setAttribute('aria-label', 'Close');
    close.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="m6 6 8 8M14 6l-8 8"/></svg>';
    close.addEventListener('click', closeCity);

    const title = el('p', 'pop-title', c.name);
    const meta = el('p', 'pop-meta');
    meta.append(el('span', 'pop-flag', places.flag(c.cc)));
    if (c.region && c.region !== c.name) meta.append(`${c.region}, `);
    const link = button('link-btn', places.countryName(c.cc));
    link.addEventListener('click', () => selectCountry(c.cc, { zoom: true }));
    meta.append(link);

    const actions = el('div', 'pop-actions');
    if (visited) {
      actions.append(el('span', 'pop-status', 'Visited'));
      const remove = button('btn btn-quiet', 'Remove');
      remove.addEventListener('click', () => removeCity(c.id));
      actions.append(remove);
    } else {
      const add = button('btn btn-primary', 'Mark as visited');
      add.addEventListener('click', () => addCity(c));
      actions.append(add);
    }

    popover.append(el('span', 'tape', ''), close, title, meta, actions);
    popover.classList.toggle('is-visited', visited);
    popover.hidden = false;
    placeCity();
  }

  function placeCity() {
    if (!openCity || popover.hidden) return;
    const [x, y] = map.screenPoint(openCity.lon, openCity.lat);
    const off = x < -10 || y < -10 || x > map.width + 10 || y > map.height + 10;
    popover.classList.toggle('is-offscreen', off);
    const w = popover.offsetWidth;
    const h = popover.offsetHeight;
    const left = Math.max(10, Math.min(map.width - w - 10, x - w / 2));
    const below = y - h - 46 < 10;
    const top = below ? y + 18 : y - h - 46;
    popover.style.transform = `translate(${left.toFixed(0)}px, ${top.toFixed(0)}px)`;
  }
  map.onMove(placeCity);

  // Actions

  function addCity(city) {
    if (store.addCity(city)) toast(`Added ${city.name}`);
  }

  function removeCity(id) {
    const c = store.removeCity(id);
    if (c) toast(`Removed ${c.name}`, { label: 'Undo', run: () => store.restoreCity(c) });
  }

  // Toast

  let toastTimer = 0;
  function toast(message, action) {
    clearTimeout(toastTimer);
    toastEl.innerHTML = '';
    toastEl.append(el('span', null, message));
    if (action) {
      const b = button('toast-action', action.label);
      b.addEventListener('click', () => {
        action.run();
        toastEl.classList.remove('is-shown');
      });
      toastEl.append(b);
    }
    toastEl.classList.add('is-shown');
    toastTimer = setTimeout(() => toastEl.classList.remove('is-shown'), action ? 6000 : 2400);
  }

  // Export and import

  document.getElementById('export').addEventListener('click', () => {
    const data = store.exportData();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `travel-journal-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast('Exported your journal');
  });

  const fileInput = document.getElementById('import-file');
  document.getElementById('import').addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files[0];
    fileInput.value = '';
    if (!file) return;
    try {
      const { cities, countries } = store.importData(JSON.parse(await file.text()));
      const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;
      toast(
        cities || countries
          ? `Imported ${count(cities, 'city', 'cities')} and ${count(countries, 'country', 'countries')}`
          : 'Everything in that file is already here'
      );
    } catch {
      toast('That file is not a travel journal export.');
    }
  });

  // Controls and keys

  document.getElementById('zoom-in').addEventListener('click', () => map.zoomIn());
  document.getElementById('zoom-out').addEventListener('click', () => map.zoomOut());
  document.getElementById('zoom-reset').addEventListener('click', () => map.reset());
  document.getElementById('home').addEventListener('click', () => {
    clearSelection();
    map.reset();
  });

  const search = TJ.createSearch({
    root: document.getElementById('global-search'),
    countries: true,
    onCountry: (cc) => selectCountry(cc, { zoom: true }),
    onCity: (city) => showCity(city, { fly: true }),
  });

  document.addEventListener('keydown', (e) => {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
    if (e.key === '/' && !typing) {
      e.preventDefault();
      search.focus();
    } else if (e.key === 'Escape' && !typing) {
      if (openCity) closeCity();
      else if (selected) clearSelection();
    }
  });

  // Close the city card on a plain click elsewhere on the map (not after a drag).
  let down = null;
  wrap.addEventListener('pointerdown', (e) => (down = [e.clientX, e.clientY]));
  wrap.addEventListener('click', (e) => {
    const moved = down && Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 4;
    if (!openCity || moved || popover.contains(e.target)) return;
    if (e.target.closest('.marker, .map-controls')) return;
    closeCity();
  });

  store.subscribe(drawCity);

  // Helpers

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function button(cls, text) {
    const b = el('button', cls, text);
    b.type = 'button';
    return b;
  }

  TJ.toast = toast;
  TJ.app = { selectCountry, clearSelection, openCity: showCity, addCity, removeCity };

  panel.showOverview();
})();
