import type { Line } from "./api/transit/schedule";

const palette = [
  "#2264ef",
  "#e54448",
  "#0b9967",
  "#8c46dc",
  "#ed791b",
  "#0089a8",
  "#d63382",
  "#4463bb",
];
export function color(line: Line) {
  if (line.ferry) return "#007eaa";
  return palette[(parseInt(line.id) - 1) % palette.length] || palette[0];
}

export function clock(seconds: number) {
  return new Date(seconds * 1000).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "America/Halifax",
  });
}
