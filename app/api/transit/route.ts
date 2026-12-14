import { getLive } from "./live";
import { snapshot } from "./schedule";

export async function GET(request: Request) {
  const route = new URL(request.url).searchParams.get("route");
  const live = await getLive();
  return Response.json(snapshot(route, live, Math.floor(Date.now() / 1000)), {
    headers: { "Cache-Control": "no-store" },
  });
}
