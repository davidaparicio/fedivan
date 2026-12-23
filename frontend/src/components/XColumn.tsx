import { useEffect, useRef, useState } from "react";

const WIDGETS_URL = "https://platform.twitter.com/widgets.js";
const EMBED_TIMEOUT_MS = 6_000;

export default function XColumn({ listUrl }: { listUrl: string }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    const container = containerRef.current!;
    setUnavailable(false);

    // widgets.js replaces this link with an iframe. React must not render
    // anything inside the container, because the script rewrites it.
    const link = document.createElement("a");
    link.className = "twitter-timeline";
    link.dataset.theme = "light";
    link.dataset.chrome = "noheader nofooter noborders";
    link.href = listUrl;
    link.textContent = "Loading X List…";

    const script = document.createElement("script");
    script.async = true;
    script.src = WIDGETS_URL;

    container.append(link, script);

    const timer = setTimeout(() => {
      if (!container.querySelector("iframe")) setUnavailable(true);
    }, EMBED_TIMEOUT_MS);

    return () => {
      clearTimeout(timer);
      container.replaceChildren();
    };
  }, [listUrl]);

  return (
    <div className="flex h-full flex-col">
      <header className="shrink-0 border-b border-gray-200 p-3 dark:border-gray-800">
        <h2 className="text-sm font-bold">X — List</h2>
        <p className="text-xs text-gray-500 dark:text-gray-400">
          Public posts from your List, not your Following timeline.
        </p>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto p-3">
        {unavailable && (
          <div className="rounded-lg border border-gray-200 p-6 text-center dark:border-gray-800">
            <p className="text-sm text-gray-600 dark:text-gray-400">
              X embed unavailable — this is common for logged-out browsers since 2023.
            </p>
            <a
              href={listUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-4 inline-block rounded-lg bg-gray-900 px-4 py-2 text-sm text-white hover:bg-gray-700 dark:bg-gray-100 dark:text-gray-900 dark:hover:bg-gray-300"
            >
              Open List on x.com →
            </a>
          </div>
        )}
        <div
          ref={containerRef}
          hidden={unavailable}
          className="text-center text-sm text-gray-500 dark:text-gray-400"
        />
      </div>
    </div>
  );
}
