# Hartford Image Atlas

A public web map for exploring Mapillary image ID locations within **Hartford city, Connecticut**.

**Website:** https://msmahagamage.github.io/hartford-mapillary-image-map/

## What the map includes

- 595,098 unique image locations: 165,767 panoramic and 429,331 nonpanoramic.
- Exact image-ID lookup, clickable locations, UTC capture dates, and links to Mapillary.
- Four views of the data: city overview groups, individual image locations, panoramic locations, and nonpanoramic locations.
- A reference base map of Census roads, street names, water, and the Hartford city boundary.
- Controls for roads and the city outline, plus shareable links to selected image IDs.

The study window is **January 1, 2014, through November 20, 2026, inclusive UTC**. This is Hartford city, not Greater Hartford.

## How to use

1. Open the website and zoom in. Overview circles are grouped counts, not camera positions.
2. At zoom 16 and above, click an individual point to inspect the image ID.
3. Where images overlap, use the image list in the sidebar or search the exact ID.
4. Choose **View image on Mapillary** to open the associated image on the source platform.
5. Copy a location link to share a selected ID with a colleague.

## Base map and hosting

All scripts, map glyphs, roads, water, boundary geometry, and image location tiles are hosted with this website. **No external base-map server, API key, or Mapillary token is needed to view the map.** Links to view an actual image open Mapillary separately.

The image locations use a PMTiles archive. At overview levels, every image contributes to a spatial group. At detailed zoom levels, the archive retains every original image ID. Exact-ID search uses 100 small static index files. This avoids loading the full 400 MB GeoJSON into a browser.

GitHub Actions publishes `site/` to GitHub Pages after a push to `main`.

## Data sources and limitations

**Image metadata:** the saved Mapillary original-geometry `mly1_public` version 2 image layer at zoom 14, extracted for the Hartford city polygon. Metadata includes image IDs and locations, not the actual street-view image files. See [Mapillary vector-tile documentation](https://mapillary.github.io/mapillary-python-sdk/docs/mapillary.config.api/mapillary.config.api.vector_tiles/) and [Mapillary attribution guidance](https://help.mapillary.com/hc/en-us/articles/115001770409-CC-BY-SA-license-for-open-data). This website is not affiliated with Mapillary.

**City boundary:** [US Census Bureau TIGER/Line 2026 Connecticut places](https://www2.census.gov/geo/tiger/TIGER2026/PLACE/tl_2026_09_place.zip), Hartford city GEOID `0937000`.

**Roads:** [US Census Bureau TIGER/Line 2026 All Roads](https://www2.census.gov/geo/tiger/TIGER2026/ROADS/tl_2026_09110_roads.zip), Capitol Planning Region `09110`, clipped to the city and 500 m of nearby context.

**Water:** [US Census Bureau TIGER/Line 2026 Area Water](https://www2.census.gov/geo/tiger/TIGER2026/AREAWATER/tl_2026_09110_areawater.zip), clipped to the same context.

Locations reflect the earlier tile snapshot and its coordinate precision. Some image files may since have been removed or become inaccessible. Points were not snapped to roads. Road lines do not establish imagery coverage. Panoramic status comes from the retained `is_pano` attribute. Four derived directional views have not been generated or hosted here.

## Local preview

```text
python tools/serve_local.py site --port 8898
```

Then open http://127.0.0.1:8898/. The included server supports HTTP byte-range requests for the PMTiles archive.

## Rebuild

The original metadata CSV is not included. A local rebuild requires columns `image_id`, `longitude`, `latitude`, `captured_at_ms`, and `is_pano`, the Hartford boundary GeoJSON, and the Census reference ZIP files above.

```text
python -m pip install -r tools/requirements.txt
python tools/build_map_data.py --metadata PATH_TO_CSV --boundary PATH_TO_HARTFORD_GEOJSON --out site --cache PATH_TO_REFERENCE_ZIPS
```

`data_validation.json` records the checks that every image ID survives archive encoding, overview counts preserve the totals, and all points fall inside the source city boundary. `site/data/summary.json` records counts, provenance, and source checksums.

## Third-party software

MapLibre GL JS 5.7.1 and PMTiles JavaScript 4.5.0 are bundled with their licenses under `site/vendor/`. Noto Sans map glyphs are bundled with their font license under `site/fonts/`. The font glyph file originated from the MapLibre demonstration font distribution. Source data remain subject to their providers’ applicable terms and attribution requirements.
