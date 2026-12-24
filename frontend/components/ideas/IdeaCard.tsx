"use client";

import Link from "next/link";
import { Card, Pill, StampBadge } from "@/components/ui/Card";
import type { BusinessIdea } from "@/lib/types";
import { Bookmark, Clock, IndianRupee } from "lucide-react";
import { useState } from "react";
import { api } from "@/lib/api";
import { formatRupeesShort } from "@/lib/format";
import clsx from "clsx";

function formatCost(min: number, max: number) {
  return `${formatRupeesShort(min)} – ${formatRupeesShort(max)}`;
}

// Full class names (not built from fragments) so Tailwind's production purge keeps them.
const difficultyClass: Record<string, string> = {
  BEGINNER: "text-workshop-dark",
  INTERMEDIATE: "text-marigold-dark",
  ADVANCED: "text-clay",
};

export default function IdeaCard({ idea, canBookmark = false }: { idea: BusinessIdea; canBookmark?: boolean }) {
  const [bookmarked, setBookmarked] = useState(Boolean(idea.isBookmarked));
  const [isToggling, setIsToggling] = useState(false);
  const [bookmarkError, setBookmarkError] = useState(false);

  async function toggleBookmark() {
    if (isToggling) return;
    setIsToggling(true);
    setBookmarkError(false);
    try {
      const { data } = await api.post(`/ideas/${idea.id}/bookmark`);
      setBookmarked(data.data.bookmarked);
    } catch {
      setBookmarkError(true);
    } finally {
      setIsToggling(false);
    }
  }

  return (
    // The bookmark button is a sibling of the link (not nested inside it): interactive
    // elements inside <a> are invalid HTML and break keyboard / screen-reader use.
    <div className="relative h-full">
      <Link href={`/ideas/${idea.id}`} className="block h-full">
        <Card className="h-full cursor-pointer">
          {typeof idea.matchScore === "number" && (
            <div className="mb-3">
              <StampBadge tone="workshop">{idea.matchScore}% Match</StampBadge>
            </div>
          )}

          <h3 className="font-display text-xl font-semibold text-ink pr-10">{idea.title}</h3>
          <p className="mt-2 text-sm text-ink-soft line-clamp-2">{idea.summary}</p>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Pill>{idea.category}</Pill>
            <span className={clsx("text-xs font-mono font-medium", difficultyClass[idea.difficulty])}>{idea.difficulty}</span>
          </div>

          <div className="mt-4 flex items-center gap-4 border-t border-paper-line pt-4 text-xs text-ink-soft">
            <span className="flex items-center gap-1"><IndianRupee size={14} /> {formatCost(idea.estimatedCostMin, idea.estimatedCostMax)}</span>
            <span className="flex items-center gap-1"><Clock size={14} /> ~{idea.timeToLaunchDays} days to launch</span>
          </div>
        </Card>
      </Link>

      {canBookmark && (
        <button
          type="button"
          onClick={toggleBookmark}
          disabled={isToggling}
          aria-pressed={bookmarked}
          aria-label={bookmarked ? "Remove bookmark" : "Add bookmark"}
          title={bookmarkError ? "Could not update bookmark — try again" : undefined}
          className={clsx(
            "absolute right-3 top-3 rounded-full p-2 transition-colors hover:text-marigold focus:outline-none focus-visible:ring-2 focus-visible:ring-marigold",
            bookmarkError ? "text-clay" : "text-ink-soft"
          )}
        >
          <Bookmark size={20} className={clsx(bookmarked && "fill-marigold text-marigold")} />
        </button>
      )}
    </div>
  );
}
