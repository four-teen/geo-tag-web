export function getTransferProgress({ loaded, total, progress }, status) {
  const fraction = Number.isFinite(progress) ? progress : total > 0 ? loaded / total : null;
  return { status, percent: fraction === null ? undefined : Math.floor(Math.min(1, Math.max(0, fraction)) * 100) };
}

async function readProgress(response, onProgress) {
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let pending = "";
  let delivery;

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) throw new Error("The response ended before the data arrived.");

      const lines = (pending + decoder.decode(value, { stream: true })).split("\n");
      pending = lines.pop();

      for (const line of lines) {
        if (!line) continue;
        const event = JSON.parse(line);
        if (event.type === "result") {
          onProgress({ percent: 100, status: "Data received" });
          return event.data;
        }
        if (event.type === "error") throw new Error(event.message);
        if (event.type !== "progress") continue;

        delivery = event.bytes > 0 ? event : undefined;
        onProgress({ percent: Math.floor(event.completed / event.total * 100), status: event.status });
      }

      if (delivery && pending) {
        // The API writes ASCII-escaped JSON, so its character and byte lengths match.
        const fraction = Math.min(1, pending.length / delivery.bytes);
        const percent = Math.floor((delivery.completed + fraction) / delivery.total * 100);
        onProgress({ percent: Math.min(99, percent), status: delivery.status });
      }
    }
  } finally {
    reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

export async function loadJsonWithProgress(url, { headers, signal, onProgress }) {
  const request = new AbortController();
  const abort = () => request.abort();
  signal?.addEventListener("abort", abort, { once: true });
  if (signal?.aborted) abort();
  const timeout = new Error("The request took too long to respond.");
  timeout.code = "ECONNABORTED";
  const timer = setTimeout(() => request.abort(timeout), 12000);

  try {
    const response = await fetch(url, {
      headers: { ...headers, Accept: "application/json" },
      signal: request.signal,
      cache: "no-store",
    });
    const streamed = response.ok && response.body && response.headers.get("content-type")?.startsWith("application/x-ndjson");
    if (streamed) return { data: await readProgress(response, onProgress) };

    const data = await response.json().catch(() => null);
    if (!response.ok) {
      throw Object.assign(new Error(`Request failed with status ${response.status}.`), {
        response: { status: response.status, data },
      });
    }
    if (request.signal.aborted) throw request.signal.reason;
    if (data === null) throw new Error("The server returned an unreadable response.");
    onProgress({ percent: 100, status: "Data received" });
    return { data };
  } catch (error) {
    if (request.signal.reason === timeout) throw timeout;
    throw error;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", abort);
  }
}
