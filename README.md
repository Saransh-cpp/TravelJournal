# Travel journal

A personal sketchbook map of the places you've been. Open `index.html` in a browser. There's no build step and no server.

- Drag and scroll the map like any web map. It wraps around sideways forever.
- Click a country to open it. Its visited cities appear on the map as pins, along with its biggest cities.
- Click a city on the map, or search for one, to mark it visited. That colors in its country.
- Zooming in shows the biggest cities of each country in view (up to ten). Smaller towns never appear on their own, but search finds them, including villages, using the free Open-Meteo geocoder (this needs an internet connection).
- Stats show the share of the world's 195 countries (UN members and observers) you've visited, plus counts by continent.

Your journal is stored in this browser's `localStorage`, so each browser keeps its own copy. Use **Export** to save a backup file and **Import** to merge one back in.

## Files

```
index.html
css/style.css
js/store.js      journal data in localStorage
js/places.js     countries, cities, search
js/map.js        MapLibre map, country colors, pins and labels
js/search.js     search box component
js/panel.js      journal page: overview and country view
js/app.js        wiring, city card, export/import
data/            generated from GeoNames and Natural Earth (world-atlas)
vendor/          MapLibre GL 5.24 (BSD-3), d3 7.9, topojson-client 3.1
fonts/           Poppins (SIL Open Font License)
scripts/build_data.py
```

MapLibre is pinned to 5.x because version 6 ships only as ES modules, which browsers won't load from a page opened straight off the disk.

## Rebuilding the data

Download the files listed at the top of `scripts/build_data.py` into one folder, then run:

```
python3 -I scripts/build_data.py --raw /path/to/that/folder --out data
```

City data © GeoNames (CC BY 4.0). Country shapes from Natural Earth (public domain).
