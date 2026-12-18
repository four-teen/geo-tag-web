import axios from "axios";
import Cookies from "js-cookie";
import { buildApiUrl } from "../../../utils/api";

function requestAssistance(method, id, data, signal) {
  const path = id == null ? "/bow/assistance" : "/bow/assistance/" + id;
  return axios({
    method,
    url: buildApiUrl(path),
    data,
    signal,
    headers: { Authorization: "Bearer " + Cookies.get("accessToken") },
  });
}

function requestVisits(method, householdId, { data, cursor, signal } = {}) {
  return axios({
    method,
    url: buildApiUrl(`/bow/households/${householdId}/assistance-visits`),
    params: cursor ? { cursor } : undefined,
    data,
    signal,
    timeout: 15000,
    headers: { Authorization: "Bearer " + Cookies.get("accessToken") },
  });
}

export const getAssistance = (signal) => requestAssistance("get", null, undefined, signal);
export const postAssistance = (data) => requestAssistance("post", null, data);
export const updateAssistance = (id, data) => requestAssistance("put", id, data);
export const deleteAssistance = (id) => requestAssistance("delete", id);
export const getAssistanceVisits = (id, cursor, signal) => requestVisits("get", id, { cursor, signal });
export const postAssistanceVisit = (id, data) => requestVisits("post", id, { data });

export function getMemberAssistanceHistory(id, cursor, signal) {
  return axios.get(buildApiUrl(`/bow/voters/${id}/assistance-history`), {
    params: cursor ? { cursor } : undefined,
    signal,
    timeout: 15000,
    headers: { Authorization: "Bearer " + Cookies.get("accessToken") },
  });
}
