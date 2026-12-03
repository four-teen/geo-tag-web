import axios from "axios";
import Cookies from "js-cookie";
import { buildApiUrl } from "../../../utils/api";

function authHeaders() {
  const token = Cookies.get("accessToken");
  return {
    Authorization: `Bearer ${token}`,
  };
}

export async function GetRecipients(params = {}) {
  return axios.get(buildApiUrl("/bow/voters"), {
    headers: authHeaders(),
    params,
  });
}

export async function getVoterMap(signal) {
  return axios.get(buildApiUrl("/bow/voters/map"), {
    headers: authHeaders(),
    signal,
  });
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

export async function getVoterHousehold(id) {
  return axios.get(buildApiUrl(`/bow/voters/${id}/household`), {
    headers: authHeaders(),
  });
}

export async function getHouseholds(params = {}, signal) {
  return axios.get(buildApiUrl("/bow/households"), {
    headers: authHeaders(),
    params,
    signal,
  });
}

export async function getHouseholdDetails(id, signal) {
  return axios.get(buildApiUrl("/bow/households/" + id), {
    headers: authHeaders(),
    signal,
  });
}

export async function updateVoterHousehold(id, members) {
  return axios.put(buildApiUrl(`/bow/voters/${id}/household`), { members }, {
    headers: authHeaders(),
  });
}

export async function sendVoterSms(id, message) {
  return axios.post(buildApiUrl(`/bow/voters/${id}/sms`), { message }, {
    headers: authHeaders(),
  });
}
