import type { LinkPreview, Post } from "fedivan-shared";
import { useState, type MouseEvent } from "react";

const MAX_CHARS = 500;

const BADGES = {
  bluesky: { label: "BSky", color: "bg-blue-500" },
  mastodon: { label: "Masto", color: "bg-purple-600" },
};

export default function PostCard({ post }: { post: Post }) {
  const badge = BADGES[post.platform];
  return (
    <a
      href={post.url}
      target="_blank"
      rel="noopener noreferrer"
      className="flex gap-3 rounded-lg border border-gray-200 p-3 transition-colors hover:bg-gray-50 dark:border-gray-800 dark:hover:bg-gray-900"
    >
      <Avatar post={post} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="truncate text-sm font-semibold">{post.author}</span>
          <span className="min-w-0 flex-1 truncate text-xs text-gray-500 dark:text-gray-400">
            {post.handle}
          </span>
          <span className={`rounded-full px-1.5 py-0.5 text-[10px] text-white ${badge.color}`}>
            {badge.label}
          </span>
        </div>

        <PostText text={post.text} />

        {post.media.length > 0 && (
          <div className={`mt-2 grid gap-1 ${post.media.length > 1 ? "grid-cols-2" : ""}`}>
            {post.media.map((item, index) => (
              <img
                key={index}
                src={item.thumbUrl || item.url}
                alt={item.alt ?? ""}
                loading="lazy"
                className="max-h-48 w-full rounded-md object-cover"
              />
            ))}
          </div>
        )}

        {post.link && <LinkBox link={post.link} />}

        <footer className="mt-2 flex gap-4 text-xs text-gray-500 dark:text-gray-400">
          <span title="Likes">♥ {post.likeCount}</span>
          <span title="Reposts">⟳ {post.repostCount}</span>
          <span title="Replies">💬 {post.replyCount}</span>
          <time dateTime={post.createdAt} className="ml-auto">
            {new Date(post.createdAt).toLocaleString(undefined, {
              month: "short",
              day: "numeric",
              hour: "2-digit",
              minute: "2-digit",
            })}
          </time>
        </footer>
      </div>
    </a>
  );
}

function Avatar({ post }: { post: Post }) {
  if (post.avatar) {
    return <img src={post.avatar} alt="" loading="lazy" className="size-10 shrink-0 rounded-full object-cover" />;
  }
  return (
    <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-gray-200 font-semibold text-gray-500 dark:bg-gray-700 dark:text-gray-300">
      {post.author.slice(0, 1).toUpperCase()}
    </span>
  );
}

function PostText({ text }: { text: string }) {
  const [expanded, setExpanded] = useState(false);
  // Count code points, so the cut never leaves half a character behind.
  const chars = Array.from(text);
  const isLong = chars.length > MAX_CHARS;

  function toggle(event: MouseEvent) {
    // The whole card is a link: do not follow it.
    event.preventDefault();
    event.stopPropagation();
    setExpanded(!expanded);
  }

  if (!text) return null;
  return (
    <>
      <p className="mt-1 text-sm wrap-anywhere whitespace-pre-wrap">
        {isLong && !expanded ? `${chars.slice(0, MAX_CHARS).join("")}…` : text}
      </p>
      {isLong && (
        <button type="button" onClick={toggle} className="mt-1 text-xs text-blue-500 hover:underline">
          {expanded ? "show less" : "show more"}
        </button>
      )}
    </>
  );
}

function LinkBox({ link }: { link: LinkPreview }) {
  return (
    <div className="mt-2 overflow-hidden rounded-md border border-gray-200 text-xs dark:border-gray-700">
      {link.image && (
        <img src={link.image} alt="" loading="lazy" className="max-h-32 w-full object-cover" />
      )}
      <div className="p-2">
        <p className="font-medium wrap-anywhere">{link.title || link.url}</p>
        {link.description && (
          <p className="mt-0.5 line-clamp-2 text-gray-500 dark:text-gray-400">{link.description}</p>
        )}
      </div>
    </div>
  );
}
