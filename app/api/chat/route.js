import { getOverview } from "../../../lib/aws.mjs";
import { answerChat, ChatError } from "../../../lib/chat.mjs";
import { isLocalRequest, json, readSmallJson, RequestError } from "../../../lib/local-request.mjs";

export const runtime = "nodejs";

export async function POST(request) {
  if (!isLocalRequest(request)) {
    return json({ error: "Nur lokale Zugriffe sind erlaubt." }, 403);
  }
  try {
    const payload = await readSmallJson(request);
    return json(await answerChat(payload?.messages, { getOverview }));
  } catch (error) {
    if (error instanceof RequestError || error instanceof ChatError) {
      return json({ error: error.message }, error.status);
    }
    return json({ error: "Der Chat ist momentan nicht verfügbar." }, 503);
  }
}
