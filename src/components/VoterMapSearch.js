import { useEffect, useId, useRef, useState } from "react";
import Router from "next/router";
import Cookies from "js-cookie";
import AimOutlined from "@ant-design/icons/AimOutlined";
import SearchOutlined from "@ant-design/icons/SearchOutlined";
import Button from "antd/lib/button";
import Input from "antd/lib/input";
import Modal from "antd/lib/modal";
import { GetRecipients } from "../pages/api/recipients";
import { extractApiErrorMessage } from "../utils/api";
import { fullName } from "../utils/voterDisplay";
import styles from "../styles/VoterMap.module.css";

const RESULTS_PER_PAGE = 15;

export default function VoterMapSearch({ householdPins, onLocate }) {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const inputId = useId();
  const field = useRef(null);
  const request = useRef(null);
  const selectedPoint = useRef(null);

  useEffect(() => () => request.current?.abort(), []);

  async function search(query, page = 1) {
    if (!query) return;
    request.current?.abort();
    const nextRequest = new AbortController();
    request.current = nextRequest;
    setLoading(true);
    setError("");

    try {
      const { data } = await GetRecipients({
        view: "registry", search_by: "identity", search: query, page, per_page: RESULTS_PER_PAGE,
      }, { signal: nextRequest.signal });
      if (!nextRequest.signal.aborted) {
        setResult({ query, page, lastPage: data.pagination.last_page, voters: data.data });
      }
    } catch (error) {
      if (nextRequest.signal.aborted) return;
      if (error?.response?.status === 401) {
        Cookies.remove("accessToken");
        void Router.replace("/");
        return;
      }
      setError(extractApiErrorMessage(error, "Unable to search voters. Please try again."));
    } finally {
      if (!nextRequest.signal.aborted) setLoading(false);
    }
  }

  function closeSearch() {
    request.current?.abort();
    setOpen(false);
  }

  function finishClose() {
    setInput("");
    setResult(null);
    setError("");
    setLoading(false);
    const point = selectedPoint.current;
    selectedPoint.current = null;
    if (point) onLocate(point);
  }

  return (
    <>
      <Button type="primary" icon={<SearchOutlined />} aria-haspopup="dialog" onClick={() => setOpen(true)}>
        Search voters
      </Button>
      <Modal title="Search registered voters" open={open} onCancel={closeSearch} afterClose={finishClose}
        afterOpenChange={(visible) => { if (visible) field.current?.focus(); }}
        footer={null} width={570} centered>
        <form onSubmit={(event) => { event.preventDefault(); void search(input.trim()); }}>
          <label className={styles.searchLabel} htmlFor={inputId}>Name or voter ID</label>
          <div className={styles.searchForm}>
            <Input ref={field} id={inputId} value={input} onChange={(event) => setInput(event.target.value)}
              placeholder="Enter a voter name or ID" maxLength={120} allowClear />
            <Button type="primary" htmlType="submit" loading={loading} disabled={!input.trim()}>
              Search
            </Button>
          </div>
        </form>

        <div className={styles.searchFeedback} aria-live="polite" aria-atomic="true">
          {loading ? "Searching voters…" : error || (result?.voters.length === 0 ? "No matching voters found." : "")}
        </div>
        {result?.voters.length > 0 && (
          <>
            <ul className={styles.searchResults} aria-label="Voter search results" aria-busy={loading}>
              {result.voters.map((voter) => {
                const name = fullName(voter);
                const point = householdPins.get(Number(voter.recipient_id));
                const address = [voter.barangay_name, voter.purok_name].filter(Boolean).join(" · ");
                return (
                  <li key={voter.recipient_id} className={styles.searchResult}>
                    <div className={styles.searchIdentity}>
                      <strong>{name}</strong>
                      <span>{voter.voters_id_number ? "Voter ID " + voter.voters_id_number : "Record #" + voter.recipient_id}</span>
                      {address && <span>{address}</span>}
                    </div>
                    {point ? (
                      <Button icon={<AimOutlined />} aria-label={"Show household pin for " + name}
                        onClick={() => { selectedPoint.current = { point, voter }; closeSearch(); }}>
                        Show on map
                      </Button>
                    ) : (
                      <span className={styles.searchUnmapped}>No household pin available</span>
                    )}
                  </li>
                );
              })}
            </ul>
            {result.lastPage > 1 && (
              <div className={styles.searchPagination}>
                <Button disabled={loading || result.page <= 1}
                  onClick={() => search(result.query, result.page - 1)}>Previous</Button>
                <span>Page {result.page} of {result.lastPage}</span>
                <Button disabled={loading || result.page >= result.lastPage}
                  onClick={() => search(result.query, result.page + 1)}>Next</Button>
              </div>
            )}
          </>
        )}
      </Modal>
    </>
  );
}
