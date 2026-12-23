import type { ConnectionStatus, XConnectionStatus } from "fedivan-shared";
import { useEffect, useState } from "react";
import ConnectPanel from "./components/ConnectPanel";
import Deck from "./components/Deck";
import { useTimeline } from "./useTimeline";

/** Outcome of the Mastodon OAuth flow, which ends with a redirect back here. */
const OAUTH_NOTICES: Record<string, string> = {
  denied: "Mastodon was not connected: the authorization was refused.",
  failed: "Mastodon could not be connected. Please try again.",
};

function readOAuthNotice(): string | undefined {
  const result = new URLSearchParams(window.location.search).get("mastodon");
  return result ? OAUTH_NOTICES[result] : undefined;
}

export default function App() {
  const { data, error, refresh } = useTimeline();
  const [panelOpen, setPanelOpen] = useState(false);
  const [notice, setNotice] = useState(readOAuthNotice);

  useEffect(() => {
    // Drop ?mastodon=… so that reloading does not show the notice again.
    if (window.location.search) window.history.replaceState(null, "", window.location.pathname);
  }, []);

  return (
    <div className="flex h-dvh flex-col bg-white text-gray-900 dark:bg-gray-950 dark:text-gray-100">
      <header className="flex shrink-0 items-center justify-between border-b border-gray-200 px-4 py-2 dark:border-gray-800">
        <h1 className="text-lg font-bold tracking-tight">Fedivan</h1>
        {data && (
          <div className="flex items-center gap-3">
            <StatusPill label="Bluesky" status={data.statuses.bluesky} />
            <StatusPill label="Mastodon" status={data.statuses.mastodon} />
            <StatusPill
              label={data.statuses.x === "configured" ? "X (configured)" : "X (not configured)"}
              status={data.statuses.x}
            />
            <button
              type="button"
              onClick={() => setPanelOpen(true)}
              className="rounded-lg bg-gray-100 px-3 py-1.5 text-xs hover:bg-gray-200 dark:bg-gray-800 dark:hover:bg-gray-700"
            >
              Settings
            </button>
          </div>
        )}
      </header>

      {notice && (
        <Banner text={notice} action="Dismiss" onAction={() => setNotice(undefined)} />
      )}
      {data && error && <Banner text={error} action="Retry" onAction={refresh} />}

      {data && <Deck timeline={data} />}
      {!data && !error && <p className="m-auto animate-pulse text-sm text-gray-500">Loading…</p>}
      {!data && error && (
        <div role="alert" className="m-auto p-6 text-center text-sm text-gray-500 dark:text-gray-400">
          <p>
            Could not load timeline.{" "}
            <button type="button" onClick={refresh} className="text-blue-500 hover:underline">
              Retry
            </button>
          </p>
          <p className="mt-1 text-xs">{error}</p>
        </div>
      )}

      {data && panelOpen && (
        <ConnectPanel
          statuses={data.statuses}
          onDone={() => {
            setPanelOpen(false);
            refresh();
          }}
        />
      )}
    </div>
  );
}

function Banner({ text, action, onAction }: { text: string; action: string; onAction: () => void }) {
  return (
    <div
      role="alert"
      className="flex shrink-0 items-center justify-between gap-4 bg-amber-50 px-4 py-2 text-xs text-amber-900 dark:bg-amber-950 dark:text-amber-200"
    >
      {text}
      <button type="button" onClick={onAction} className="font-semibold hover:underline">
        {action}
      </button>
    </div>
  );
}

type PillStatus = ConnectionStatus | XConnectionStatus;

const DOT_COLORS: Record<PillStatus, string> = {
  connected: "bg-green-500",
  configured: "bg-green-500",
  not_connected: "bg-gray-300 dark:bg-gray-600",
  not_configured: "bg-gray-300 dark:bg-gray-600",
  error: "bg-red-500",
  rate_limited: "bg-yellow-500",
};

function StatusPill({ label, status }: { label: string; status: PillStatus }) {
  return (
    <span
      title={status.replace("_", " ")}
      className="hidden items-center gap-1.5 text-xs text-gray-500 sm:flex dark:text-gray-400"
    >
      <span className={`size-2 rounded-full ${DOT_COLORS[status]}`} />
      {label}
    </span>
  );
}
