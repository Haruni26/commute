import L from "leaflet";
import { useEffect, useRef, useState } from "react";
import { BusFront, Ship, Layers, Minus, Plus, LocateFixed } from "lucide-react";
import { renderToStaticMarkup } from "react-dom/server";
import type { Line } from "./api/transit/schedule";
import { color } from "./display";

type Vehicle = Line["vehicles"][number];
const bus = renderToStaticMarkup(<BusFront size={16} strokeWidth={2.4} />);
const ship = renderToStaticMarkup(<Ship size={17} />);
function reset(map: L.Map) {
  map.setView([44.655, -63.59], 13, { animate: false });
  map.panBy(
    [innerWidth > 740 ? -190 : 0, innerWidth > 740 ? 0 : innerHeight * 0.18],
    { animate: false },
  );
}

export default function TransitMap({
  lines,
  selected,
  index,
  choose,
  stop,
  focus,
  offline,
}: {
  lines: Line[];
  selected: string;
  index: number;
  choose: (id: string, index?: number) => void;
  stop: (i: number) => void;
  focus: number;
  offline: boolean;
}) {
  const element = useRef<HTMLDivElement>(null);
  const instance = useRef<L.Map | null>(null);
  const active = useRef<{ popup: L.Popup; key: string } | null>(null);
  const previous = useRef("");
  const [layers, setLayers] = useState(false);
  const [vehicles, setVehicles] = useState(true);
  const [paths, setPaths] = useState(true);

  useEffect(() => {
    const map = L.map(element.current!, {
      zoomControl: false,
      zoomSnap: 0.25,
      minZoom: 9,
      maxZoom: 18,
    });
    instance.current = map;
    map.attributionControl.setPrefix(false);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution:
        '© <a href="https://openstreetmap.org/copyright">OpenStreetMap</a> · Halifax Transit',
    }).addTo(map);
    reset(map);
    return () => {
      map.remove();
      previous.current = "";
    };
  }, []);

  useEffect(() => {
    const map = instance.current!;
    const group = L.layerGroup().addTo(map);
    const markers: { point: L.LatLngTuple; line: Line; vehicle?: Vehicle }[] =
      [];
    const key = [selected, index, focus].join("/");
    if (previous.current !== (selected ? key : "")) active.current?.popup.remove();
    for (const line of lines) {
      const dir = line.directions[index] ?? line.directions[0];
      if (!dir?.line.length) continue;
      const shade = color(line);
      if (paths) {
        const dashArray = line.ferry ? "8 10" : undefined;
        L.polyline(dir.line, {
          weight: 8,
          color: "white",
          opacity: 0.95,
          dashArray,
          interactive: false,
        }).addTo(group);
        L.polyline(dir.line, { weight: 4.6, color: shade, dashArray })
          .addTo(group)
          .on("click", () => choose(line.id, index));
      }
      if (selected) {
        if (previous.current !== key) {
          const desktop = innerWidth > 740;
          map.fitBounds(L.latLngBounds(dir.line), {
            paddingTopLeft: desktop ? [435, 60] : [30, 30],
            paddingBottomRight: desktop ? [80, 70] : [40, innerHeight * 0.46],
            maxZoom: 15,
            animate: false,
          });
          if (dir.stops[focus])
            map.panBy(
              map
                .latLngToContainerPoint(dir.stops[focus].point)
                .subtract([
                  desktop ? (innerWidth + 380) / 2 : innerWidth / 2,
                  map.getSize().y * (desktop ? 0.5 : 0.29),
                ]),
              { animate: false },
            );
          previous.current = key;
        }
        dir.stops.forEach((s, i) => {
          L.circleMarker(s.point, {
            radius: focus === i ? 10 : 5,
            color: shade,
            weight: focus === i ? 5 : 2,
            fillColor: "white",
            fillOpacity: 1,
          })
            .bindTooltip(
              document.createTextNode(s.name) as unknown as HTMLElement,
              { permanent: i === focus, direction: "top", offset: [0, -10] },
            )
            .addTo(group)
            .on("click", () => stop(i));
        });
      }
      if (vehicles && !offline)
        for (const v of selected ? dir.vehicles : line.vehicles)
          markers.push({ point: v.point, line, vehicle: v });
      if (
        paths &&
        !selected &&
        (!vehicles || offline || !line.vehicles.length || line.ferry)
      ) {
        markers.push({
          point: dir.line[Math.floor(dir.line.length * 0.5)],
          line,
        });
      }
    }
    if (!selected && previous.current) {
      reset(map);
      previous.current = "";
    }
    function drawMarkers() {
      const occupied: L.Point[] = [];
      pins.clearLayers();
      let matched = false;
      for (const { point, line, vehicle } of markers) {
        const identity = vehicle && [line.id, vehicle.tripId, vehicle.id || vehicle.label || vehicle.tripId || point].join("/");
        const popup = active.current;
        if (popup && identity === popup.key) {
          matched = true;
          if (!popup.popup.getLatLng()?.equals(point)) popup.popup.setLatLng(point);
        }
        const p = map.latLngToContainerPoint(point);
        if (
          !selected && identity !== popup?.key &&
          occupied.some(
            (o) => Math.abs(o.x - p.x) < 57 && Math.abs(o.y - p.y) < 39,
          )
        )
          continue;
        occupied.push(p);
        const node = document.createElement("div");
        node.className = "pin" + (vehicle ? "" : " badge");
        node.style.background = color(line);
        node.innerHTML = line.ferry ? ship : vehicle ? bus : "";
        if (!line.ferry) node.append(line.id);
        if (vehicle?.bearing != null) {
          const arrow = document.createElement("span");
          arrow.className = "heading";
          arrow.style.transform = "rotate(" + vehicle.bearing + "deg)";
          arrow.style.color = color(line);
          node.append(arrow);
        }
        const mode = line.ferry ? "Ferry" : "Bus";
        const number = vehicle?.label || vehicle?.id;
        const title = number ? mode + " #" + number : line.name;
        const marker = L.marker(point, {
          icon: L.divIcon({ className: "", html: node, iconSize: [0, 0] }),
          title,
          riseOnHover: true,
        }).addTo(pins);
        marker.on("click", () => {
          if (!vehicle || !identity) return choose(line.id);
          const direction = line.directions.findIndex(d => d.direction === vehicle.direction);
          const destination = vehicle.destination || line.directions[direction]?.destination;
          const card = document.createElement("div");
          card.className = "vehicle-card";
          const heading = document.createElement("strong");
          heading.textContent = number ? title : mode;
          const detail = document.createElement("small");
          detail.textContent = "Vehicle ID " + (vehicle.id || "unavailable");
          const route = document.createElement("div");
          route.textContent = (line.ferry ? line.name : "Route " + line.id) +
            (destination ? " → " + destination : " · Direction unknown");
          card.append(heading, detail, route);
          if (!selected && direction >= 0) {
            const open = document.createElement("button");
            open.textContent = "View route →";
            open.onclick = () => choose(line.id, direction);
            card.append(open);
          }
          const desktop = innerWidth > 740;
          const popup = L.popup({
            offset: [0, -14],
            autoPanPaddingTopLeft: desktop ? [402, 15] : [12, 12],
            autoPanPaddingBottomRight: desktop ? [70, 65] : [48, map.getSize().y * 0.46],
          }).setLatLng(point).setContent(card).openOn(map);
          active.current = {popup, key: identity};
          popup.on("remove", () => {
            if (active.current?.popup === popup) active.current = null;
          });
        });
      }
      if (!matched) active.current?.popup.remove();
    }
    const pins = L.layerGroup().addTo(group);
    drawMarkers();
    map.on("zoomend", drawMarkers);
    return () => {
      map.off("zoomend", drawMarkers);
      group.remove();
    };
  }, [lines, selected, index, choose, stop, focus, vehicles, paths, offline]);
  return (
    <>
      <div ref={element} className="map" aria-label="Halifax transit map" />
      <div className="tools">
        <button aria-label="Map layers" onClick={() => setLayers(!layers)}>
          <Layers />
        </button>
        {layers && (
          <div className="layers">
            <label>
              <input
                type="checkbox"
                checked={vehicles}
                onChange={() => setVehicles(!vehicles)}
              />{" "}
              Live vehicles
            </label>
            <label>
              <input
                type="checkbox"
                checked={paths}
                onChange={() => setPaths(!paths)}
              />{" "}
              Route lines
            </label>
          </div>
        )}
        <button
          aria-label="Reset map"
          onClick={() => {
            previous.current = "";
            reset(instance.current!);
          }}
        >
          <LocateFixed />
        </button>
        <div>
          <button
            aria-label="Zoom in"
            onClick={() => instance.current?.zoomIn()}
          >
            <Plus />
          </button>
          <button
            aria-label="Zoom out"
            onClick={() => instance.current?.zoomOut()}
          >
            <Minus />
          </button>
        </div>
      </div>
    </>
  );
}
