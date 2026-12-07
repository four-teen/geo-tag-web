import axios from "axios";
import Cookies from "js-cookie";
import { buildApiUrl, canUseLocalApiProxy } from "../../../utils/api";
import { getStaffPagePath } from "../../../utils/activity";
import { loadJsonWithProgress } from "../../../utils/loadJsonWithProgress";

function authHeaders() {
  const token = Cookies.get("accessToken");
  return {
    Authorization: `Bearer ${token}`,
  };
}

export async function GetRecipients(params = {}, { signal, onProgress } = {}) {
  const apiUrl = buildApiUrl("/bow/voters");
  const registry = params.view === "registry";
  const useLocalProxy = registry && canUseLocalApiProxy(apiUrl);

  const url = useLocalProxy ? "/api/recipients/list/" : apiUrl;
  if (registry && onProgress) {
    const headers = authHeaders();
    const pagePath = getStaffPagePath();
    if (pagePath) headers["X-Page-Path"] = pagePath;
    return loadJsonWithProgress(axios.getUri({ url, params: { ...params, stream: 1 } }), {
      headers, signal, onProgress,
    });
  }

  return axios.get(url, {
    headers: authHeaders(),
    params,
    signal,
    timeout: registry ? 12000 : undefined,
  });
}

export async function getVoterMap({ signal, onProgress }) {
  const apiUrl = buildApiUrl("/bow/voters/map");
  const url = canUseLocalApiProxy(apiUrl) ? "/api/recipients/map/" : apiUrl;
  const headers = authHeaders();
  const pagePath = getStaffPagePath();
  if (pagePath) headers["X-Page-Path"] = pagePath;
  return loadJsonWithProgress(axios.getUri({ url, params: { stream: 1 } }), { headers, signal, onProgress });
}

export async function postRecipient(formData) {
  return axios.post(buildApiUrl("/bow/voters"), formData, {
    headers: authHeaders(),
  });
}

export async function updateRecipient(id, formData) {
  if (typeof formData?.append === "function") {
    formData.append("_method", "PUT");
  }

  return axios.post(buildApiUrl(`/bow/voters/${id}`), formData, {
    headers: authHeaders(),
  });
}

export async function deleteRecipient(id) {
  return axios.delete(buildApiUrl(`/bow/voters/${id}`), {
    headers: authHeaders(),
  });
}

export async function getVoterHousehold(id, signal) {
  return axios.get(buildApiUrl(`/bow/voters/${id}/household`), {
    headers: authHeaders(),
    signal,
  });
}

export async function getHouseholds(params = {}, signal) {
  return axios.get(buildApiUrl("/bow/households"), {
    headers: authHeaders(),
    params,
    signal,
  });
}

export async function getHouseholdQrLabels(ids, signal) {
  const labels = [];
  for (let offset = 0; offset < ids.length; offset += 100) {
    const { data } = await axios.post(buildApiUrl("/bow/households/qr-labels"), {
      household_ids: ids.slice(offset, offset + 100),
    }, { headers: authHeaders(), signal });
    labels.push(...data.data);
  }
  return labels;
}

export async function getHouseholdDetails(id, signal) {
  return axios.get(buildApiUrl("/bow/households/" + id), {
    headers: authHeaders(),
    signal,
  });
}

export async function updateVoterHousehold(id, members, headRecipientId) {
  return axios.put(buildApiUrl(`/bow/voters/${id}/household`), { members, head_recipient_id: headRecipientId }, {
    headers: authHeaders(),
  });
}

export async function updateHouseholdLocation(id, location) {
  return axios.patch(buildApiUrl(`/bow/households/${id}/location`), location, {
    headers: authHeaders(),
  });
}

export async function sendVoterSms(id, message) {
  return axios.post(buildApiUrl(`/bow/voters/${id}/sms`), { message }, {
    headers: authHeaders(),
  });
}
