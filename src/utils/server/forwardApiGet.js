import axios from "axios";
import { pipeline } from "node:stream/promises";
import { buildApiUrl } from "../api";

export async function forwardApiGet(req, res, { path, params, resource }) {
  const stream = params?.stream === 1 || params?.stream === "1";
  res.setHeader("Cache-Control", stream ? "private, no-store, no-transform" : "private, no-store");

  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).end();
  }

  const { authorization, "x-page-path": pagePath } = req.headers;
  if (!authorization) {
    return res.status(401).json({ message: "Unauthenticated." });
  }

  const apiUrl = buildApiUrl(path);
  if (!/^https?:\/\//i.test(apiUrl)) {
    return res.status(502).json({ message: `The ${resource} API URL is unavailable.` });
  }

  const controller = new AbortController();
  const onClose = () => controller.abort();
  res.once("close", onClose);

  try {
    const upstream = await axios.get(apiUrl, {
      headers: { Authorization: authorization, Accept: "application/json", "X-Page-Path": pagePath },
      params,
      signal: controller.signal,
      timeout: 10000,
      maxRedirects: 0,
      validateStatus: () => true,
      responseType: stream ? "stream" : "json",
    });
    if (stream) {
      res.setHeader("Content-Type", upstream.headers["content-type"] || "application/json");
      res.setHeader("X-Accel-Buffering", "no");
      res.status(upstream.status);
      res.flushHeaders();
      await pipeline(upstream.data, res);
      return;
    }
    return res.status(upstream.status).json(upstream.data);
  } catch (error) {
    if (res.destroyed) return;
    if (res.headersSent) {
      res.destroy();
      return;
    }

    if (error?.code === "ECONNABORTED") {
      return res.status(504).json({ message: `The ${resource} took too long to respond.` });
    }
    return res.status(502).json({ message: `The ${resource} could not reach the voter API.` });
  } finally {
    res.off("close", onClose);
  }
}
