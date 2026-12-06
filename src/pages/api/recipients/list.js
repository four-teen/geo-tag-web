import { forwardApiGet } from "../../../utils/server/forwardApiGet";

export default function handler(req, res) {
  return forwardApiGet(req, res, {
    path: "/bow/voters",
    params: { ...req.query, view: "registry" },
    resource: "voter list",
  });
}
