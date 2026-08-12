import type { Alert } from '../types';
import { Chevron } from './icons';

/** Persistent panel. A green all-clear rather than an empty box when quiet. */
export function AlertsPanel({
  alerts,
  onOpen,
}: {
  alerts: Alert[];
  onOpen: (alert: Alert) => void;
}) {
  if (alerts.length === 0) {
    return (
      <div className="card card-tight">
        <div className="all-clear">
          <span className="dot" />
          No issues — the plan holds to 31 Dec 2026
        </div>
      </div>
    );
  }

  return (
    <div className="card card-tight">
      {alerts.map((alert) => (
        <button key={alert.id} className={`alert ${alert.severity}`} onClick={() => onOpen(alert)}>
          <span className="dot" />
          <span className="row-main" style={{ flex: 1 }}>
            <span className="alert-title">{alert.title}</span>
            <span className="alert-detail">{alert.detail}</span>
          </span>
          <Chevron size={16} />
        </button>
      ))}
    </div>
  );
}
