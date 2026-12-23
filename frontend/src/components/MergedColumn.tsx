import type { TimelineResponse } from "fedivan-shared";
import { useState } from "react";
import PostCard from "./PostCard";

type Props = Pick<TimelineResponse, "posts" | "errors">;

export default function MergedColumn({ posts, errors }: Props) {
  const [visible, setVisible] = useState({ bluesky: true, mastodon: true });
  const [search, setSearch] = useState("");

  const query = search.trim().toLowerCase();
  const shown = posts.filter(
    (post) =>
      visible[post.platform] &&
      [post.text, post.author, post.handle].some((field) => field.toLowerCase().includes(query)),
  );

  return (
    <div className="flex h-full flex-col">
      <header className="flex shrink-0 items-center gap-2 border-b border-gray-200 p-3 dark:border-gray-800">
        <ToggleChip
          label="Bluesky"
          color="bg-blue-500"
          active={visible.bluesky}
          onClick={() => setVisible({ ...visible, bluesky: !visible.bluesky })}
        />
        <ToggleChip
          label="Mastodon"
          color="bg-purple-600"
          active={visible.mastodon}
          onClick={() => setVisible({ ...visible, mastodon: !visible.mastodon })}
        />
        <input
          type="search"
          aria-label="Search posts"
          placeholder="Search…"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className="ml-auto w-32 rounded border border-gray-300 bg-transparent px-2 py-1 text-xs dark:border-gray-700"
        />
      </header>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
        {Object.entries(errors).map(([platform, message]) => (
          <p
            key={platform}
            role="alert"
            className="rounded bg-red-50 p-2 text-xs text-red-700 dark:bg-red-950 dark:text-red-300"
          >
            {platform}: {message}
          </p>
        ))}
        {shown.map((post) => (
          <PostCard key={`${post.platform}-${post.id}`} post={post} />
        ))}
        {shown.length === 0 && (
          <p className="pt-8 text-center text-sm text-gray-500 dark:text-gray-400">
            No posts to show. Connect a platform to get started.
          </p>
        )}
      </div>
    </div>
  );
}

interface ToggleChipProps {
  label: string;
  color: string;
  active: boolean;
  onClick: () => void;
}

function ToggleChip({ label, color, active, onClick }: ToggleChipProps) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`rounded-full px-2.5 py-1 text-xs transition-colors ${
        active ? `${color} text-white` : "bg-gray-200 text-gray-600 dark:bg-gray-800 dark:text-gray-400"
      }`}
    >
      {label}
    </button>
  );
}
