import { forwardApiGet } from "../../../utils/server/forwardApiGet";

export default function handler(req, res) {
  return forwardApiGet(req, res, {
    path: "/bow/voters/map",
    params: { stream: req.query.stream === "1" ? 1 : undefined },
    resource: "voter map",
  });
}
