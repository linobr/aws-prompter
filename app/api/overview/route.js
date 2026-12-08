import { getOverview } from "../../../lib/aws.mjs";
import { isLocalRequest, json } from "../../../lib/local-request.mjs";
import { getRuntimeSettings } from "../../../lib/settings.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request) {
  if (!isLocalRequest(request)) {
    return json({ error: "Nur lokale Zugriffe sind erlaubt." }, 403);
  }
  try {
    const env = await getRuntimeSettings();
    return json(await getOverview({ env }));
  } catch {
    return json({ error: "Die Übersicht ist momentan nicht verfügbar." }, 503);
  }
}
