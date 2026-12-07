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

export const getAssistance = (signal) => requestAssistance("get", null, undefined, signal);
export const postAssistance = (data) => requestAssistance("post", null, data);
export const updateAssistance = (id, data) => requestAssistance("put", id, data);
export const deleteAssistance = (id) => requestAssistance("delete", id);
