import axios from "axios";
import Cookies from "js-cookie";
import { buildApiUrl, canUseLocalApiProxy } from "../../../utils/api";
import { loadJsonWithProgress } from "../../../utils/loadJsonWithProgress";

function authHeaders() {
  const token = Cookies.get("accessToken");
  return {
    Authorization: `Bearer ${token}`,
  };
}

export async function GetVoterInsights({ compact, view, signal, onProgress, onDownloadProgress } = {}) {
  const apiUrl = buildApiUrl("/bow/dashboard/voter-insights");
  const useLocalProxy = view === "coverage" && canUseLocalApiProxy(apiUrl);

  const url = useLocalProxy ? "/api/dashboard/voter-insights/" : apiUrl;
  const params = useLocalProxy ? undefined : { compact: compact ? 1 : undefined, view };
  if (onProgress && view === "coverage") {
    return loadJsonWithProgress(axios.getUri({ url, params: { ...params, stream: 1 } }), {
      headers: authHeaders(), signal, onProgress,
    });
  }

  return axios.get(url, {
    headers: authHeaders(),
    params,
    signal,
    onDownloadProgress,
    timeout: view === "coverage" ? 12000 : undefined,
  });
}
