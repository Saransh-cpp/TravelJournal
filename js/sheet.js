/*
 * On phones the journal is a sheet over a full-screen map. It has two
 * positions: lowered (the top part shows) and raised (most of the screen).
 * Drag the handle or the header, swipe up on the lowered page, or tap the
 * handle to switch. On wider screens it is a normal side panel and this does
 * nothing.
 */
(function () {
  const TJ = (window.TJ = window.TJ || {});
  const sheet = document.getElementById('sheet');
  const grip = document.getElementById('sheet-grip');
  const body = document.getElementById('view');
  const phone = window.matchMedia('(max-width: 760px)');

  let raised = false;
  let loweredY = 0; // translateY of the lowered sheet, in px
  let drag = null;
  let swallowClick = false;

  // Height of the lowered sheet: enough for search and the first card.
  function peekHeight() {
    return Math.round(Math.min(330, Math.max(230, window.innerHeight * 0.36)));
  }

  function measure() {
    if (!phone.matches) {
      sheet.style.removeProperty('--lowered-y');
      TJ.map.setInset(0);
      return;
    }
    const peek = peekHeight();
    loweredY = Math.max(0, sheet.offsetHeight - peek);
    sheet.style.setProperty('--lowered-y', `${loweredY}px`);
    TJ.map.setInset(peek);
  }

  function set(open) {
    raised = open;
    sheet.classList.toggle('is-raised', open);
    sheet.style.transform = '';
    grip.setAttribute('aria-expanded', String(open));
    grip.setAttribute('aria-label', open ? 'Show less of the journal' : 'Show more of the journal');
    if (!open) {
      body.scrollTop = 0;
      // Close the on-screen keyboard when the sheet drops to show the map.
      if (phone.matches && sheet.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') {
        document.activeElement.blur();
      }
    }
  }

  // Dragging

  sheet.addEventListener('pointerdown', (e) => {
    if (!phone.matches || (e.pointerType === 'mouse' && e.button !== 0)) return;
    if (e.target.closest('input, .results')) return;
    const onHandle = e.target.closest('.sheet-grip, .sheet-head');
    const onLoweredPage = !raised && e.target.closest('.sheet-body');
    if (!onHandle && !onLoweredPage) return;
    drag = { id: e.pointerId, y0: e.clientY, t0: performance.now(), base: raised ? 0 : loweredY, y: null, moved: false };
  });

  sheet.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dy = e.clientY - drag.y0;
    if (!drag.moved) {
      if (Math.abs(dy) < 6) return;
      drag.moved = true;
      sheet.setPointerCapture(e.pointerId);
      sheet.classList.add('is-dragging');
    }
    drag.y = Math.min(loweredY, Math.max(0, drag.base + dy));
    sheet.style.transform = `translateY(${drag.y}px)`;
  });

  function end(e) {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag;
    drag = null;
    sheet.classList.remove('is-dragging');
    if (!d.moved) return;
    swallowClick = true;
    setTimeout(() => (swallowClick = false), 250);
    const dy = e.clientY - d.y0;
    const speed = dy / Math.max(1, performance.now() - d.t0); // px per ms
    // A flick decides by direction; a slow drag by which position is closer.
    set(Math.abs(speed) > 0.35 ? dy < 0 : (d.y ?? d.base) < loweredY / 2);
  }
  sheet.addEventListener('pointerup', end);
  sheet.addEventListener('pointercancel', end);

  // A drag that ends over a button shouldn't also press it.
  sheet.addEventListener(
    'click',
    (e) => {
      if (!swallowClick) return;
      swallowClick = false;
      e.stopPropagation();
      e.preventDefault();
    },
    true
  );

  grip.addEventListener('click', () => set(!raised));

  // Typing needs room for the results list.
  sheet.addEventListener('focusin', (e) => {
    if (phone.matches && e.target.tagName === 'INPUT') set(true);
  });

  phone.addEventListener('change', () => {
    set(false);
    measure();
  });
  // The on-screen keyboard resizes the window; don't move the map for that.
  window.addEventListener('resize', () => {
    if (document.activeElement?.tagName !== 'INPUT') measure();
  });
  measure();
  set(false);

  TJ.sheet = {
    expand: () => phone.matches && set(true),
    collapse: () => phone.matches && set(false),
    get isPhone() {
      return phone.matches;
    },
  };
})();
