const LOCAL_HOST = /^(?:127\.0\.0\.1|localhost|\[::1\])(?::[0-9]{1,5})?$/i;
const MAX_BODY = 192 * 1024;

export class RequestError extends Error {
  constructor(message, status) {
    super(message);
    this.name = "RequestError";
    this.status = status;
  }
}

export function isLocalRequest(request) {
  const host = request.headers.get("host");
  if (!host || !LOCAL_HOST.test(host)) return false;
  if (request.headers.get("sec-fetch-site") === "cross-site") return false;
  const origin = request.headers.get("origin");
  return origin === null || origin === `http://${host.toLowerCase()}`;
}

export function json(payload, status = 200) {
  return Response.json(payload, {
    status,
    headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
  });
}

export async function readSmallJson(request, limit = MAX_BODY) {
  const mediaType = request.headers.get("content-type")?.split(";")[0].trim().toLowerCase();
  if (mediaType !== "application/json") throw new RequestError("JSON wird erwartet.", 415);
  if (Number(request.headers.get("content-length")) > limit) {
    throw new RequestError("Die Anfrage ist zu gross.", 413);
  }
  if (!request.body) throw new RequestError("Die Anfrage enthält keine Daten.", 400);
  let size = 0;
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let result = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) {
        void reader.cancel().catch(() => {});
        throw new RequestError("Die Anfrage ist zu gross.", 413);
      }
      result += decoder.decode(value, { stream: true });
    }
    return JSON.parse(result + decoder.decode());
  } catch (error) {
    if (error instanceof RequestError) throw error;
    throw new RequestError("Ungültiges JSON.", 400);
  } finally {
    reader.releaseLock();
  }
}
