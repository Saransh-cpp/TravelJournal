/*
 * Wires the pieces together: selection, the card on the map (for a city or a
 * country), status changes with Undo, keyboard shortcuts, export / import.
 */
(function () {
  const TJ = (window.TJ = window.TJ || {});
  const { store, places, map, panel, sheet } = TJ;
  const { el, button, plural } = TJ.ui;

  const popover = document.getElementById('popover');
  const toastEl = document.getElementById('toast');

  let selected = null;
  let card = null; // { kind: 'city', city } or { kind: 'country', cc, at: [lon, lat] }

  // Selection

  function selectCountry(cc, { zoom = false, showCard = false } = {}) {
    if (!places.country(cc)) return;
    selected = cc;
    map.setSelected(cc);
    panel.showCountry(cc);
    if (zoom) {
      map.zoomToCountry(cc);
      sheet.collapse();
    }
    if (showCard) {
      const at = map.labelPoint(cc);
      if (at) openCard({ kind: 'country', cc, at });
      else closeCard();
    }
  }

  function clearSelection() {
    selected = null;
    closeCard();
    map.setSelected(null);
    panel.showOverview();
  }

  // Tapping a country on the map: select it and show its card where it was tapped.
  function openCountry(cc, at) {
    selectCountry(cc);
    openCard({ kind: 'country', cc, at });
  }

  function openCity(city, { fly = false } = {}) {
    if (city.cc !== selected) selectCountry(city.cc);
    if (fly) map.flyToCity(city);
    sheet.collapse();
    openCard({ kind: 'city', city });
  }

  // Card

  function openCard(next) {
    card = next;
    map.setFocus(card.kind === 'city' ? card.city : null);
    drawCard();
  }

  function closeCard() {
    card = null;
    map.setFocus(null);
    popover.hidden = true;
  }

  function drawCard() {
    if (!card) return;
    popover.innerHTML = '';
    const close = button('pop-close', '');
    close.setAttribute('aria-label', 'Close');
    close.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="m6 6 8 8M14 6l-8 8"/></svg>';
    close.addEventListener('click', closeCard);
    popover.append(el('span', 'tape', ''), close);

    if (card.kind === 'city') {
      // Use the saved record when there is one, so the status is current.
      const c = store.city(card.city.id) || card.city;
      popover.setAttribute('aria-label', c.name);
      const meta = el('p', 'pop-meta');
      meta.append(el('span', 'pop-flag', places.flag(c.cc)));
      if (c.region && c.region !== c.name) meta.append(`${c.region}, `);
      const link = button('link-btn', places.countryName(c.cc));
      link.addEventListener('click', () => selectCountry(c.cc, { zoom: true, showCard: true }));
      meta.append(link);
      popover.append(el('p', 'pop-title', c.name), meta, TJ.ui.cityToggles(c));
    } else {
      const c = places.country(card.cc);
      popover.setAttribute('aria-label', c.name);
      const title = el('p', 'pop-title');
      title.append(el('span', 'pop-flag', places.flag(c.cc)), c.name);
      popover.append(title, el('p', 'pop-meta', countryMeta(c.cc)));
      popover.append(TJ.ui.countryToggles(c.cc));
      const links = el('div', 'pop-links');
      const zoom = button('link-btn', 'Zoom in');
      zoom.addEventListener('click', () => map.zoomToCountry(c.cc));
      const details = button('link-btn only-phone', 'Details');
      details.addEventListener('click', () => sheet.expand());
      links.append(zoom, details);
      popover.append(links);
    }
    popover.hidden = false;
    placeCard();
  }

  function countryMeta(cc) {
    const c = places.country(cc);
    const v = store.cityCount(cc, 'visited');
    const w = store.cityCount(cc, 'want');
    const parts = [c.continentName];
    if (v) parts.push(`${plural(v, 'city', 'cities')} visited`);
    if (w) parts.push(`${plural(w, 'city', 'cities')} to visit`);
    return parts.filter(Boolean).join(', ');
  }

  function placeCard() {
    if (!card || popover.hidden) return;
    const [lon, lat] = card.kind === 'city' ? [card.city.lon, card.city.lat] : card.at;
    const [x, y] = map.screenPoint(lon, lat);
    const bottom = map.visibleHeight;
    const off = x < -10 || y < -10 || x > map.width + 10 || y > bottom + 10;
    popover.classList.toggle('is-offscreen', off);
    const w = popover.offsetWidth;
    const h = popover.offsetHeight;
    const lift = card.kind === 'city' ? 46 : 18; // clear the pin, or just the tap point
    const left = Math.max(10, Math.min(map.width - w - 10, x - w / 2));
    let top = y - h - lift;
    if (top < 10) top = Math.min(y + 18, bottom - h - 10);
    popover.style.transform = `translate(${left.toFixed(0)}px, ${Math.max(10, top).toFixed(0)}px)`;
  }
  map.onMove(placeCard);

  // Status changes

  function setCityStatus(city, status) {
    const prev = store.setCityStatus(city, status);
    if (prev === undefined) return;
    const undo = { label: 'Undo', run: () => store.restoreCity(city.id, prev) };
    if (!status) toast(`Removed ${city.name}`, undo);
    else if (status === 'visited') toast(`Marked ${city.name} as visited`, undo);
    else toast(`Added ${city.name} to want to visit`, undo);
  }

  function setCountryStatus(cc, status) {
    const res = store.setCountryStatus(cc, status);
    if (!res) return;
    const name = places.countryName(cc);
    const n = res.changed;
    const undo = { label: 'Undo', run: () => store.restoreCountry(res.snapshot) };
    if (!status) toast(n ? `Removed ${name} and ${plural(n, 'city', 'cities')}` : `Removed ${name}`, undo);
    else if (status === 'want') toast(n ? `Moved ${name} and ${plural(n, 'city', 'cities')} to want to visit` : `Added ${name} to want to visit`, undo);
    else toast(`Marked ${name} as visited`, undo);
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
    toastTimer = setTimeout(() => toastEl.classList.remove('is-shown'), action ? 5000 : 2400);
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
      toast(
        cities || countries
          ? `Imported ${plural(cities, 'city', 'cities')} and ${plural(countries, 'country', 'countries')}`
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
    onCountry: (cc) => selectCountry(cc, { zoom: true, showCard: true }),
    onCity: (city) => openCity(city, { fly: true }),
  });

  document.addEventListener('keydown', (e) => {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName);
    if (e.key === '/' && !typing) {
      e.preventDefault();
      search.focus();
    } else if (e.key === 'Escape' && !typing) {
      if (card) closeCard();
      else if (selected) clearSelection();
    }
  });

  store.subscribe(drawCard);

  TJ.toast = toast;
  TJ.app = { selectCountry, clearSelection, openCountry, openCity, setCityStatus, setCountryStatus };

  panel.showOverview();
})();
