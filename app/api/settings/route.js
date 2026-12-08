import { isLocalRequest, json, readSmallJson, RequestError } from "../../../lib/local-request.mjs";
import { getPublicSettings, SettingsError, updateSettings } from "../../../lib/settings.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function failure(error) {
  if (error instanceof RequestError || error instanceof SettingsError) {
    return json({ error: error.message }, error.status);
  }
  return json({ error: "Die Einstellungen sind momentan nicht verfügbar." }, 500);
}

export async function GET(request) {
  if (!isLocalRequest(request)) return json({ error: "Nur lokale Zugriffe sind erlaubt." }, 403);
  try {
    return json(await getPublicSettings());
  } catch (error) {
    return failure(error);
  }
}

export async function PATCH(request) {
  if (!isLocalRequest(request)) return json({ error: "Nur lokale Zugriffe sind erlaubt." }, 403);
  try {
    const patch = await readSmallJson(request, 8192);
    return json(await updateSettings(patch));
  } catch (error) {
    return failure(error);
  }
}
