/*
 * Search box with a results list (a combobox). Bundled places show at once;
 * smaller places come from the online search a moment later.
 */
(function () {
  const TJ = (window.TJ = window.TJ || {});
  const { places, store } = TJ;
  let uid = 0;

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  /**
   * options:
   *   root          element containing the input and the results list
   *   country       () => cc to limit results to one country, or null
   *   countries     include countries in results
   *   onCity(city)  called when a city is chosen
   *   onCountry(cc) called when a country is chosen
   */
  TJ.createSearch = function createSearch(options) {
    const root = options.root;
    const input = root.querySelector('input');
    const list = root.querySelector('.results');
    const id = `search-${++uid}`;
    list.id = list.id || `${id}-list`;
    input.setAttribute('aria-controls', list.id);

    let items = [];
    let active = -1;
    let local = [];
    let online = [];
    let onlineState = 'idle'; // idle | loading | done | error
    let controller = null;
    let timer = 0;

    function scope() {
      return options.country ? options.country() : null;
    }

    function update() {
      const q = input.value.trim();
      clearTimeout(timer);
      controller?.abort();
      online = [];
      if (!q) {
        local = [];
        onlineState = 'idle';
        return close();
      }
      const cc = scope();
      const countries = options.countries && !cc ? places.searchCountries(q, 3) : [];
      const cities = places.searchCities(q, { cc, limit: countries.length ? 6 : 8 });
      local = [...countries.map((c) => ({ kind: 'country', country: c })), ...cities.map((c) => ({ kind: 'city', city: c }))];
      onlineState = q.length >= 3 ? 'loading' : 'idle';
      draw();
      if (onlineState === 'loading') timer = setTimeout(() => fetchOnline(q, cc), 320);
    }

    async function fetchOnline(q, cc) {
      controller = new AbortController();
      try {
        const results = await places.searchOnline(q, { cc, signal: controller.signal });
        const seen = new Set(local.filter((r) => r.kind === 'city').map((r) => r.city.id));
        online = results.filter((c) => !seen.has(c.id)).slice(0, 6).map((c) => ({ kind: 'city', city: c }));
        onlineState = 'done';
      } catch (err) {
        if (err.name === 'AbortError') return;
        onlineState = 'error';
      }
      if (input.value.trim() === q) draw();
    }

    function draw() {
      items = [...local, ...online];
      active = Math.min(active, items.length - 1);
      list.innerHTML = '';
      items.forEach((item, i) => {
        if (i === local.length && online.length) list.append(el('div', 'results-group', 'Smaller places'));
        list.append(option(item, i));
      });
      const q = input.value.trim();
      if (onlineState === 'loading') list.append(el('div', 'results-note', 'Looking for smaller places…'));
      else if (onlineState === 'error') list.append(el('div', 'results-note', 'Smaller places need an internet connection.'));
      else if (!items.length) list.append(el('div', 'results-note', `Nothing found for “${q}”. Check the spelling or try a nearby town.`));
      list.hidden = false;
      input.setAttribute('aria-expanded', 'true');
      root.classList.add('is-open');
      highlight();
    }

    function option(item, i) {
      const row = el('div', 'result');
      row.id = `${id}-opt-${i}`;
      row.setAttribute('role', 'option');
      const mark = el('span', 'result-mark');
      const text = el('span', 'result-text');
      const said = { visited: 'visited', want: 'want to visit' };
      if (item.kind === 'country') {
        const c = item.country;
        const status = store.countryStatus(c.cc);
        mark.classList.add('is-country');
        if (status) mark.classList.add(`is-${status}`);
        text.append(el('span', 'result-name', c.name), el('span', 'result-meta', status ? `Country, ${said[status]}` : 'Country'));
      } else {
        const c = item.city;
        const status = store.cityStatus(c.id);
        mark.classList.add('is-city');
        if (status) mark.classList.add(`is-${status}`);
        const where = [c.region, scope() ? '' : places.countryName(c.cc)].filter(Boolean).join(', ');
        text.append(el('span', 'result-name', c.name), el('span', 'result-meta', where));
        if (status) text.append(el('span', 'visually-hidden', `, ${said[status]}`));
      }
      row.append(mark, text);
      row.addEventListener('pointerdown', (e) => e.preventDefault()); // keep focus in the input
      row.addEventListener('click', () => choose(i));
      row.addEventListener('pointermove', () => {
        if (active !== i) {
          active = i;
          highlight();
        }
      });
      return row;
    }

    function highlight() {
      [...list.querySelectorAll('[role="option"]')].forEach((n, i) => n.classList.toggle('is-active', i === active));
      const current = items[active] ? `${id}-opt-${active}` : '';
      if (current) {
        input.setAttribute('aria-activedescendant', current);
        document.getElementById(current)?.scrollIntoView({ block: 'nearest' });
      } else input.removeAttribute('aria-activedescendant');
    }

    function choose(i) {
      const item = items[i];
      if (!item) return;
      clear();
      if (item.kind === 'country') options.onCountry?.(item.country.cc);
      else options.onCity?.(item.city);
    }

    function close() {
      list.hidden = true;
      active = -1;
      input.setAttribute('aria-expanded', 'false');
      input.removeAttribute('aria-activedescendant');
      root.classList.remove('is-open');
    }

    function clear() {
      input.value = '';
      update();
    }

    input.addEventListener('input', () => {
      active = 0;
      update();
    });
    input.addEventListener('focus', () => {
      if (input.value.trim()) update();
    });
    input.addEventListener('blur', () => setTimeout(close, 120));
    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        if (list.hidden) return update();
        e.preventDefault();
        const n = items.length;
        if (!n) return;
        active = e.key === 'ArrowDown' ? (active + 1) % n : (active - 1 + n) % n;
        highlight();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        choose(active < 0 ? 0 : active);
      } else if (e.key === 'Escape') {
        if (input.value) {
          e.stopPropagation();
          clear();
        } else input.blur();
      }
    });

    // Re-draw marks when the journal changes while results are open.
    store.subscribe(() => {
      if (!list.hidden) draw();
    });

    return { input, clear, close, focus: () => input.focus() };
  };
})();
