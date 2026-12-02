/*
 * The journal page: an overview of everywhere visited and wanted, or one
 * country with its visited and want-to-visit cities.
 */
(function () {
  const TJ = (window.TJ = window.TJ || {});
  const { store, places } = TJ;
  const { el, button, plural } = TJ.ui;
  const view = document.getElementById('view');
  const CONTINENT_ORDER = ['EU', 'AS', 'NA', 'SA', 'AF', 'OC', 'AN'];
  const PIN =
    '<svg class="row-pin" viewBox="0 0 30 38" aria-hidden="true"><path d="M15 36s11.5-12 11.5-21A11.5 11.5 0 0 0 3.5 15c0 9 11.5 21 11.5 21z"/><circle cx="15" cy="15" r="4.2"/></svg>';

  let current = { kind: 'overview' };
  let searches = [];
  let uid = 0;

  function percent(n, total) {
    if (!n || !total) return '0';
    const p = (n / total) * 100;
    return p < 10 ? p.toFixed(1).replace(/\.0$/, '') : String(Math.round(p));
  }

  function bar(fraction) {
    const b = el('div', 'bar');
    const fill = el('span', 'bar-fill');
    fill.style.width = `${Math.min(100, fraction * 100).toFixed(1)}%`;
    b.append(fill);
    b.setAttribute('aria-hidden', 'true');
    return b;
  }

  function countryRow(c, meta) {
    const li = el('li');
    const btn = button('row', '');
    btn.append(el('span', 'row-flag', places.flag(c.cc)), el('span', 'row-name', c.name), el('span', 'row-meta', meta));
    btn.addEventListener('click', () => TJ.app.selectCountry(c.cc, { zoom: true }));
    li.append(btn);
    return li;
  }

  // Overview

  function overview() {
    const visited = store.visitedCountries().map((cc) => places.country(cc)).filter(Boolean);
    const wanted = store.wantCountries().map((cc) => places.country(cc)).filter(Boolean);
    const states = visited.filter((c) => c.un);
    const others = visited.length - states.length;
    const cityTotal = store.cityCount(null, 'visited');
    const continents = new Set(visited.map((c) => c.continent));

    const frag = document.createDocumentFragment();

    const card = el('section', 'stats-card');
    card.setAttribute('aria-label', 'Totals');
    const hero = el('div', 'stats-hero');
    const num = el('span', 'hero-num', percent(states.length, places.worldTotal));
    num.append(el('span', 'hero-unit', '%'));
    hero.append(num, el('span', 'hero-label', `of the world's ${places.worldTotal} countries visited`));
    const list = el('ul', 'stats-list');
    const stat = (n, text, cls) => {
      const li = el('li', cls);
      li.append(el('b', null, String(n)), ` ${text}`);
      return li;
    };
    list.append(
      stat(states.length, states.length === 1 ? 'country' : 'countries'),
      stat(cityTotal, cityTotal === 1 ? 'city' : 'cities'),
      stat(continents.size, 'of 7 continents')
    );
    if (wanted.length) list.append(stat(wanted.length, 'want to visit', 'is-want'));
    card.append(hero, bar(states.length / places.worldTotal), list);
    if (others) card.append(el('p', 'stats-note', `Also ${plural(others, 'territory or region', 'territories or regions')} outside the 195.`));
    frag.append(card);

    if (!visited.length && !wanted.length) {
      const empty = el('div', 'empty');
      empty.append(
        el('p', 'empty-title', 'Your map is blank.'),
        el('p', null, 'Tap a country, or search for a city above, then mark it as visited or want to visit.')
      );
      frag.append(empty);
      return frag;
    }

    const groups = new Map();
    for (const c of visited) {
      if (!groups.has(c.continent)) groups.set(c.continent, []);
      groups.get(c.continent).push(c);
    }
    for (const code of CONTINENT_ORDER) {
      const items = groups.get(code);
      if (!items) continue;
      items.sort((a, b) => a.name.localeCompare(b.name));
      const total = places.continentTotal(code);
      const done = items.filter((c) => c.un).length;

      const section = el('section', 'group');
      const head = el('h2', 'group-head');
      head.append(el('span', 'group-name', places.continents[code]));
      if (total) head.append(el('span', 'group-count', `${done} of ${total}`));
      section.append(head);
      if (total) section.append(bar(done / total));
      const ul = el('ul', 'rows');
      for (const c of items) {
        const n = store.cityCount(c.cc, 'visited');
        ul.append(countryRow(c, n ? plural(n, 'city', 'cities') : ''));
      }
      section.append(ul);
      frag.append(section);
    }

    if (wanted.length) {
      wanted.sort((a, b) => a.name.localeCompare(b.name));
      const section = el('section', 'group group-want');
      const head = el('h2', 'group-head');
      head.append(el('span', 'group-name', 'Want to visit'), el('span', 'group-count', plural(wanted.length, 'country', 'countries')));
      const ul = el('ul', 'rows');
      for (const c of wanted) {
        const n = store.cityCount(c.cc, 'want');
        ul.append(countryRow(c, n ? plural(n, 'city', 'cities') : ''));
      }
      section.append(head, ul);
      frag.append(section);
    }
    return frag;
  }

  // Country

  function stamp(c) {
    const id = `stamp-${++uid}`;
    const name = c.name.toUpperCase();
    const size = name.length > 16 ? 7.5 : name.length > 11 ? 9 : 11;
    const wrap = el('div', 'stamp');
    wrap.setAttribute('aria-hidden', 'true');
    wrap.innerHTML = `
      <svg viewBox="0 0 120 120">
        <defs>
          <filter id="${id}-rough"><feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="2" seed="${uid % 9}"/><feDisplacementMap in="SourceGraphic" scale="2.4"/></filter>
          <path id="${id}-top" d="M 21 60 A 39 39 0 0 1 99 60"/>
          <path id="${id}-bottom" d="M 18 66 A 42 42 0 0 0 102 66"/>
        </defs>
        <g filter="url(#${id}-rough)">
          <circle cx="60" cy="60" r="56" fill="none" stroke-width="3.2"/>
          <circle cx="60" cy="60" r="49" fill="none" stroke-width="1.2"/>
          <text font-size="${size}" font-weight="700" letter-spacing="1.4"><textPath href="#${id}-top" startOffset="50%" text-anchor="middle"></textPath></text>
          <text font-size="7" font-weight="600" letter-spacing="1.6"><textPath href="#${id}-bottom" startOffset="50%" text-anchor="middle"></textPath></text>
          <rect x="21" y="50" width="78" height="20" rx="3" fill="none" stroke-width="2"/>
          <text x="60" y="64" text-anchor="middle" font-size="11" font-weight="700" letter-spacing="2">VISITED</text>
        </g>
      </svg>`;
    const paths = wrap.querySelectorAll('textPath');
    paths[0].textContent = name;
    paths[1].textContent = (c.continentName || '').toUpperCase();
    return wrap;
  }

  function wantSticker() {
    const wrap = el('div', 'want-sticker');
    wrap.setAttribute('aria-hidden', 'true');
    wrap.innerHTML =
      '<svg viewBox="0 0 100 100"><path d="m50 8 12 26 28 3-21 19 6 28-25-14-25 14 6-28L10 37l28-3z"/></svg>';
    return wrap;
  }

  function countryView(cc) {
    const c = places.country(cc);
    const status = store.countryStatus(cc);
    const frag = document.createDocumentFragment();

    const back = button('back-btn', '');
    back.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M12 4 6 10l6 6"/></svg>';
    back.append('All countries');
    back.addEventListener('click', () => TJ.app.clearSelection());

    const head = el('header', 'country-head');
    head.append(el('span', 'country-flag', places.flag(cc)), el('h2', 'country-name', c.name));
    head.append(el('p', 'country-meta', [c.continentName, c.capital && `capital ${c.capital}`].filter(Boolean).join(', ')));
    if (status === 'visited') head.append(stamp(c));
    else if (status === 'want') head.append(wantSticker());

    const statusBox = el('div', 'status');
    statusBox.append(TJ.ui.countryToggles(cc));
    if (!c.onMap) statusBox.append(el('p', 'hint', 'Too small to show on this map.'));

    frag.append(back, head, statusBox, citySection(c, 'visited'), citySection(c, 'want'));
    return frag;
  }

  function citySection(c, status) {
    const section = el('section', `block block-${status}`);
    section.append(el('h3', 'block-head', status === 'visited' ? 'Cities visited' : 'Cities to visit'));
    const cities = store.citiesIn(c.cc, status);
    if (cities.length) {
      const ul = el('ul', 'rows');
      for (const city of cities) ul.append(cityRow(city));
      section.append(ul);
    }

    const root = el('div', 'search search-inline');
    root.dataset.status = status;
    root.innerHTML =
      '<svg class="search-icon" viewBox="0 0 20 20" aria-hidden="true"><path d="M10 4v12M4 10h12"/></svg>' +
      '<input type="search" autocomplete="off" spellcheck="false" role="combobox" aria-autocomplete="list" aria-expanded="false">' +
      '<div class="results" role="listbox" hidden></div>';
    const label = status === 'visited' ? `Add a city you've visited` : `Add a city you want to visit`;
    const input = root.querySelector('input');
    input.placeholder = label;
    input.setAttribute('aria-label', `${label} in ${c.name}`);
    section.append(root);
    searches.push({ root, status, cc: c.cc });
    return section;
  }

  function cityRow(city) {
    const li = el('li', 'city-item');
    const main = button(`row city-row is-${city.status}`, '');
    main.innerHTML = PIN;
    main.append(el('span', 'row-name', city.name), el('span', 'row-meta', city.region === city.name ? '' : city.region));
    main.addEventListener('click', () => TJ.app.openCity(city, { fly: true }));
    const remove = button('remove-btn', '');
    remove.setAttribute('aria-label', `Remove ${city.name}`);
    remove.title = 'Remove';
    remove.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="m6 6 8 8M14 6l-8 8"/></svg>';
    remove.addEventListener('click', () => TJ.app.setCityStatus(city, null));
    li.append(main, remove);
    return li;
  }

  // Rendering

  function render() {
    const scrollTop = view.scrollTop;
    const focused = document.activeElement;
    const typing =
      focused && view.contains(focused) && focused.tagName === 'INPUT'
        ? { status: focused.closest('.search-inline')?.dataset.status, value: focused.value }
        : null;

    view.innerHTML = '';
    searches = [];
    view.append(current.kind === 'country' ? countryView(current.cc) : overview());
    view.scrollTop = scrollTop;

    for (const s of searches) {
      const search = TJ.createSearch({
        root: s.root,
        country: () => s.cc,
        onCity: (city) => TJ.app.setCityStatus(city, s.status),
      });
      if (typing && typing.status === s.status) {
        search.input.value = typing.value;
        search.focus();
      }
    }
  }

  store.subscribe(render);

  TJ.panel = {
    showOverview() {
      const changed = current.kind !== 'overview';
      current = { kind: 'overview' };
      render();
      if (changed) view.scrollTop = 0;
    },
    showCountry(cc) {
      const changed = current.cc !== cc;
      current = { kind: 'country', cc };
      render();
      if (changed) view.scrollTop = 0;
    },
  };
})();
