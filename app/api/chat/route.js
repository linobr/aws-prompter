import { getOverview } from "../../../lib/aws.mjs";
import { answerChat, ChatError } from "../../../lib/chat.mjs";
import { isLocalRequest, json, readSmallJson, RequestError } from "../../../lib/local-request.mjs";
import { getSettingsSnapshot } from "../../../lib/settings.mjs";

export const runtime = "nodejs";

export async function POST(request) {
  if (!isLocalRequest(request)) {
    return json({ error: "Nur lokale Zugriffe sind erlaubt." }, 403);
  }
  try {
    const payload = await readSmallJson(request);
    if (!Array.isArray(payload?.messages) || typeof payload.scopeId !== "string") {
      return json({ error: "Ungültige Chat-Anfrage." }, 400);
    }
    const { env, settings } = await getSettingsSnapshot();
    if (payload.scopeId !== settings.scopeId) {
      return json({ error: "Die Einstellungen wurden geändert. Prüfe den aktuellen Modus und sende deine Frage erneut." }, 409);
    }
    return json(await answerChat(payload.messages, { env, getOverview: () => getOverview({ env }) }));
  } catch (error) {
    if (error instanceof RequestError || error instanceof ChatError) {
      return json({ error: error.message }, error.status);
    }
    return json({ error: "Der Chat ist momentan nicht verfügbar." }, 503);
  }
}
