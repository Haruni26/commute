import { transit_realtime as gtfs } from "gtfs-realtime-bindings";

async function readFeed(path: string) {
  try {
    const response = await fetch("https://gtfs.halifax.ca/realtime/" + path, {
      cache: "no-store",
      signal: AbortSignal.timeout(4000),
    });
    if (!response.ok) throw new Error(String(response.status));
    const feed = gtfs.FeedMessage.decode(
      new Uint8Array(await response.arrayBuffer()),
    );
    if (Math.abs(Date.now() / 1000 - Number(feed.header.timestamp)) <= 120)
      return feed;
  } catch (error) {
    console.warn("Halifax feed unavailable", path, error);
  }
}

async function download() {
  const [positions, predictions] = await Promise.all([
    readFeed("Vehicle/VehiclePositions.pb"),
    readFeed("TripUpdate/TripUpdates.pb"),
  ]);
  const vehicles = (positions?.entity ?? []).flatMap(({ vehicle: v }) => {
    if (
      !v?.position ||
      !v.trip?.routeId ||
      Math.abs(
        Date.now() / 1000 - Number(v.timestamp || positions?.header.timestamp),
      ) > 120
    )
      return [];
    return [
      {
        route: v.trip.routeId,
        id: v.vehicle?.id || null,
        label: v.vehicle?.label || null,
        tripId: v.trip.tripId,
        // Protobuf returns zero for absent scalar fields. Zero is also a valid direction.
        direction: Object.hasOwn(v.trip, "directionId") ? v.trip.directionId : null,
        bearing: Object.hasOwn(v.position, "bearing") ? v.position.bearing : null,
        point: [v.position.latitude, v.position.longitude] as [number, number],
      },
    ];
  });
  const updates = new Map<string, gtfs.ITripUpdate>();
  for (const { tripUpdate: u } of predictions?.entity ?? []) {
    if (
      u &&
      (!u.timestamp || Math.abs(Date.now() / 1000 - Number(u.timestamp)) <= 120)
    )
      updates.set(u.trip.startDate + "/" + u.trip.tripId, u);
  }
  return {
    vehicles,
    updates,
    positions: !!positions,
    predictions: !!predictions,
  };
}

// Share one pair of requests across all riders on this server process.
let cached: ReturnType<typeof download> | undefined;
let expires = 0;
export function getLive() {
  if (!cached || Date.now() >= expires) {
    expires = Date.now() + 20000;
    cached = download();
  }
  return cached;
}
