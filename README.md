# Travel journal

A personal sketchbook map of the places you've been and want to go. Open `index.html` in a browser. There's no build step and no server.

- Drag and scroll the map like any web map. It wraps around sideways forever.
- Click or tap a country to get its card, where you mark it **Visited** or **Want to visit**. With a mouse, hovering also shows its name and status.
- Click a city on the map, or search for one, to get the same two choices. A city marks its country too: visited cities make it visited; want-to-visit cities make it want-to-visit unless you've already been. Visited takes priority.
- Press a country's active button to remove it, or the other button to switch it. Its cities follow: removing a country removes its cities, and switching it to want-to-visit turns its visited cities into want-to-visit ones. Every change can be undone from the message that appears.
- Visited countries are peach with pencil hatching; want-to-visit countries are plain lilac. City pins are red (visited) and violet (want to visit).
- Zooming in shows the biggest cities of each country in view (up to ten). Smaller towns never appear on their own, but search finds them, including villages, using the free Open-Meteo geocoder (this needs an internet connection).
- Stats show the share of the world's 195 countries (UN members and observers) you've visited, plus counts by continent.
- On phones the map fills the screen and the journal is a sheet over it. Drag or tap its handle to switch between lowered and raised.

Your journal is stored in this browser's `localStorage`, so each browser keeps its own copy. Use **Export** to save a backup file and **Import** to merge one back in.

## Files

```
index.html
css/style.css
js/store.js      journal data in localStorage (migrates older saves)
js/places.js     countries, cities, search
js/map.js        MapLibre map, country colors, pins and labels
js/search.js     search box component
js/panel.js      journal page: overview and country view
js/app.js        wiring, map cards, export/import
js/ui.js         shared helpers and the Visited / Want to visit buttons
js/sheet.js      phone layout: the journal sheet over the map
data/            generated from GeoNames and Natural Earth (world-atlas)
vendor/          MapLibre GL 5.24 (BSD-3), d3 7.9, topojson-client 3.1
fonts/           Poppins (SIL Open Font License)
scripts/build_data.py
```

MapLibre is pinned to 5.x because version 6 ships only as ES modules, which browsers won't load from a page opened straight off the disk.

## Publishing on GitHub Pages

`.github/workflows/pages.yml` deploys the site on every push to `main`. It publishes only `index.html`, `css`, `js`, `data`, `vendor` and `fonts`.

1. In the repo, open Settings → Pages and set Source to **GitHub Actions** (one time).
2. Push to `main`. The site appears at `https://<user>.github.io/<repo>/`.

Journal data doesn't move with the site. Export from the copy you've been using and Import on the published one.

## Rebuilding the data

Download the files listed at the top of `scripts/build_data.py` into one folder, then run:

```
python3 -I scripts/build_data.py --raw /path/to/that/folder --out data
```

City data © GeoNames (CC BY 4.0). Country shapes from Natural Earth (public domain).
