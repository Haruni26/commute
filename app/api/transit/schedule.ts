import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import type { getLive } from "./live";

type Point = [number, number];
type Trip = {
  id: string;
  service: string;
  direction: number;
  shape: string;
  calls: [sequence: number, stop: string, seconds: number, noPickup: boolean][];
};
type Route = { id: string; name: string; ferry: boolean; trips: Trip[] };
type Schedule = {
  days: Record<string, string[]>;
  routes: Route[];
  stops: Record<string, { id: string; name: string; point: Point }>;
  shapes: Record<string, Point[]>;
};
type Live = Awaited<ReturnType<typeof getLive>>;
type Departure = { time: number; delay: number | null };

const data: Schedule = JSON.parse(
  gunzipSync(readFileSync(process.cwd() + "/data/halifax.json.gz")).toString(),
);
data.routes.sort((a, b) => a.id.localeCompare(b.id, "en", { numeric: true }));

const dateFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Halifax",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});
function localTime(seconds: number) {
  const parts = Object.fromEntries(
    dateFormat
      .formatToParts(seconds * 1000)
      .map((p) => [p.type, Number(p.value)]),
  );
  return (
    Date.UTC(
      parts.year,
      parts.month - 1,
      parts.day,
      parts.hour,
      parts.minute,
      parts.second,
    ) / 1000
  );
}

// GTFS measures from local noon minus 12 hours. Yesterday can have trips after 24:00.
export function serviceDays(now: number) {
  const midnight = Math.floor(localTime(now) / 86400) * 86400;
  return [-1, 0, 1].map((offset) => {
    const day = midnight + offset * 86400;
    const date = new Date(day * 1000)
      .toISOString()
      .slice(0, 10)
      .replaceAll("-", "");
    const noon = day + 43200;
    return {
      date,
      start: day + (noon - localTime(noon)),
      services: new Set(data.days[date]),
    };
  });
}

function patterns(route: Route) {
  const groups = new Map<string, Trip[]>();
  for (const trip of route.trips) {
    const key = trip.direction + "/" + trip.shape;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(trip);
  }
  return [...groups.values()]
    .sort((a, b) => b.length - a.length)
    .map((group) => group[0]);
}
const typical = new Map(data.routes.map((route) => [route, patterns(route)]));

const tripsById = new Map(
  data.routes.flatMap((route) =>
    route.trips.map((trip) => [trip.id, { route: route.id, trip }] as const),
  ),
);

export function snapshot(id: string | null, live: Live, now: number) {
  const days = serviceDays(now);
  const today = days[1];
  const routes = data.routes.map((route) => {
    const { id: code, name, ferry } = route;
    const vehicles = live.vehicles.filter((v) => v.route === code).map((v) => {
      const match = v.tripId ? tripsById.get(v.tripId) : undefined;
      const trip = match?.route === code ? match.trip : undefined;
      return {
        ...v,
        direction: trip?.direction ?? v.direction ?? null,
        destination: trip ? data.stops[trip.calls.at(-1)![1]].name : null,
      };
    });
    const variants = typical.get(route)!;
    const main = variants[0];
    const origin = main.calls[0][1];
    const times: number[] = [];
    const departures = new Map<string, Departure[]>();
    let worst = 0;
    for (const trip of route.trips) {
      if (
        today.services.has(trip.service) &&
        trip.direction === main.direction
      ) {
        const call = trip.calls.find((c) => c[1] === origin && !c[3]);
        if (call && call[2] >= 8 * 3600 && call[2] <= 18 * 3600)
          times.push(call[2]);
      }
      for (const day of days) {
        if (!day.services.has(trip.service)) continue;
        const update = live.updates.get(day.date + "/" + trip.id);
        if (update?.trip.scheduleRelationship === 3) continue; // canceled
        const predictions = update?.stopTimeUpdate ?? [];
        const next = predictions.find(
          (p) => Number(p.departure?.time ?? p.arrival?.time) >= now,
        );
        worst = Math.max(
          worst,
          next?.departure?.delay ?? next?.arrival?.delay ?? 0,
        );
        if (id !== code) continue;
        for (const [seq, stop, seconds, noPickup] of trip.calls) {
          if (noPickup) continue;
          const change = predictions.find(
            (p) => p.stopSequence === seq && (!p.stopId || p.stopId === stop),
          );
          if (change?.scheduleRelationship === 1) continue; // skipped
          const event = change?.departure;
          const scheduled = day.start + seconds;
          const time = Number(event?.time) || scheduled + (event?.delay ?? 0);
          if (time < now - 15) continue;
          const key = trip.direction + "/" + stop;
          if (!departures.has(key)) departures.set(key, []);
          departures
            .get(key)!
            .push({ time, delay: event ? time - scheduled : null });
        }
      }
    }
    times.sort((a, b) => a - b);
    let gap = null;
    for (let i = 1; i < times.length; i++) {
      const minutes = Math.round((times[i] - times[i - 1]) / 60);
      if (!gap || minutes > gap.minutes)
        gap = {
          minutes,
          from: today.start + times[i - 1],
          to: today.start + times[i],
          stop: data.stops[origin].name,
          direction: main.direction,
        };
    }
    const directions = variants
      .filter(
        (t, i) => variants.findIndex((v) => v.direction === t.direction) === i,
      )
      .map((t) => ({
        direction: t.direction,
        vehicles: vehicles.filter((v) => v.direction === t.direction),
        destination: data.stops[t.calls.at(-1)![1]].name,
        line:
          code === id ||
          (!id &&
            (ferry || ["1", "2", "3", "4", "5", "8"].includes(code)) &&
            t === main)
            ? data.shapes[t.shape]
            : [],
        stops:
          code === id
            ? t.calls.map(([, stop]) => ({
                ...data.stops[stop],
                times: (departures.get(t.direction + "/" + stop) ?? [])
                  .sort((a, b) => a.time - b.time)
                  .slice(0, 3),
              }))
            : [],
      }));
    return {
      id: code,
      name,
      ferry,
      directions,
      gap,
      delay: Math.round(worst / 60),
      vehicles,
    };
  });
  return {
    now,
    routes,
    covered: today.services.size > 0,
    positions: live.positions,
    predictions: live.predictions,
  };
}
export type Network = ReturnType<typeof snapshot>;
export type Line = Network["routes"][number];
