/*
 * Small DOM helpers and the "Visited / Want to visit" buttons shared by the
 * map cards and the journal page.
 */
(function () {
  const TJ = (window.TJ = window.TJ || {});
  const { store } = TJ;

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

  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

  const ICONS = {
    visited: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4.5 10.5c1.4 1.2 2.6 2.6 3.6 4.1 2.2-4.3 4.8-7.7 8.8-11.6"/></svg>',
    want: '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="m10 2.8 2.2 4.6 5 .6-3.7 3.4 1 5-4.5-2.5-4.5 2.5 1-5L2.8 8l5-.6z"/></svg>',
  };

  function toggle(kind, label, pressed, onClick) {
    const b = button(`toggle toggle-${kind}`, '');
    b.innerHTML = ICONS[kind];
    b.append(el('span', null, label));
    b.setAttribute('aria-pressed', String(pressed));
    b.addEventListener('click', onClick);
    return b;
  }

  // Buttons for a country. Pressing the active one removes the country (and
  // its cities); pressing the other switches it. See store.setCountryStatus.
  function countryToggles(cc) {
    const status = store.countryStatus(cc);
    const set = (s) => TJ.app.setCountryStatus(cc, s);
    const group = el('div', 'toggles');
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', 'Country status');
    group.append(
      toggle('visited', 'Visited', status === 'visited', () => set(status === 'visited' ? null : 'visited')),
      toggle('want', 'Want to visit', status === 'want', () => set(status === 'want' ? null : 'want'))
    );
    return group;
  }

  // Buttons for a city. Pressing the active one again removes the city.
  function cityToggles(city) {
    const status = store.cityStatus(city.id);
    const group = el('div', 'toggles');
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', 'City status');
    group.append(
      toggle('visited', 'Visited', status === 'visited', () => TJ.app.setCityStatus(city, status === 'visited' ? null : 'visited')),
      toggle('want', 'Want to visit', status === 'want', () => TJ.app.setCityStatus(city, status === 'want' ? null : 'want'))
    );
    return group;
  }

  TJ.ui = { el, button, plural, countryToggles, cityToggles };
})();
