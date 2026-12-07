import Head from "next/head";
import { useEffect, useMemo, useState } from "react";
import Router from "next/router";
import ApartmentOutlined from "@ant-design/icons/ApartmentOutlined";
import BarChartOutlined from "@ant-design/icons/BarChartOutlined";
import EnvironmentOutlined from "@ant-design/icons/EnvironmentOutlined";
import HomeOutlined from "@ant-design/icons/HomeOutlined";
import SearchOutlined from "@ant-design/icons/SearchOutlined";
import TeamOutlined from "@ant-design/icons/TeamOutlined";
import WarningOutlined from "@ant-design/icons/WarningOutlined";
import Cookies from "js-cookie";
import Layout from "../layouts";
import { Auth } from "../api/auth";
import { GetVoterInsights } from "../api/dashboard";
import { extractApiErrorMessage } from "../../utils/api";
import LocationLoader from "../../components/LocationLoader";

const numberFormatter = new Intl.NumberFormat("en-PH");

const pct = (value) => `${Number(value || 0).toFixed(1)}%`;
const whole = (value) => numberFormatter.format(Math.max(0, Number(value || 0)));
const coverage = (value, total) => (
  Number(total || 0) > 0 ? (Number(value || 0) / Number(total)) * 100 : 0
);
const clamp = (value) => Math.max(0, Math.min(100, Number(value || 0)));

export default function AdminDashboard() {
  const [loading, setLoading] = useState(true);
  const [loadingProgress, setLoadingProgress] = useState(null);
  const [insights, setInsights] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [barangaySearch, setBarangaySearch] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;

    const loadDashboard = async () => {
      const destination = await Auth("/dashboard");
      if (signal.aborted) return;

      if (destination !== "/dashboard") {
        Router.replace(destination);
        return;
      }

      try {
        const { data } = await GetVoterInsights({
          view: "coverage",
          signal,
          onProgress: (progress) => {
            if (!signal.aborted) setLoadingProgress(progress);
          },
        });
        if (!signal.aborted) setInsights(data || null);
      } catch (error) {
        if (signal.aborted) return;

        if (error?.response?.status === 401) {
          Cookies.remove("accessToken");
          Router.replace("/");
          return;
        }

        const message = error?.code === "ECONNABORTED"
          ? "The dashboard took too long to respond."
          : extractApiErrorMessage(error, "Failed to load voter dashboard.");
        setLoadError(message);
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    };

    loadDashboard();
    return () => controller.abort();
  }, [attempt]);

  const retry = () => {
    setLoading(true);
    setLoadingProgress(null);
    setLoadError("");
    setAttempt((count) => count + 1);
  };

  const snapshot = insights?.snapshot || {};
  const barangayDistribution = useMemo(() => (
    Array.isArray(insights?.barangay_distribution) ? insights.barangay_distribution : []
  ), [insights]);
  const barangaySummary = insights?.barangay_summary || {};
  const filteredBarangays = useMemo(() => {
    const query = barangaySearch.trim().toLocaleLowerCase();
    if (!query) return barangayDistribution;

    return barangayDistribution.filter((item) => (
      String(item.label || "").toLocaleLowerCase().includes(query)
    ));
  }, [barangayDistribution, barangaySearch]);
  const totalVoters = Number(snapshot.total_voters || 0);
  const assignedBarangay = Number(snapshot.assigned_barangay || 0);
  const assignedPurok = Number(snapshot.assigned_purok || 0);
  const occupationCoverage = clamp(snapshot.occupation_coverage);
  const barangayCoverage = coverage(assignedBarangay, totalVoters);
  const purokCoverage = coverage(assignedPurok, totalVoters);
  const withoutBarangay = Math.max(0, totalVoters - assignedBarangay);
  const withoutPurok = Math.max(0, assignedBarangay - assignedPurok);
  const withoutOccupation = Math.max(0, Math.round(totalVoters * ((100 - occupationCoverage) / 100)));
  const totalBarangays = Number(barangaySummary.total_barangays ?? barangayDistribution.length);
  const barangaysWithVoters = Number(barangaySummary.barangays_with_voters ?? 0);
  const barangaysWithoutVoters = Number(barangaySummary.barangays_without_voters ?? 0);

  const kpis = [
    {
      label: "Total voters",
      value: whole(totalVoters),
      description: "Registered in the voter masterlist",
      icon: <TeamOutlined />,
      iconClass: "bg-blue-50 text-blue-700",
      detail: "Masterlist",
    },
    {
      label: "Barangay tagged",
      value: whole(assignedBarangay),
      description: `${pct(barangayCoverage)} of all voter records`,
      icon: <EnvironmentOutlined />,
      iconClass: "bg-teal-50 text-teal-700",
      detail: pct(barangayCoverage),
    },
    {
      label: "Purok tagged",
      value: whole(assignedPurok),
      description: `${pct(purokCoverage)} of all voter records`,
      icon: <ApartmentOutlined />,
      iconClass: "bg-emerald-50 text-emerald-700",
      detail: pct(purokCoverage),
    },
    {
      label: "Total households",
      value: snapshot.total_households == null ? "—" : whole(snapshot.total_households),
      description: "Listed in the household directory",
      icon: <HomeOutlined />,
      iconClass: "bg-indigo-50 text-indigo-700",
    },
  ];

  const reviewItems = [
    {
      label: "No barangay assignment",
      value: withoutBarangay,
      description: "Records that still need a primary location",
      tone: "bg-amber-50 text-amber-700",
    },
    {
      label: "Barangay set, purok missing",
      value: withoutPurok,
      description: "Records needing a more precise location",
      tone: "bg-blue-50 text-blue-700",
    },
    {
      label: "Occupation not recorded",
      value: withoutOccupation,
      description: "Records requiring demographic completion",
      tone: "bg-slate-100 text-slate-700",
    },
  ];

  return (
    <Layout>
      <Head>
        <title>Administrator Dashboard</title>
      </Head>

      <main className="dashboard-page">
        <header className="dashboard-header">
          <div>
            <p className="dashboard-eyebrow">Administrator overview</p>
            <h1>Voter geographic coverage</h1>
            <p className="dashboard-description">
              Monitor location assignments, identify incomplete records, and review voter data across barangays and puroks.
            </p>
          </div>
          <div className="dashboard-live-badge">
            <span className="dashboard-live-dot" />
            Masterlist summary
          </div>
        </header>

        {loading ? (
          <LocationLoader progress={loadingProgress} label="Loading dashboard" />
        ) : loadError ? (
          <div className="dashboard-card dashboard-empty">
            <p role="alert">{loadError}</p>
            <button className="dashboard-retry" type="button" onClick={retry}>Try again</button>
          </div>
        ) : !insights ? (
          <p className="dashboard-card dashboard-empty">No voter analytics available yet.</p>
        ) : (
          <>
            <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="Key voter metrics">
              {kpis.map((item) => (
                <article key={item.label} className="dashboard-kpi">
                  <div className="flex items-start justify-between gap-4">
                    <div className={`dashboard-kpi-icon ${item.iconClass}`}>{item.icon}</div>
                    {item.detail && <span className="dashboard-kpi-detail">{item.detail}</span>}
                  </div>
                  <p className="dashboard-kpi-label">{item.label}</p>
                  <p className="dashboard-kpi-value">{item.value}</p>
                  <p className="dashboard-kpi-description">{item.description}</p>
                </article>
              ))}
            </section>

            <section className="grid grid-cols-1 gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(340px,0.65fr)]">
              <article className="dashboard-card">
                <div className="dashboard-section-heading">
                  <div>
                    <p className="dashboard-section-kicker">Location completeness</p>
                    <h2>Geographic coverage</h2>
                  </div>
                  <EnvironmentOutlined className="dashboard-heading-icon" />
                </div>

                <div className="dashboard-coverage-list">
                  <div className="dashboard-coverage-item">
                    <div className="dashboard-coverage-copy">
                      <div>
                        <h3>Barangay assignment</h3>
                        <p>{whole(assignedBarangay)} of {whole(totalVoters)} voters</p>
                      </div>
                      <strong>{pct(barangayCoverage)}</strong>
                    </div>
                    <progress
                      className="dashboard-coverage-progress"
                      aria-label="Barangay assignment"
                      max={100}
                      value={clamp(barangayCoverage)}
                    />
                  </div>

                  <div className="dashboard-coverage-item">
                    <div className="dashboard-coverage-copy">
                      <div>
                        <h3>Purok assignment</h3>
                        <p>{whole(assignedPurok)} of {whole(totalVoters)} voters</p>
                      </div>
                      <strong>{pct(purokCoverage)}</strong>
                    </div>
                    <progress
                      className="dashboard-coverage-progress dashboard-coverage-progress--purok"
                      aria-label="Purok assignment"
                      max={100}
                      value={clamp(purokCoverage)}
                    />
                  </div>
                </div>

                <div className="dashboard-coverage-note">
                  <BarChartOutlined />
                  <p>
                    Barangay assignment is the primary location baseline. Purok assignment shows the more precise level of completed geo-tagging.
                  </p>
                </div>
              </article>

              <article className="dashboard-card">
                <div className="dashboard-section-heading">
                  <div>
                    <p className="dashboard-section-kicker dashboard-section-kicker--warning">Action queue</p>
                    <h2>Records requiring attention</h2>
                  </div>
                  <WarningOutlined className="dashboard-heading-icon dashboard-heading-icon--warning" />
                </div>

                <div className="dashboard-review-list">
                  {reviewItems.map((item) => (
                    <div key={item.label} className="dashboard-review-item">
                      <div className={`dashboard-review-count ${item.tone}`}>{whole(item.value)}</div>
                      <div>
                        <h3>{item.label}</h3>
                        <p>{item.description}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </article>
            </section>

            <section className="dashboard-card dashboard-barangay-directory">
              <div className="dashboard-section-heading dashboard-section-heading--directory">
                <div>
                  <p className="dashboard-section-kicker">Barangay directory</p>
                  <h2>All available barangays</h2>
                  <p>Review every barangay currently registered in the system, including areas without voter records.</p>
                </div>
                <EnvironmentOutlined className="dashboard-heading-icon" />
              </div>

              <div className="dashboard-directory-summary" aria-label="Barangay directory summary">
                <span><strong>{whole(totalBarangays)}</strong> available</span>
                <span className="dashboard-directory-summary--covered">
                  <strong>{whole(barangaysWithVoters)}</strong> with voters
                </span>
                <span className="dashboard-directory-summary--empty">
                  <strong>{whole(barangaysWithoutVoters)}</strong> without voters
                </span>
              </div>

              <div className="dashboard-directory-toolbar">
                <label className="dashboard-directory-search">
                  <SearchOutlined />
                  <input
                    type="search"
                    value={barangaySearch}
                    onChange={(event) => setBarangaySearch(event.target.value)}
                    placeholder="Search barangay"
                    aria-label="Search all available barangays"
                  />
                </label>
                <p>
                  Showing <strong>{whole(filteredBarangays.length)}</strong> of {whole(totalBarangays)} barangays
                </p>
              </div>

              {filteredBarangays.length > 0 ? (
                <div className="dashboard-directory-grid">
                  {filteredBarangays.map((item) => {
                    const voterTotal = Number(item.total || 0);
                    const isInactive = String(item.status || "ACTIVE").toUpperCase() !== "ACTIVE";

                    return (
                      <article
                        key={item.barangay_id || item.label}
                        className={`dashboard-directory-item${voterTotal === 0 ? " is-empty" : ""}`}
                      >
                        <div className="dashboard-directory-icon" aria-hidden="true">
                          <EnvironmentOutlined />
                        </div>
                        <div className="dashboard-directory-copy">
                          <div className="dashboard-directory-title">
                            <h3>{item.label || "Unnamed barangay"}</h3>
                            {isInactive && <span>Inactive</span>}
                          </div>
                        </div>
                        <div className="dashboard-directory-count">
                          <strong>{whole(voterTotal)}</strong>
                          <span>{voterTotal === 1 ? "voter" : "voters"}</span>
                        </div>
                      </article>
                    );
                  })}
                </div>
              ) : (
                <p className="dashboard-empty">
                  {barangaySearch ? "No barangay matches your search." : "No barangays are available."}
                </p>
              )}
            </section>
          </>
        )}
      </main>

    </Layout>
  );
}
