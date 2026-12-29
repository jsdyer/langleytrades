# Langley Trades

[Open Langley Trades](https://coolcode.ca/langleytrades/) to search the Township of Langley business-licence file by trade, name or street.

<!-- coolcode:guide -->
Try 19705 Fraser Hwy to explore the licences at one location. Where licences share a dot, use the list to switch between them. Complete numbers open your dialler. A missing entry in a partial file cannot establish a closure.
<!-- /coolcode:guide -->

## Reading a file

The page reads the newest saved capture. A full capture is the whole public licence layer. The results show the file's retrieval time in Pacific time. The previous-only view shows the earlier file's date. Comparison requires two full captures. It matches each listing by business name, unit, house, street and licence description together. An address change can appear on both sides. Differences alone do not establish openings or closures.

[General contractor · exact trade](https://coolcode.ca/langleytrades/?q=GENERAL+CONTRACTOR&exact=1) matches the entire licence description, ignoring case and extra spaces. Uncheck **Exact trade only** to include text from names, streets and industry classifications. In the file saved on December 4, 2026, 97 rows had this exact trade. Of those, 79 had OUT OF TOWN in the street field and 14 of those 79 had no phone number. The page recalculates these totals from matching rows. Several rows may share a business name.

Before relying on a quote, check with the [Township licence office](https://www.tol.ca/services/business-licences) or the municipality that issued an [inter-municipal licence](https://www.tol.ca/services/inter-municipal-business-licence). The saved file alone cannot authenticate a caller or establish coverage for a particular job. Whether the public layer includes every licence issued elsewhere is unknown.

The Township directory is updated around the start of each month. Out-of-town licences and rows with no community stay in the list. A dot is drawn only when the file already has a latitude and longitude.

[Open 19705 Fraser Hwy](https://coolcode.ca/langleytrades/?q=19705+Fraser+Hwy#map) to inspect a shared location. Copy **Link to this search** for any query. It carries the text, exact trade, community and comparison filters in the URL. A shared search uses the newest file, so results can change. If the search has one mapped location, the map link opens its popup automatically.

The map groups matching licences at identical coordinates. Choose the business before calling. The table and popups offer call links for recognizable complete North American numbers, including explicit extensions. Short or ambiguous entries stay as published. No area code is inferred. If the field is blank, the page says “No phone listed”.

## Source

The catalogue reads `retrieved_at` from the published `data/status.json`. The build converts the original capture identifier to an ISO timestamp and keeps both fields. The date tells you when CoolCode retrieved the file.

[Township of Langley business licences](https://data-tol.opendata.arcgis.com/datasets/c80ce8a03364426aa301ca888f149272), Open Government Licence – Township of Langley. No API key. The query is the public feature layer. Home-business streets that the Township publishes are shown as published and are not geocoded further. Streets on the map are [OpenFreeMap](https://openfreemap.org/) Positron, from OpenStreetMap, drawn with MapLibre GL 5.15.0 in `web/vendor/` (BSD-3-Clause).

## Expand or customize

Defaults live in [web/config.json](web/config.json). `query` is the search the page opens with. The `trades` buttons use the broad search. Visitors can type roofing or any other term, or use the exact trade option with any published description. `retain` is how many monthly files to keep. `mapStyle` is the street-map style URL. The offline build versions the controller, model and stylesheet by content to refresh previously cached resources.

```sh
python3 scripts/refresh.py
```

That rewrites `web/data/captures/`, `web/data/index.json` and `web/data/status.json`. If the layer returns an error or fewer than 1,000 named licences, the previous file stays. On GitHub, run **Refresh licence file**. The schedule is the 3rd of each month at 15:17 UTC. Pushing ordinary code does not collect a new file.

Publish by enabling **Settings → Pages → GitHub Actions** and pushing to `main`. Check `https://coolcode.ca/langleytrades/`. After it is up, copy `tool.json` into `data/tools.json` in [jsdyer/jsdyer.github.io](https://github.com/jsdyer/jsdyer.github.io) and run `scripts/sync_guides.py --tool langleytrades` there before regenerating the hub README.

```sh
node --test tests/*.test.mjs
python3 -m unittest discover -s tests -v
python3 scripts/build.py
```

<!-- schedule-reliability -->
## Schedule reliability

GitHub Actions schedules refreshes through [refresh.yml](.github/workflows/refresh.yml). GitHub can disable public schedules after 60 days of inactivity. The weekly [schedule guard](.github/workflows/schedule-guard.yml) asks GitHub to keep the listed workflows and the guard itself enabled. It can restore workflows disabled for inactivity, respects manual disables and never collects data.

The [CoolCode VPS watchdog](https://github.com/jsdyer/jsdyer.github.io/tree/main/services/refresh-watchdog) checks the central registry every five minutes. With GitHub App access, it can request an overdue run through GitHub Actions after a grace period. A dispatch alone does not confirm publication. Compare the [run history](https://github.com/jsdyer/langleytrades/actions) with the [published freshness data](https://coolcode.ca/langleytrades/data/status.json).
<!-- /schedule-reliability -->

## Published freshness

The build adds `data/status.json.retrieved_at`, an ISO 8601 rendering of the existing capture time. Capture identifiers and filenames stay unchanged. The watchdog reads this field; rebuilding never advances it.
