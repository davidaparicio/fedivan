import type { ConnectionStatus, PlatformStatuses } from "fedivan-shared";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import {
  configureXList,
  connectBluesky,
  disconnectBluesky,
  disconnectMastodon,
  disconnectX,
  startMastodonOAuth,
} from "../api";

interface Props {
  statuses: PlatformStatuses;
  /** Closes the panel and refreshes the timeline. */
  onDone: () => void;
}

export default function ConnectPanel({ statuses, onDone }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    // showModal() brings the backdrop, the focus trap and Escape to close.
    if (!dialogRef.current!.open) dialogRef.current!.showModal();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="connect-title"
      onClose={onDone}
      className="m-auto w-[calc(100%-2rem)] max-w-md space-y-4 rounded-xl bg-white p-6 text-gray-900 shadow-xl backdrop:bg-black/50 dark:bg-gray-900 dark:text-gray-100"
    >
      <div className="flex items-center justify-between">
        <h2 id="connect-title" className="text-lg font-bold">
          Connect platforms
        </h2>
        <button
          type="button"
          aria-label="Close"
          onClick={onDone}
          className="px-2 text-xl text-gray-500 hover:text-gray-900 dark:hover:text-gray-100"
        >
          ×
        </button>
      </div>
      <BlueskySection
        status={statuses.bluesky}
        handle={statuses.handles.bluesky}
        onDone={onDone}
      />
      <MastodonSection
        status={statuses.mastodon}
        handle={statuses.handles.mastodon}
        onDone={onDone}
      />
      <XSection listUrl={statuses.xListUrl} onDone={onDone} />
    </dialog>
  );
}

/** Runs one request at a time and keeps its error for display. */
function useAction() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  async function run(action: () => Promise<void>) {
    setPending(true);
    setError(undefined);
    try {
      await action();
    } catch (failure) {
      setError((failure as Error).message);
      setPending(false);
    }
  }

  return { pending, error, run };
}

interface AccountSectionProps {
  status: ConnectionStatus;
  /** Handle of the connected account. */
  handle?: string;
  onDone: () => void;
}

function BlueskySection({ status, handle, onDone }: AccountSectionProps) {
  const [identifier, setIdentifier] = useState("");
  const [appPassword, setAppPassword] = useState("");
  const { pending, error, run } = useAction();

  function connect(event: FormEvent) {
    event.preventDefault();
    run(async () => {
      await connectBluesky(identifier, appPassword);
      onDone();
    });
  }

  function disconnect() {
    run(async () => {
      await disconnectBluesky();
      onDone();
    });
  }

  return (
    <Section title="🦋 Bluesky" badge={<AccountBadge status={status} />} error={error}>
      {status === "not_connected" ? (
        <form onSubmit={connect} className="space-y-2">
          <TextInput
            label="Handle"
            placeholder="Handle (you.bsky.social)"
            autoComplete="username"
            value={identifier}
            onChange={setIdentifier}
          />
          <TextInput
            label="App password"
            placeholder="App password (not your account password)"
            type="password"
            autoComplete="off"
            value={appPassword}
            onChange={setAppPassword}
          />
          <SubmitButton pending={pending} color="bg-blue-500 enabled:hover:bg-blue-600">
            {pending ? "Connecting…" : "Connect"}
          </SubmitButton>
        </form>
      ) : (
        <DisconnectButton handle={handle} pending={pending} onClick={disconnect} />
      )}
    </Section>
  );
}

function MastodonSection({ status, handle, onDone }: AccountSectionProps) {
  const [instance, setInstance] = useState("");
  const { pending, error, run } = useAction();

  function connect(event: FormEvent) {
    event.preventDefault();
    run(async () => {
      const url = instance.trim();
      const { authorizeUrl } = await startMastodonOAuth(
        /^https?:\/\//i.test(url) ? url : `https://${url}`,
      );
      // Stays pending on purpose: the browser is leaving the page.
      window.location.href = authorizeUrl;
    });
  }

  function disconnect() {
    run(async () => {
      await disconnectMastodon();
      onDone();
    });
  }

  return (
    <Section title="🐘 Mastodon" badge={<AccountBadge status={status} />} error={error}>
      {status === "not_connected" ? (
        <form onSubmit={connect} className="space-y-2">
          <TextInput
            label="Instance URL"
            placeholder="Instance URL (mastodon.social)"
            value={instance}
            onChange={setInstance}
          />
          <SubmitButton pending={pending} color="bg-purple-600 enabled:hover:bg-purple-700">
            {pending ? "Redirecting…" : "Connect via OAuth"}
          </SubmitButton>
        </form>
      ) : (
        <DisconnectButton handle={handle} pending={pending} onClick={disconnect} />
      )}
    </Section>
  );
}

function XSection({ listUrl, onDone }: { listUrl?: string; onDone: () => void }) {
  const [url, setUrl] = useState("");
  const { pending, error, run } = useAction();

  function save(event: FormEvent) {
    event.preventDefault();
    run(async () => {
      await configureXList(url);
      onDone();
    });
  }

  function remove() {
    run(async () => {
      await disconnectX();
      onDone();
    });
  }

  return (
    <Section
      title="𝕏 X (List)"
      badge={<Badge tone={listUrl ? "good" : "neutral"}>{listUrl ? "Configured" : "Not configured"}</Badge>}
      error={error}
    >
      {listUrl ? (
        <div className="flex items-center justify-between gap-4 text-sm">
          <span className="truncate text-gray-600 dark:text-gray-400">{listUrl}</span>
          <DangerButton pending={pending} onClick={remove}>
            Remove
          </DangerButton>
        </div>
      ) : (
        <form onSubmit={save} className="space-y-2">
          <p className="text-xs text-gray-500 dark:text-gray-400">
            Paste the URL of a public X List to embed its posts. No API key needed.
          </p>
          <TextInput
            label="List URL"
            placeholder="https://x.com/i/lists/123456"
            value={url}
            onChange={setUrl}
          />
          <SubmitButton
            pending={pending}
            color="bg-gray-900 enabled:hover:bg-gray-700 dark:bg-gray-700 dark:enabled:hover:bg-gray-600"
          >
            Save List
          </SubmitButton>
        </form>
      )}
    </Section>
  );
}

interface SectionProps {
  title: string;
  badge: ReactNode;
  error?: string;
  children: ReactNode;
}

function Section({ title, badge, error, children }: SectionProps) {
  return (
    <section className="space-y-3 rounded-lg border border-gray-200 p-4 dark:border-gray-700">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold">{title}</h3>
        {badge}
      </div>
      {children}
      {error && (
        <p role="alert" className="text-xs text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
    </section>
  );
}

const BADGE_TONES = {
  good: "bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300",
  bad: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300",
  warning: "bg-yellow-100 text-yellow-800 dark:bg-yellow-950 dark:text-yellow-300",
  neutral: "bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400",
};

function Badge({ tone, children }: { tone: keyof typeof BADGE_TONES; children: string }) {
  return <span className={`rounded-full px-2 py-0.5 text-[11px] ${BADGE_TONES[tone]}`}>{children}</span>;
}

function AccountBadge({ status }: { status: ConnectionStatus }) {
  switch (status) {
    case "connected":
      return <Badge tone="good">Connected</Badge>;
    case "error":
      return <Badge tone="bad">Error</Badge>;
    case "rate_limited":
      return <Badge tone="warning">Rate limited</Badge>;
    case "not_connected":
      return <Badge tone="neutral">Not connected</Badge>;
  }
}

interface TextInputProps {
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
  type?: "text" | "password";
  autoComplete?: string;
}

function TextInput({ label, onChange, ...input }: TextInputProps) {
  return (
    <input
      {...input}
      aria-label={label}
      required
      autoCapitalize="none"
      spellCheck={false}
      onChange={(event) => onChange(event.target.value)}
      className="w-full rounded border border-gray-300 bg-transparent px-2 py-1.5 text-sm dark:border-gray-600"
    />
  );
}

interface SubmitButtonProps {
  pending: boolean;
  color: string;
  children: string;
}

function SubmitButton({ pending, color, children }: SubmitButtonProps) {
  return (
    <button
      type="submit"
      disabled={pending}
      className={`w-full rounded py-1.5 text-sm text-white disabled:opacity-60 ${color}`}
    >
      {children}
    </button>
  );
}

interface DisconnectButtonProps {
  handle?: string;
  pending: boolean;
  onClick: () => void;
}

function DisconnectButton({ handle, pending, onClick }: DisconnectButtonProps) {
  return (
    <div className="flex items-center justify-between gap-4 text-sm">
      <span className="truncate text-gray-600 dark:text-gray-400">{handle}</span>
      <DangerButton pending={pending} onClick={onClick}>
        Disconnect
      </DangerButton>
    </div>
  );
}

interface DangerButtonProps {
  pending: boolean;
  onClick: () => void;
  children: string;
}

function DangerButton({ pending, onClick, children }: DangerButtonProps) {
  return (
    <button
      type="button"
      disabled={pending}
      onClick={onClick}
      className="shrink-0 text-red-600 hover:underline disabled:opacity-60 dark:text-red-400"
    >
      {children}
    </button>
  );
}
