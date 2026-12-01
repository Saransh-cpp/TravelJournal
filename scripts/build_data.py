"""Build the compact data files the site loads from /data.

Inputs (download into one folder, then pass it as --raw):
  https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/countries-50m.json
  https://download.geonames.org/export/dump/countryInfo.txt
  https://download.geonames.org/export/dump/admin1CodesASCII.txt
  https://download.geonames.org/export/dump/cities5000.zip   (unzipped to cities5000.txt)

Usage:
  python3 -I scripts/build_data.py --raw /path/to/raw --out data
"""

import argparse
import json
import os
import unicodedata

CONTINENTS = {
    "AF": "Africa", "AS": "Asia", "EU": "Europe", "NA": "North America",
    "OC": "Oceania", "SA": "South America", "AN": "Antarctica",
}

# Territories that GeoNames lists separately but the map draws as part of
# another country's shape. Cities there count toward the parent country.
PARENT = {
    "GF": "FR", "GP": "FR", "MQ": "FR", "RE": "FR", "YT": "FR",
    "BQ": "NL", "SJ": "NO", "BV": "NO", "CX": "AU", "CC": "AU", "UM": "US",
}

# Map shapes without an ISO numeric id.
UNNAMED_SHAPES = {
    "Somaliland": "SO", "Kosovo": "XK", "N. Cyprus": "CY",
    "Indian Ocean Ter.": "AU",
}

# The 193 UN member states plus the two observer states (Vatican City and
# Palestine). Used for "% of the world's countries".
UN_STATES = set("""
DZ AO BJ BW BF BI CV CM CF TD KM CG CD CI DJ EG GQ ER SZ ET GA GM GH GN GW KE
LS LR LY MG MW ML MR MU MA MZ NA NE NG RW ST SN SC SL SO ZA SS SD TZ TG TN UG
ZM ZW
AF AM AZ BH BD BT BN KH CN CY GE IN ID IR IQ IL JP JO KZ KW KG LA LB MY MV MN
MM NP KP OM PK PH QA SA SG KR LK SY TJ TH TL TR TM AE UZ VN YE
AL AD AT BY BE BA BG HR CZ DK EE FI FR DE GR HU IS IE IT LV LI LT LU MT MD MC
ME NL MK NO PL PT RO RU SM RS SK SI ES SE CH UA GB
AG AR BS BB BZ BO BR CA CL CO CR CU DM DO EC SV GD GT GY HT HN JM MX NI PA PY
PE KN LC VC SR TT US UY VE
AU FJ KI MH FM NR NZ PW PG WS SB TO TV VU
VA PS
""".split())
assert len(UN_STATES) == 195, len(UN_STATES)

OBSOLETE = {"CS", "AN"}
SKIP_FEATURES = {"PPLX", "PPLH", "PPLQ", "PPLW", "PPLCH"}
SHORT_NAMES = {
    "XK": "Kosovo", "US": "United States", "GB": "United Kingdom",
    "CD": "DR Congo", "CG": "Congo", "KR": "South Korea", "KP": "North Korea",
    "VA": "Vatican City", "MK": "North Macedonia", "PS": "Palestine",
    "NL": "Netherlands", "TL": "Timor-Leste",
}


def fold(text):
    """Lowercase and strip accents, matching normalize() in js/places.js."""
    text = unicodedata.normalize("NFD", text.lower())
    return "".join(ch for ch in text if not unicodedata.combining(ch))


def read_tsv(path):
    with open(path, encoding="utf-8") as f:
        for line in f:
            if line.startswith("#") or not line.strip():
                continue
            yield line.rstrip("\n").split("\t")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--raw", required=True)
    ap.add_argument("--out", required=True)
    args = ap.parse_args()
    raw, out = args.raw, args.out

    # Countries
    countries = {}
    numeric = {}
    for p in read_tsv(os.path.join(raw, "countryInfo.txt")):
        cc = p[0]
        if cc in OBSOLETE or cc in PARENT:
            continue
        name = SHORT_NAMES.get(cc, p[4].strip())
        countries[cc] = {
            "cc": cc, "name": name, "capital": p[5].strip(),
            "continent": p[8], "area": float(p[6] or 0),
        }
        numeric[p[2].zfill(3)] = cc

    # World shapes: replace numeric ids with ISO alpha-2 codes
    with open(os.path.join(raw, "countries-50m.json"), encoding="utf-8") as f:
        world = json.load(f)
    on_map = set()
    for g in world["objects"]["countries"]["geometries"]:
        name = g.get("properties", {}).get("name", "")
        cc = numeric.get(g.get("id")) if g.get("id") else UNNAMED_SHAPES.get(name)
        g["id"] = cc  # None for disputed areas with no single owner
        g["properties"] = {}
        if cc:
            on_map.add(cc)
    del world["objects"]["land"]

    # Admin regions (states, provinces)
    admin = {}
    for p in read_tsv(os.path.join(raw, "admin1CodesASCII.txt")):
        admin[p[0]] = p[1]

    # Cities
    rows = []
    admin_names = []
    admin_index = {}
    for p in read_tsv(os.path.join(raw, "cities5000.txt")):
        if p[7] in SKIP_FEATURES:
            continue
        cc = PARENT.get(p[8], p[8])
        if cc not in countries:
            continue
        region = admin.get(f"{p[8]}.{p[10]}", "")
        if region not in admin_index:
            admin_index[region] = len(admin_names)
            admin_names.append(region)
        name = p[1].replace("|", " ")
        ascii_name = p[2] if p[2] and p[2].lower() != fold(name) else ""
        rows.append((
            int(p[14] or 0), p[0], name, ascii_name, cc, admin_index[region],
            round(float(p[4]), 3), round(float(p[5]), 3),
            1 if p[7] == "PPLC" else 0,
        ))
    rows.sort(key=lambda r: -r[0])  # most populous first
    lines = [
        "|".join(str(x) for x in (r[1], r[2], r[3], r[4], r[5], r[6], r[7], r[0], r[8]))
        for r in rows
    ]

    os.makedirs(out, exist_ok=True)
    with open(os.path.join(out, "world.js"), "w", encoding="utf-8") as f:
        f.write("window.TJ_WORLD=")
        json.dump(world, f, separators=(",", ":"))
        f.write(";\n")

    clist = [
        [c["cc"], c["name"], c["continent"], c["capital"], c["area"],
         1 if c["cc"] in on_map else 0, 1 if c["cc"] in UN_STATES else 0]
        for c in sorted(countries.values(), key=lambda c: c["name"])
    ]
    with open(os.path.join(out, "countries.js"), "w", encoding="utf-8") as f:
        f.write("window.TJ_CONTINENTS=")
        json.dump(CONTINENTS, f, separators=(",", ":"))
        f.write(";\nwindow.TJ_COUNTRY_PARENT=")
        json.dump(PARENT, f, separators=(",", ":"))
        f.write(";\nwindow.TJ_COUNTRIES=")
        json.dump(clist, f, separators=(",", ":"), ensure_ascii=False)
        f.write(";\n")

    with open(os.path.join(out, "cities.js"), "w", encoding="utf-8") as f:
        f.write("// id|name|asciiName|country|regionIndex|lat|lon|population|isCapital\n")
        f.write("window.TJ_CITIES={regions:")
        json.dump(admin_names, f, separators=(",", ":"), ensure_ascii=False)
        f.write(",rows:")
        json.dump("\n".join(lines), f, ensure_ascii=False)
        f.write("};\n")

    missing = UN_STATES - set(countries)
    assert not missing, f"UN states missing from GeoNames data: {missing}"
    print(f"countries: {len(clist)} ({len(on_map)} on map, {len(UN_STATES)} UN states), "
          f"cities: {len(rows)}, regions: {len(admin_names)}")


if __name__ == "__main__":
    main()
