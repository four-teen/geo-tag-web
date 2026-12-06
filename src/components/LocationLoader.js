/** @param {{ progress?: { percent?: number, status?: string } | null, label: string, status?: string, compact?: boolean, inline?: boolean }} props */
export default function LocationLoader({ progress, label, status = `${label}…`, compact = false, inline = false }) {
  const { percent, status: currentStatus = status } = progress ?? {};
  const known = Number.isFinite(percent);
  const variant = inline ? " dashboard-loader--inline" : compact ? " dashboard-loader--compact" : "";

  return (
    <div className={`dashboard-card dashboard-loader${variant}`}>
      <div className="dashboard-loader-map" aria-hidden="true">
        <span className="dashboard-loader-shadow" />
        <span className="dashboard-loader-pin" />
      </div>
      <div
        className="dashboard-loader-progress"
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={known ? percent : undefined}
      >
        <p className="dashboard-loader-value">{known ? <>{percent}<span>%</span></> : "…"}</p>
        <div className={`dashboard-loader-track${known ? "" : " dashboard-loader-track--waiting"}`}>
          <span style={known ? { transform: `scaleX(${percent / 100})` } : undefined} />
        </div>
      </div>
      <p className="dashboard-loader-status" role="status">{currentStatus}</p>
    </div>
  );
}
