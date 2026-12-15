"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import dynamic from "next/dynamic";
import {
  Map as MapIcon,
  Star,
  ChartNoAxesColumn,
  MapPin,
  Clock3,
  BusFront,
  Ship,
  Search,
  ArrowLeft,
  X,
  ChevronRight,
  Radio,
  Info,
} from "lucide-react";
import type { Line, Network } from "./api/transit/schedule";
import { color, clock } from "./display";

const TransitMap = dynamic(() => import("./Map"), { ssr: false });
const tabs = ["Live map", "Saved", "Service gaps"];
const icons = [MapIcon, Star, ChartNoAxesColumn];

function Badge({ line }: { line: Line }) {
  return (
    <span className="route" style={{ background: color(line) }}>
      {line.ferry ? <Ship /> : line.id}
    </span>
  );
}
export default function Home() {
  const [network, setNetwork] = useState<Network>();
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState(0);
  const [mode, setMode] = useState(0);
  const [selected, setSelected] = useState("");
  const [index, setIndex] = useState(0);
  const [focus, setFocus] = useState(-1);
  const [offline, setOffline] = useState(false);
  const [now, setNow] = useState(0);
  const [saved, setSaved] = useState<string[]>([]);
  const info = useRef<HTMLDialogElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const choose = useCallback((id: string, directionIndex = 0) => {
    setSelected(id);
    setIndex(directionIndex);
    setFocus(-1);
    scroll.current?.scrollTo(0, 0);
  }, []);
  useEffect(() => {
    const timer = setInterval(
      () => setNow(Math.floor(Date.now() / 1000)),
      10000,
    );
    const init = requestAnimationFrame(() => {
      try {
        setSaved(JSON.parse(localStorage.getItem("saved") || "[]"));
      } catch {}
    });
    return () => {
      cancelAnimationFrame(init);
      clearInterval(timer);
    };
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    async function refresh() {
      try {
        const res = await fetch(
          "/api/transit?route=" + encodeURIComponent(selected),
          { signal: controller.signal },
        );
        if (!res.ok) throw Error();
        const data: Network = await res.json();
        if (controller.signal.aborted) return;
        setNetwork(data);
        setNow(data.now);
        setOffline(false);
      } catch {
        if (!controller.signal.aborted) setOffline(true);
      }
    }
    refresh();
    const timer = setInterval(refresh, 30000);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [selected]);
  const routes = network?.routes ?? [];
  const line = routes.find((r) => r.id === selected);
  const dir = line?.directions[index];
  const list = routes.filter(
    (r) =>
      (mode === 0 || r.ferry === (mode === 2)) &&
      (tab !== 1 || saved.includes(r.id)) &&
      (tab !== 2 || r.gap) &&
      [r.name, r.id, ...r.directions.map((d) => d.destination)]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  if (tab === 2) list.sort((a, b) => b.gap!.minutes - a.gap!.minutes);
  const live = !offline && (network?.positions || network?.predictions);
  function star(r: Line) {
    const active = saved.includes(r.id);
    return (
      <button
        aria-label={(active ? "Unsave " : "Save ") + r.name}
        className={"star " + (active ? "gold" : "")}
        onClick={() => {
          const next = active
            ? saved.filter((x) => x !== r.id)
            : [...saved, r.id];
          setSaved(next);
          localStorage.setItem("saved", JSON.stringify(next));
        }}
      >
        <Star fill={active ? "currentColor" : "none"} />
      </button>
    );
  }
  const pick = useCallback((i: number) => {
    setFocus(i);
    document
      .getElementById("stop-" + i)
      ?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, []);
  return (
    <>
      <header>
        <div className="brand">
          <span />
          Commute
        </div>
        <nav>
          {tabs.map((t, i) => {
            const Icon = icons[i];
            return (
              <button
                key={t}
                className={i === tab ? "active" : ""}
                onClick={() => {
                  setTab(i);
                  choose("");
                  setQuery("");
                  setMode(0);
                }}
              >
                <Icon />
                {t}
              </button>
            );
          })}
        </nav>
        <div className="place">
          <MapPin /> Halifax, NS
        </div>
        <div className="time">
          <Clock3 />
          {now ? clock(now) : "—"}
        </div>
        <button
          className="info"
          aria-label="About the data"
          onClick={() => info.current?.showModal()}
        >
          <Info />
        </button>
      </header>
      <main>
        <TransitMap
          lines={line ? [line] : list}
          selected={selected}
          index={index}
          choose={choose}
          stop={pick}
          focus={focus}
          offline={offline}
        />
        <section>
          <div className="top">
            {line ? (
              <>
                <div className="row">
                  <button className="back" onClick={() => choose("")}>
                    <ArrowLeft />
                    Routes
                  </button>
                  {star(line)}
                </div>
                <h1>
                  <Badge line={line} />
                  {line.name}
                </h1>
                <div className="directions" role="group" aria-label="Travel direction">
                  {line.directions.map((d, i) => (
                    <button
                      key={d.direction}
                      aria-pressed={index === i}
                      onClick={() => choose(line.id, i)}
                      title={d.destination}
                    >
                      <span>To {line.id === "4" && d.destination.includes("University Ave")
                        ? "Universities" : d.destination.replace(/ Terminal Bay .*/, "")}</span>
                      <small>
                        {!offline && network?.positions ? (
                          <><Radio />{d.vehicles.length} live</>
                        ) : "Schedule"}
                      </small>
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <>
                <div className="row">
                  <h1>{["Routes", "Saved routes", "Service gaps"][tab]}</h1>
                  {tab !== 2 && (
                    <span className={live ? "live" : "fallback"}>
                      <i />
                      {live
                        ? "Live"
                        : offline
                          ? "Offline"
                          : network
                            ? "Scheduled"
                            : "Connecting"}
                    </span>
                  )}
                </div>
                {tab === 2 && (
                  <p>
                    Today’s longest gaps between departures at each route’s main
                    starting stop, 8 AM–6 PM. Select a route to inspect its
                    stops.
                  </p>
                )}
                <label className="search">
                  <Search />
                  <input
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      scroll.current?.scrollTo(0, 0);
                    }}
                    placeholder="Search routes or destinations"
                    aria-label="Search routes or destinations"
                  />
                  {query && (
                    <button
                      aria-label="Clear search"
                      onClick={() => setQuery("")}
                    >
                      <X />
                    </button>
                  )}
                </label>
                <div className="filter">
                  {["All", "Buses", "Ferries"].map((m, i) => (
                    <button
                      key={m}
                      className={mode === i ? "on" : ""}
                      onClick={() => {
                        setMode(i);
                        scroll.current?.scrollTo(0, 0);
                      }}
                    >
                      {i === 1 ? <BusFront /> : i === 2 ? <Ship /> : null}
                      {m}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
          {offline ? (
            <p>Connection lost. Retrying automatically.</p>
          ) : network && !network.covered ? (
            <p>Schedule unavailable for today. Refresh the GTFS import.</p>
          ) : null}
          <div className="list" ref={scroll} key={selected + tab + mode}>
            {line ? (
              dir?.stops.length ? (
                dir.stops.map((s, i) => (
                  <button
                    key={i}
                    id={"stop-" + i}
                    className={"stop " + (focus === i ? "focused" : "")}
                    onClick={() => pick(i)}
                  >
                    <strong>{s.name}</strong>
                    <small>#{s.id}</small>
                    <div className="departures">
                      {offline
                        ? "Updates unavailable"
                        : i === dir.stops.length - 1
                          ? "End of route"
                          : s.times.length
                            ? s.times.map((t, j) => (
                                <span key={j}>
                                  <b>
                                    {t.time - now <= 30
                                      ? "Due"
                                      : t.time - now >= 3600
                                        ? clock(t.time)
                                        : Math.ceil((t.time - now) / 60) +
                                          " min"}
                                  </b>
                                  <small
                                    className={
                                      t.delay === null
                                        ? ""
                                        : t.delay >= 60
                                          ? "late"
                                          : "good"
                                    }
                                  >
                                    {t.delay === null ? (
                                      "Scheduled"
                                    ) : (
                                      <>
                                        <Radio />
                                        {Math.abs(t.delay) < 60
                                          ? "Live"
                                          : Math.round(Math.abs(t.delay) / 60) +
                                            "m " +
                                            (t.delay > 0 ? "late" : "early")}
                                      </>
                                    )}
                                  </small>
                                </span>
                              ))
                            : "No departures through tomorrow"}
                    </div>
                  </button>
                ))
              ) : (
                <p>{offline ? "Unable to load stops" : "Loading stops…"}</p>
              )
            ) : list.length ? (
              list.map((r) => (
                <div className="item" key={r.id}>
                  <button className="routeButton" onClick={() => choose(r.id)}>
                    <Badge line={r} />
                    <div>
                      <strong>{r.name}</strong>
                      {tab === 2 && r.gap ? (
                        <small>
                          {r.gap.stop}
                          <br />
                          {clock(r.gap.from)} – {clock(r.gap.to)}
                        </small>
                      ) : (
                        <small>
                          {!offline && r.vehicles.length ? (
                            <>
                              <Radio className="good" />
                              {r.vehicles.length} live{" "}
                              {r.vehicles.length === 1 ? "vehicle" : "vehicles"}
                            </>
                          ) : (
                            <>
                              <Clock3 />
                              Schedule
                            </>
                          )}
                          {!offline && r.delay >= 3 && <em>+{r.delay} min</em>}
                        </small>
                      )}
                    </div>
                    {tab === 2 ? <b>{r.gap?.minutes}m</b> : null}
                  </button>
                  {tab !== 2 ? star(r) : <ChevronRight />}
                </div>
              ))
            ) : (
              <p>
                {!network
                  ? offline
                    ? "Waiting for connection…"
                    : "Loading Halifax Transit…"
                  : tab === 1 && !saved.length
                    ? "Select a star on the live map to save a route here."
                    : "No matching routes."}
              </p>
            )}
          </div>
        </section>
        <div className="legend">
          <span />
          <b>Bus route</b>
          <span />
          <b>Ferry</b>
          <BusFront />
          <b>Live vehicle</b>
        </div>
      </main>
      <dialog ref={info}>
        <div className="row">
          <h1>About the map</h1>
          <button aria-label="Close" onClick={() => info.current?.close()}>
            <X />
          </button>
        </div>
        <p>
          The overview shows selected core routes and ferries. Open any route
          for its most common pattern in each direction. Short turns and
          branches may differ. Select a destination to see buses travelling that way.
          Vehicles with unknown direction appear only on the overview.
          Tap a vehicle for its ID and destination.
        </p>
        <p>
          Halifax Transit feeds refresh here every 30 seconds. Orange + minutes
          show the largest predicted next-stop delay of at least three minutes
          on a route. Scheduled times have no live prediction.
        </p>
        <p>
          Service gaps measure scheduled frequency at one stop. They don’t
          measure demand or account for nearby routes.
        </p>
        <p>
          Contains information licenced under the{" "}
          <a href="https://data-hrm.hub.arcgis.com/pages/open-data-licence">
            Open Government Licence—Halifax
          </a>
          .
        </p>
      </dialog>
    </>
  );
}
