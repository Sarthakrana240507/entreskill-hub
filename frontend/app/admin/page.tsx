"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api, apiErrorMessage } from "@/lib/api";
import { useDocumentTitle } from "@/lib/useDocumentTitle";
import { formatDateTime, humanize } from "@/lib/format";
import { Card } from "@/components/ui/Card";
import ProgressBar from "@/components/ui/ProgressBar";
import clsx from "clsx";
import { Users, Award, Lightbulb, FileCheck, Flag, TrendingUp, MessageSquare, CheckCircle2, type LucideIcon } from "lucide-react";
import { InlineLoading } from "@/components/ui/Loading";

interface Summary {
  totalUsers: number;
  usersByRole: { USER: number; MENTOR: number; ADMIN: number };
  inactiveUsers: number;
  totalMentors: number;
  pendingMentors: number;
  suspendedMentors: number;
  publishedIdeas: number;
  draftIdeas: number;
  pendingResources: number;
  openReports: number;
  totalRoadmapsStarted: number;
  roadmapsInProgress: number;
  totalRoadmapsCompleted: number;
  roadmapCompletionRate: number;
  averageRoadmapProgress: number;
  feedbackCount: number;
  averageFeedbackRating: number | null;
}

interface Activity {
  id: string;
  action: string;
  createdAt: string;
  targetType: string | null;
  targetLabel: string | null;
  actor: { name: string } | null;
}

interface Stat {
  icon: LucideIcon;
  label: string;
  value: number | string;
  detail?: string;
  color: string;
  href?: string;
  /** Highlight items that are waiting for an admin. */
  attention?: boolean;
}

function StatCard({ stat }: { stat: Stat }) {
  const body = (
    <Card className={clsx("h-full", stat.href && "hover:shadow-md", stat.attention && "border-l-4 border-l-clay")}>
      <stat.icon className={stat.color} size={20} aria-hidden />
      <p className="mt-3 font-mono text-3xl font-semibold text-ink">{stat.value}</p>
      <p className="mt-1 text-xs font-medium text-ink">{stat.label}</p>
      {stat.detail && <p className="mt-0.5 text-xs text-ink-soft">{stat.detail}</p>}
    </Card>
  );
  return stat.href ? (
    <Link href={stat.href} className="block rounded-card focus:outline-none focus-visible:ring-2 focus-visible:ring-marigold">
      {body}
    </Link>
  ) : (
    body
  );
}

function Section({ title, stats }: { title: string; stats: Stat[] }) {
  return (
    <section className="mt-8">
      <h2 className="mb-3 font-display text-lg font-semibold text-ink">{title}</h2>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((s) => (
          <StatCard key={s.label} stat={s} />
        ))}
      </div>
    </section>
  );
}

export default function AdminOverviewPage() {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [activity, setActivity] = useState<Activity[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api
      .get("/admin/dashboard")
      .then((res) => setSummary(res.data.data))
      .catch((err) => setError(apiErrorMessage(err, "Could not load dashboard summary.")));
    api
      .get("/admin/audit-logs", { params: { limit: 6 } })
      .then((res) => setActivity(res.data.data.logs))
      .catch(() => setActivity([])); // recent activity is secondary; the figures above still show
  }, []);

  useDocumentTitle("Admin overview");

  return (
    <div>
      <h1 className="font-display text-2xl font-semibold text-ink">Platform Overview</h1>
      <p className="mt-1 text-ink-soft">A live snapshot of EntreSkill Hub. Cards with a link take you to where the work is.</p>

      {error && <p role="alert" className="mt-6 rounded-lg bg-clay/10 px-4 py-3 text-sm text-clay">{error}</p>}

      {!summary ? (
        !error && (
          <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[1, 2, 3, 4].map((i) => <div key={i} className="h-28 animate-pulse rounded-card border border-paper-line bg-white" />)}
          </div>
        )
      ) : (
        <>
          <Section
            title="People"
            stats={[
              {
                icon: Users, label: "Accounts", value: summary.totalUsers, color: "text-marigold", href: "/admin/users",
                detail: `${summary.usersByRole.USER} learners · ${summary.usersByRole.MENTOR} mentors · ${summary.usersByRole.ADMIN} admins${summary.inactiveUsers ? ` · ${summary.inactiveUsers} disabled` : ""}`,
              },
              { icon: Award, label: "Approved mentors", value: summary.totalMentors, color: "text-workshop", href: "/admin/mentors", detail: summary.suspendedMentors ? `${summary.suspendedMentors} suspended` : undefined },
              { icon: Award, label: "Mentor applications waiting", value: summary.pendingMentors, color: "text-clay", href: "/admin/mentors", attention: summary.pendingMentors > 0 },
              { icon: Flag, label: "Open reports", value: summary.openReports, color: "text-clay", href: "/admin/reports", attention: summary.openReports > 0 },
            ]}
          />

          <Section
            title="Content"
            stats={[
              { icon: Lightbulb, label: "Published ideas", value: summary.publishedIdeas, color: "text-ink", href: "/admin/ideas", detail: `${summary.draftIdeas} draft${summary.draftIdeas === 1 ? "" : "s"}` },
              { icon: FileCheck, label: "Content awaiting approval", value: summary.pendingResources, color: "text-clay", href: "/admin/resources", attention: summary.pendingResources > 0 },
              {
                icon: MessageSquare, label: "Feedback received", value: summary.feedbackCount, color: "text-marigold", href: "/admin/feedback",
                detail: summary.averageFeedbackRating === null ? "No ratings yet" : `Average rating ${summary.averageFeedbackRating} / 5`,
              },
            ]}
          />

          <section className="mt-8">
            <h2 className="mb-3 font-display text-lg font-semibold text-ink">Learning progress</h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <StatCard stat={{ icon: TrendingUp, label: "Roadmaps started", value: summary.totalRoadmapsStarted, color: "text-marigold" }} />
              <StatCard stat={{ icon: TrendingUp, label: "In progress", value: summary.roadmapsInProgress, color: "text-marigold" }} />
              <StatCard stat={{ icon: CheckCircle2, label: "Completed", value: summary.totalRoadmapsCompleted, color: "text-workshop" }} />
              <StatCard stat={{ icon: CheckCircle2, label: "Completion rate", value: `${summary.roadmapCompletionRate}%`, color: "text-workshop", detail: "Completed ÷ started" }} />
            </div>
            <Card className="mt-4">
              <ProgressBar
                value={summary.averageRoadmapProgress}
                tone="workshop"
                label={summary.totalRoadmapsStarted ? "Average progress across all started roadmaps" : "No learner has started a roadmap yet"}
              />
            </Card>
          </section>

          <section className="mt-8">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-ink">Recent admin activity</h2>
              <Link href="/admin/audit" className="text-sm font-medium text-marigold hover:underline">View full audit log</Link>
            </div>
            <Card>
              {activity === null ? (
                <InlineLoading label="Loading recent activity" />
              ) : activity.length === 0 ? (
                <p className="text-ink-soft">No administrative actions recorded yet.</p>
              ) : (
                <ul className="divide-y divide-paper-line/60">
                  {activity.map((a) => (
                    <li key={a.id} className="flex flex-wrap items-baseline justify-between gap-2 py-2 text-sm">
                      <span className="text-ink">
                        <span className="font-medium">{a.actor?.name ?? "System"}</span> · {humanize(a.action)}
                        {a.targetLabel && <span className="text-ink-soft"> · {a.targetLabel}</span>}
                      </span>
                      <span className="text-xs text-ink-soft">{formatDateTime(a.createdAt)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </section>
        </>
      )}
    </div>
  );
}
