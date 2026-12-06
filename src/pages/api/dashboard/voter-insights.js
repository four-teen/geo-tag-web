import { forwardApiGet } from "../../../utils/server/forwardApiGet";

export default function handler(req, res) {
  return forwardApiGet(req, res, {
    path: "/bow/dashboard/voter-insights",
    params: { view: "coverage", stream: req.query.stream === "1" ? 1 : undefined },
    resource: "dashboard",
  });
}
