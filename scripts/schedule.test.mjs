import test from "node:test";
import assert from "node:assert/strict";
import { gunzipSync } from "node:zlib";
import { readFileSync } from "node:fs";
import { serviceDays, snapshot } from "../app/api/transit/schedule.ts";

const empty = { positions:false, predictions:false, vehicles:[], updates:new Map() };
const data = JSON.parse(gunzipSync(readFileSync("data/halifax.json.gz")).toString());
const date = Object.keys(data.days).sort()[0];
const day = Date.parse(date.replace(/(....)(..)(..)/, "$1-$2-$3T12:00:00Z")) / 1000;
const start = serviceDays(day)[1].start;
const route = data.routes.find(r=>r.id==="1");
const trip = route.trips.find(t=>data.days[date].includes(t.service) && t.calls.length>20);
const [seq,stop,seconds]=trip.calls[0];
const scheduled = start+seconds;

test("Halifax service dates span local midnight",()=>{
  assert.equal(serviceDays(Date.parse("2026-12-13T02:00Z")/1000)[1].date,"20261212");
  assert.equal(serviceDays(Date.parse("2026-07-13T03:30Z")/1000)[1].date,"20260713");
});

function times(live){
  const result=snapshot("1",live,scheduled-30);
  const line=result.routes.find(r=>r.id==="1");
  return line.directions.find(d=>d.direction===trip.direction).stops.find(s=>s.id===stop).times;
}

test("without feeds, departures use the timetable",()=>{
  assert.deepEqual(times(empty)[0],{time:scheduled,delay:null});
});

test("a prediction replaces its scheduled departure",()=>{
  const updates = new Map([[date+"/"+trip.id,{trip:{},stopTimeUpdate:[
    {stopSequence:seq,stopId:stop,departure:{time:scheduled+90}}
  ]}]]);
  assert.deepEqual(times({...empty,updates})[0],{time:scheduled+90,delay:90});
});

test("cancelled trip is omitted",()=>{
  const updates = new Map([[date+"/"+trip.id,{trip:{scheduleRelationship:3}}]]);
  assert.ok(times({...empty,updates})[0].time>scheduled);
});

test("Route 4 separates directions by trip and keeps unassigned buses out of both", () => {
  const four = data.routes.find(r => r.id === "4");
  const vehicles = [0, 1].map(direction => ({
    id: "bus-" + direction,
    route: "4",
    tripId: four.trips.find(t => t.direction === direction).id,
  }));
  vehicles.push({id: "unknown", route: "4"}, {id: "explicit", route: "4", direction: 0});
  const result = snapshot("4", {...empty, vehicles}, day);
  const line = result.routes.find(r => r.id === "4");
  assert.equal(line.vehicles.length, 4);
  assert.equal(line.directions.length, 2);
  for (const d of line.directions) {
    assert.deepEqual(d.vehicles.map(v => v.id),
      d.direction === 0 ? ["bus-0", "explicit"] : ["bus-1"]);
    assert.equal(d.vehicles[0].destination, d.destination);
  }
});
