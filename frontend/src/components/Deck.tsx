import type { TimelineResponse } from "fedivan-shared";
import { useEffect, useState } from "react";
import MergedColumn from "./MergedColumn";
import XColumn from "./XColumn";

const COLUMN_LABELS = {
  merged: "Merged Timeline",
  x: "X — List",
};
type ColumnId = keyof typeof COLUMN_LABELS;

const ALL_COLUMNS = Object.keys(COLUMN_LABELS) as ColumnId[];
const STORAGE_KEY = "fedivan-columns";

function loadColumns(): ColumnId[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
    if (Array.isArray(saved)) return [...new Set(saved)].filter((id) => ALL_COLUMNS.includes(id));
  } catch {
    // Unreadable: fall back to the default layout.
  }
  return ALL_COLUMNS;
}

export default function Deck({ timeline }: { timeline: TimelineResponse }) {
  const [columns, setColumns] = useState(loadColumns);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(columns));
    } catch {
      // Storage is blocked or full: the layout just will not be remembered.
    }
  }, [columns]);

  function swap(a: number, b: number) {
    const next = [...columns];
    [next[a], next[b]] = [next[b], next[a]];
    setColumns(next);
  }

  const removed = ALL_COLUMNS.filter((id) => !columns.includes(id));

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {removed.length > 0 && (
        <div className="flex shrink-0 items-center gap-2 border-b border-gray-200 px-4 py-2 text-xs dark:border-gray-800">
          <span className="text-gray-500 dark:text-gray-400">Add column:</span>
          {removed.map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => setColumns([...columns, id])}
              className="rounded bg-gray-100 px-2 py-1 hover:bg-gray-200 dark:bg-gray-800 dark:hover:bg-gray-700"
            >
              + {COLUMN_LABELS[id]}
            </button>
          ))}
        </div>
      )}

      <div className="flex min-h-0 flex-1 snap-x snap-mandatory overflow-x-auto md:snap-none">
        {columns.map((id, index) => (
          <section
            key={id}
            aria-label={COLUMN_LABELS[id]}
            className="flex w-[100vw] shrink-0 snap-center flex-col border-r border-gray-200 md:w-[380px] dark:border-gray-800"
          >
            <div className="flex shrink-0 items-center gap-1 border-b border-gray-200 bg-gray-50 px-2 py-1 dark:border-gray-800 dark:bg-gray-900">
              <BarButton label="Move left" disabled={index === 0} onClick={() => swap(index, index - 1)}>
                ←
              </BarButton>
              <BarButton
                label="Move right"
                disabled={index === columns.length - 1}
                onClick={() => swap(index, index + 1)}
              >
                →
              </BarButton>
              <span className="ml-auto" />
              <BarButton
                label="Remove column"
                onClick={() => setColumns(columns.filter((other) => other !== id))}
              >
                ×
              </BarButton>
            </div>

            <div className="min-h-0 flex-1">
              {id === "merged" && <MergedColumn posts={timeline.posts} errors={timeline.errors} />}
              {id === "x" &&
                (timeline.statuses.xListUrl ? (
                  <XColumn listUrl={timeline.statuses.xListUrl} />
                ) : (
                  <p className="p-6 pt-12 text-center text-sm text-gray-500 dark:text-gray-400">
                    No X List configured. Open settings to add one.
                  </p>
                ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}

interface BarButtonProps {
  label: string;
  disabled?: boolean;
  onClick: () => void;
  children: string;
}

function BarButton({ label, disabled, onClick, children }: BarButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="rounded px-2 py-0.5 text-sm text-gray-500 enabled:hover:bg-gray-200 enabled:hover:text-gray-900 disabled:opacity-30 dark:text-gray-400 dark:enabled:hover:bg-gray-700 dark:enabled:hover:text-gray-100"
    >
      {children}
    </button>
  );
}
