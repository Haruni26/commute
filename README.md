# Commute · Halifax

Explore bus and ferry routes and compare scheduled service in Halifax. Built with Next.js, TypeScript and Leaflet. Use Node 24 and npm. The timetable is included, so Python is only needed to update it.

```sh
npm ci --legacy-peer-deps
npm run dev
```

Open [the map](http://localhost:3000) and [the Route 1 JSON](http://localhost:3000/api/transit?route=1). Use the port printed by Next if different. No API key or database setup is needed. Map tiles and live data require internet access.

## Follow one departure through the stack

1. Select Spring Garden. In your browser's Network panel look for the GET request to `/api/transit?route=1`. Without a route the endpoint returns the route list and overview lines. Selecting a route adds its stops and both directions where available.
2. Start in [route.ts](app/api/transit/route.ts). This HTTP handler reads the query parameter, asks for fresh transit data and returns a JSON snapshot. All upstream URLs are fixed on the server.
3. [live.ts](app/api/transit/live.ts) downloads [vehicle positions](https://gtfs.halifax.ca/realtime/Vehicle/VehiclePositions.pb) and [trip updates](https://gtfs.halifax.ca/realtime/TripUpdate/TripUpdates.pb) concurrently. These are binary Protocol Buffers. The decoder turns them into objects. One process shares a pending request for 20 seconds. Each feed can fail independently. A four-second timeout and a two-minute freshness check limit stale data.
4. [schedule.ts](app/api/transit/schedule.ts) selects services for the Halifax calendar day, including holiday exceptions. Yesterday matters because 25:10 means 1:10 AM the next day. A service date and trip ID identify a run. The stop sequence identifies a particular visit on that run. A matching prediction replaces the scheduled departure. Cancelled trips and skipped stops are excluded when reported.
5. Find `routes[0].directions[0].stops[0].times` in the JSON. Each time is Unix seconds. A null delay means timetable only, zero means a prediction matching the schedule, and 120 means two minutes late. [page.tsx](app/page.tsx) polls every 30 seconds and computes minutes remaining. [Map.tsx](app/Map.tsx) draws the route coordinates. Stars stay in this browser's local storage.

Run `npm test` to see how simulated real-time updates change actual scheduled departures without contacting Halifax. Try changing the test prediction from 90 to 180 seconds and predicting which assertion fails. Run `npm run lint` and `npm run build` before deploying.

## Keep the timetable current

The included extract covers November 30, 2026 through February 21, 2027. Run `npm run refresh` with Python 3 when Halifax publishes a new service period. Restart the server and rebuild deployments. The [importer](scripts/import.py) reads the [GTFS archive](https://gtfs.halifax.ca/static/google_transit.zip), expands calendar exceptions and writes data/halifax.json.gz. To use a downloaded file, run `python3 scripts/import.py path/to/google_transit.zip`.

## Limits and next project

The overview draws a subset of central routes. Detail uses the most common shape per direction. Branch trips may serve only some stops. Verify destination signs before boarding. Route delays use the largest reported next-stop delay across trips, rounded to minutes and displayed from three minutes up. The feed has no uptime guarantee established by this project.

Service gaps sorts the longest interval between consecutive scheduled departures from one representative origin per route, both departures within 8 AM to 6 PM today. Routes with fewer than two qualifying departures are excluded. This misses gaps at the edges of service and alternatives on overlapping routes.

A good next backend exercise is a SQLite table of stop observations keyed by service date, trip ID, stop sequence and observation time. Store scheduled and predicted times separately. Compare observed headways over multiple weeks. Predictions alone cannot establish actual arrivals. Before recommending a fictional ferry, rail or bus line, add boarding counts, population and job accessibility, travel times and operating costs. Compare scenarios against today's network using the same assumptions.

Contains information licenced under the [Open Government Licence—Halifax](https://data-hrm.hub.arcgis.com/pages/open-data-licence). [Halifax static data](https://cdn.halifax.ca/sites/default/files/documents/home/open-data/ODMT_Transit_Static_Scheduling_Data.pdf) and [real-time data](https://cdn.halifax.ca/sites/default/files/documents/home/open-data/ODMT_Transit_Real-time_Scheduling_Data.pdf). Map © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). Review the [tile usage policy](https://operations.osmfoundation.org/policies/tiles/) before public deployment.
