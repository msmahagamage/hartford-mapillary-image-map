# Hartford Image Atlas

Public Hartford web maps in one repository:

- **Main image map:** https://msmahagamage.github.io/hartford-mapillary-image-map/
- **TIGER vs OSM comparison:** https://msmahagamage.github.io/hartford-mapillary-image-map/hmm-comparison.html
- **HMM road-matching review:** https://msmahagamage.github.io/hartford-mapillary-image-map/hmm-review.html
- **Deprecated parking-overlap experiment:** `parking-review.html` (not suitable for exclusion decisions).

The main map preserves the city image locations and sequence geometry. The current HMM review map compares original and snapped image points, selected TIGER edges, closest-road alternatives, and unresolved cases. It includes sequence/image navigation and local review-note export. Sampling points are not displayed. The earlier parking-overlap experiment is deprecated.

## What the map includes

- 595,098 unique image locations: 165,767 panoramic and 429,331 nonpanoramic.
- Clickable locations, UTC capture dates, and links to Mapillary.
- Individual image locations at all zoom levels, with combined capture-year and panoramic/nonpanoramic filters.
- Purple sequence lines clipped to Hartford city, with separate switches for image points and sequence lines. Year and image-type filters apply to both layers. Click a line to inspect its sequence ID and sequence capture date.
- An Esri street basemap with TIGER road geometry and the Hartford city boundary.
- Controls for roads and the city outline, plus shareable links to selected image IDs.

The study window is **January 1, 2014, through November 20, 2026, inclusive UTC**. This is Hartford city, not Greater Hartford.

## How to use

1. Open the website and choose a capture year or All years.
2. Choose All, Panoramic, or Nonpanoramic, and click a point to inspect its image ID.
3. Where images overlap, zoom in or use the image list in the sidebar.
4. Choose **View image on Mapillary** to open the associated image on the source platform.
5. Copy a location link to share a selected ID with a colleague.

## Base map and hosting

Scripts, map glyphs, city reference roads and water, city/county boundaries, sampling records, and image location tiles are hosted with this website. County-wide street context uses Esri World Street Map online tiles, capped at zoom 18 and overzoomed at closer scales. No API key or Mapillary token is needed to view the map. Links to view an actual image open Mapillary separately.

The image locations use static vector tiles. Each zoom level retains every image ID at each supported zoom, without clustering or sampling. Shareable selected-image links use small static index files. This avoids loading the full 400 MB GeoJSON into a browser.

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

Then open http://127.0.0.1:8898/. The included server serves the static map and vector tiles.

## Rebuild

The original metadata CSV is not included. A local rebuild requires columns `image_id`, `longitude`, `latitude`, `captured_at_ms`, and `is_pano`, the Hartford boundary GeoJSON, and the Census reference ZIP files above.

```text
python -m pip install -r tools/requirements.txt
python tools/build_map_data.py --metadata PATH_TO_CSV --boundary PATH_TO_HARTFORD_GEOJSON --out site --cache PATH_TO_REFERENCE_ZIPS
```

`data_validation.json` records the checks that every image ID survives archive encoding, individual point counts preserve the totals at every zoom, and all points fall inside the source city boundary. `site/data/summary.json` records counts, provenance, and source checksums.

## Third-party software

MapLibre GL JS 5.7.1 and PMTiles JavaScript 4.5.0 are bundled with their licenses under `site/vendor/`. Noto Sans map glyphs are bundled with their font license under `site/fonts/`. The font glyph file originated from the MapLibre demonstration font distribution. Source data remain subject to their providersâ€™ applicable terms and attribution requirements.

## Sequence layer

`data/sequences.geojson` contains 10,346 clipped line components from 5,714 retained tile fragments representing 3,385 distinct sequence IDs. `tools/build_sequence_layer.py` reads the existing retained Northeast sequence parts, verifies their checksums and batch tile IDs, and clips the line geometry to the Hartford city boundary. It preserves the existing geometry and does not join image points or snap lines to roads. Line filters use each source sequence feature’s capture timestamp and panoramic flag; point filters use the corresponding image attributes. Sequence capture years may differ from capture years of individual images in the same sequence. These lines describe supplied sequence geometry, not verified road coverage. `sequence_validation.json` records the source and spatial checks.

## Hartford County sampling layer

The website initially shows the full historical county, with all 52,112 supplied sample records drawn as individual vector circles at every supported zoom. No sample is clustered, subsampled, or shown through a raster overlay. The existing 595,098 Hartford city image locations and city sequence lines remain available with their original filters and controls. Use **Show Hartford city** to return to the city extent. Blue sampling points have priority when clicking overlapping layers; turn the sample layer off to inspect underlying Mapillary images.

`site/data/county-sampling/samples.json` preserves every source sample ID, coordinate, road/point code, road ID, tract value and ZIP code from the supplied `09003.txt`. The source has 52,099 distinct coordinate pairs, including 13 repeated coordinate records. The boundary represents GEOID 09003 from the Census2020 TIGERweb county layer. Of the records, 52,050 fall within or on that polygon and 62 lie outside. Amber points and a review filter expose these records without dropping them. These flags identify records for investigation, not confirmed errors. The county layer is independent of image-year and panoramic filters. Source `cnt`, `image_available`, and `latest_image_date` fields are not used as Mapillary availability evidence and are excluded from the web data.

These are sampling locations, not confirmed available image locations. No sample-to-image availability matching has been performed. `county_sampling_validation.json` records the source SHA-256, checks and boundary query. All original city image and sequence data files remain unchanged.

County boundary service: https://tigerweb.geo.census.gov/arcgis/rest/services/Census2020/tigerWMS_Census2020/MapServer/82

## County-wide TIGER roads

The **TIGER roads (2026)** switch controls a separate vector layer of US Census Bureau TIGER/Line 2026 All Roads, including road-name labels at close scales. The **Street basemap** switch controls the online background independently. Turn off sampling points and city imagery to inspect the road geometry and click a road for its LINEARID, MTFCC road class and name. Image-year and panoramic filters do not filter reference roads.

Connecticut now distributes county-level TIGER files by nine planning regions. `tools/build_county_roads.py` downloads all nine 2026 road files, clips the roads to the historical Hartford County 09003 polygon used by the sample, and removes exact duplicate parts with matching LINEARID, name, MTFCC and normalized geometry. It preserves all road classes and does not simplify geometry or snap sampling/image points to roads. Empty and point-only boundary intersections are excluded from this line layer. Source ZIPs remain in the ignored build cache. `county_roads_validation.json` records the source URLs, SHA-256 checksums and output counts. This county-wide layer supersedes the city-only road display; the original city road file remains unchanged.

Official source directory: https://www2.census.gov/geo/tiger/TIGER2026/ROADS/

## Distance ruler

Select **Ruler**, then click two map locations. The result displays the spherical great-circle distance in metres, calculated with MapLibre's `LngLat.distanceTo` method. It is a straight-line geographic distance, not distance along a road or sequence. Endpoints use the clicked coordinates and are not snapped to nearby features. A third map click begins a new two-point measurement. Select **Ruler** again to disable measurement and clear its endpoints and line. Normal feature inspection resumes when the ruler is off. Double-click zoom is temporarily disabled while measuring and restored to its prior setting afterward.

## Long coordinate-step review

The **Highlight steps ≥1 km** switch draws red overlays on individual straight steps between consecutive coordinates of the retained sequence fragments. It does not select lines by total sequence length, snap geometry to roads, or remove any records. Highlighting is independent of the full purple sequence-line switch, so the flagged steps can be viewed alone. Capture-year and panoramic/nonpanoramic filters apply to the overlays and their displayed count. Click a red overlay for the source-step length, its visible length inside the city, sequence ID and date. Disable the ruler to inspect features.

`tools/build_long_step_layer.py` verifies the existing sequence GeoJSON checksum and five retained-source Parquet checksums, evaluates WGS84 ellipsoidal distances between original consecutive retained-fragment coordinates, flags distances >=1,000 metres, and only then clips the selected step to Hartford city. City clipping can leave a visible part shorter than 1,000 metres. The saved snapshot has 22 such source steps with visible portions inside the city, across 13 sequence IDs. These are source-fragment steps, not necessarily individual-image-to-image distances. Tile-fragment counts are not an estimate of independent GPS failures. Flags identify geometry for review and do not prove a capture/GPS error. `long_step_validation.json` records counts, source verification and the unchanged base-sequence checksum.

Use **Next** and **Previous** below the long-step switch to review matching source steps one at a time. The map zooms to each visible city portion, adds a yellow outline, and displays the source length, sequence date, and sequence ID. Navigation follows the current year and image-type filters, stops at each end, and counts each source step once even if clipping splits it. Selecting Next enables highlights; switching highlights off clears the review selection.

The current map omits the county sampling-point layer and its controls. The Esri street basemap remains visible inside and outside the city; the opaque city fill and water overlay are omitted. Panoramic locations use green, nonpanoramic locations use red, and long steps use black (yellow outline for the step under review). The map legend is vertical in the bottom-right corner. Source sampling files remain archived in the repository.

## Deprecated parking and access experiment (do not use for exclusions)

The review map uses mapped OSM parking polygons and 10 m buffers around parking aisles and driveways. Generic service/restricted access roads are an optional category, disabled by default. Candidate points receive an amber outline; candidate line portions are amber. Categories can overlap. The map reuses the original image vector tiles and stores only review flags for affected image IDs. It preserves individual points, has no clustering, and includes every Hartford image ID in the original map.

The geographic screen is intentionally broader than Notebook 04's distance-competition classification. Nearby street imagery can be flagged, so inspect the examples before adopting exclusions. Current OSM data may differ from historical imagery. Areas are ordered by their all-year candidate image count; year/type filters change the global comparison counts, not that ordering. Only line portions overlapping a selected review region are hidden in the remaining-data preview. Neither preview modes nor local review notes modify source data. Browser notes are local and must be exported to share; they are not synchronized through GitHub.

Rebuild: `python tools/build_parking_review.py` (requires the sibling Hartford Python helper and cached OSM snapshot). Provenance and source fingerprints are in `site/data/parking-review/summary.json`. The script verifies length conservation across line partitions and preserves the original sequence-file fingerprint. OSM context and resulting review flags are derived from **© OpenStreetMap contributors**, licensed under the **ODbL**: https://www.openstreetmap.org/copyright . Source issues are recorded in `qa/parking_review_osm_geometry_issues.csv`.

## HMM road-matching review

The current matching workflow is in **[notebooks/03_hmm_match_hartford_images.ipynb](notebooks/03_hmm_match_hartford_images.ipynb)**. All Python calculations and the website-export code are inside that notebook, including the HTML template. No local Python helper is required. The two earlier distance/heading and OSM-screening notebooks are superseded.

The model uses TIGER/Line 2026 All Lines (09110) junction IDs, a 3 km routing margin, candidate-position distance emissions, normalized network-distance transition probabilities, an unmatched state, and Viterbi decoding. Complete-path score competition supplies a provisional review diagnostic, not calibrated accuracy probabilities. Routing is undirected and does not model one-way or turn restrictions. Image traces split at invalid time order, duplicate timestamps, long gaps, and implausible movements. Current-network/history differences and missing access roads remain limitations.

The map covers all selected image observations and loads one contributor/sequence group at a time. Next/Previous controls review sequences or individual image IDs. Filters expose model-matched, review, unmatched, and HMM-versus-closest-road cases. Original and snapped coordinates remain separate. Blue edges indicate assignments, not full-length coverage. Gray connectors indicate snapping displacement, not travel paths. The original map and original datasets remain available. No parking polygon exclusion is applied. Browser review notes remain local unless exported.

Model provenance and parameters are in `site/data/hmm-review/manifest.json`. The review dataset is exported from a full Hartford run, not a random image sample. The network is not a replacement for a separately defined TIGER completeness denominator. Validate a stratified sample and assess parameter sensitivity before manuscript use. The abandoned parking-overlap preview is retained only as a deprecated experiment; it should not inform removal decisions.

## TIGER versus OSM comparison

[notebooks/04_compare_hmm_tiger_osm.ipynb](notebooks/04_compare_hmm_tiger_osm.ipynb) contains all Python calculations and the complete synchronized comparison-page template. It reruns both graphs on identical Hartford observations and settings, preserving original coordinates and the completeness-denominator choice. TIGER uses 2026 All Lines junctions. OSM uses shared-node topology and a cached, fingerprinted Overpass motor-road snapshot, including service/access roads. No parking polygons are used. Both graphs use undirected routing and do not enforce one-way or turn restrictions.

The comparison map lets users select a sequence and step through identical image IDs in both panels. Click original or snapped points, or use the prominent **Open original Mapillary image** button, to inspect the actual street-view imagery. Filters expose positions more than 10 m apart, OSM-only or TIGER-only estimates, neither-estimate cases, and nearby paired positions. Nearby positions do not prove the same road, and differing positions can reflect alignment differences. Review notes stay in the browser until exported.

The same six-candidate cap affects the denser OSM network more often; truncation counts are displayed. Model match/review counts, smaller snapping distances and spatial agreement are not validated accuracy. Use stratified visual validation and assess candidate-cap sensitivity before choosing a network. Complete edge highlights represent model assignments, not complete image coverage along those edges. OSM-derived context/data: © OpenStreetMap contributors, ODbL, https://www.openstreetmap.org/copyright .


## Hartford TIGER HMM review

[Open the TIGER-only review](https://msmahagamage.github.io/hartford-mapillary-image-map/reference-review.html). The active pilot now uses notebook 03's TIGER HMM exclusively; OSM is not used in selection, the review map, or its CSV. It contains 100 traces and 1,155 review images: 60 sequence-uniform random traces and 40 difficult TIGER HMM cases. Each original sequence appears once, and short traces are outside this pilot. Random/challenge groups and tuning/test groups remain separate. HMM estimates are initially visible; reviewing them is recorded.

- [05_select_hartford_reference_candidates.ipynb](notebooks/05_select_hartford_reference_candidates.ipynb): select TIGER HMM review examples and export the self-contained webpage.
- [06_validate_hartford_reference_reviews.ipynb](notebooks/06_validate_hartford_reference_reviews.ipynb): validate the downloaded TIGER-only review CSV.

Click an original Mapillary image link, review the TIGER assignment, select a reference road if known, then save. Download review CSV after each session. Reviews stay in browser storage and downloaded files; they are not uploaded. A new sample ID keeps previous comparison reviews separate. Candidate lists are a review aid, not automatically correct road assignments.

## Hartford city sampling: GSV and Mapillary

[Open the side-by-side sampling map](https://msmahagamage.github.io/hartford-mapillary-image-map/sampling-comparison.html).

1. [07_select_hartford_sample_images.ipynb](notebooks/07_select_hartford_sample_images.ipynb) clips the county sample to Hartford city and selects Mapillary IDs. Default: minimum distance within 50 m, newest capture for distance ties within 0.001 m. A separate newest-within-radius alternative is retained. Original coordinates are used; existing TIGER HMM attributes are joined for review, and proximity does not prove road coverage.
2. [08_build_hartford_sampling_comparison_map.ipynb](notebooks/08_build_hartford_sampling_comparison_map.ipynb) exports synchronized maps and CSV downloads. Image points are colored by sample-to-image distance.

Current snapshot: 2,655 city sampling points, 1,872 with a Mapillary candidate within 50 m. This is proximity availability in the downloaded city archive, not a completeness estimate. Boundary samples require care because the image archive is clipped to the city.

The GSV panel now uses **E_drive_all_image_ids.csv**, the provided national image-file index (28,764,661 rows). Notebook 07 streams and caches Hartford County entries, parses latitude/longitude from the image filenames, excludes 142 log-directory entries by default, and matches the closest file location within 50 m. It retains 44,800 county file locations. For Hartford city, 2,550 of 2,655 samples have a GSV file location within 50 m, including 2,548 coordinate coincidences within 1 mm. The source filename coordinates coincide with the sampling grid and are not independently verified panorama camera positions. They are not Google panorama IDs and have no capture dates. Dates remain unknown; the original sampling-table date is preserved separately. Street View links search the supplied location and may show a different capture from the archived file. No key or new API request is needed for this file-based matching. The national index and archived images are not uploaded; the map publishes the selected location records and CSV results.

[Selection CSV](site/data/sample-image-comparison/sample_image_selection.csv) · [City sample CSV](site/data/sample-image-comparison/hartford_city_samples.csv). Import IDs as Text in spreadsheets.
