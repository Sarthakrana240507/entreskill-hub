"use client";

import { useCallback, useEffect, useState } from "react";
import { useRequireAuth } from "@/lib/useRequireAuth";
import { api, apiErrorMessage } from "@/lib/api";
import { announceNotificationsChanged } from "@/lib/events";
import { formatDateTime } from "@/lib/format";
import { Card } from "@/components/ui/Card";
import Button from "@/components/ui/Button";
import type { AppNotification } from "@/lib/types";
import clsx from "clsx";
import { PageLoading } from "@/components/ui/Loading";

export default function NotificationsPage() {
  const { user, isLoading: authLoading } = useRequireAuth();
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const { data } = await api.get("/notifications/mine");
      setNotifications(data.data.notifications);
      setUnreadCount(data.data.unreadCount);
    } catch (err) {
      setError(apiErrorMessage(err, "Could not load your notifications."));
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (user) load();
  }, [user, load]);

  async function markRead(id: string) {
    setBusy(id);
    setError("");
    try {
      await api.patch(`/notifications/${id}/read`);
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
      setUnreadCount((c) => Math.max(0, c - 1));
      announceNotificationsChanged();
    } catch (err) {
      setError(apiErrorMessage(err, "Could not update this notification."));
    } finally {
      setBusy(null);
    }
  }

  async function markAllRead() {
    setBusy("all");
    setError("");
    try {
      await api.patch("/notifications/read-all");
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
      announceNotificationsChanged();
    } catch (err) {
      setError(apiErrorMessage(err, "Could not update your notifications."));
    } finally {
      setBusy(null);
    }
  }

  if (authLoading || !user) return <PageLoading />;

  return (
    <div className="ledger-bg min-h-[calc(100vh-180px)] px-6 py-12">
      <div className="mx-auto max-w-3xl">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-display text-3xl font-semibold text-ink">Notifications</h1>
            <p className="mt-1 text-ink-soft">{unreadCount === 0 ? "You're all caught up." : `${unreadCount} unread`}</p>
          </div>
          {unreadCount > 0 && (
            <Button size="sm" variant="outline" isLoading={busy === "all"} onClick={markAllRead}>
              Mark all as read
            </Button>
          )}
        </div>

        {error && <p role="alert" className="mt-6 rounded-lg bg-clay/10 px-4 py-3 text-sm text-clay">{error}</p>}

        <div className="mt-6 space-y-3">
          {isLoading ? (
            [1, 2, 3].map((i) => <div key={i} className="h-16 animate-pulse rounded-card border border-paper-line bg-white" />)
          ) : notifications.length === 0 ? (
            <Card className="text-center text-ink-soft">Nothing here yet. Updates about your mentorship, applications and resources will appear here.</Card>
          ) : (
            notifications.map((n) => (
              <Card key={n.id} className={clsx("flex items-start justify-between gap-4", !n.isRead && "border-l-4 border-l-marigold")}>
                <div>
                  <h3 className={clsx("text-sm text-ink", n.isRead ? "font-medium" : "font-semibold")}>{n.title}</h3>
                  <p className="mt-1 text-sm text-ink-soft">{n.body}</p>
                  <p className="mt-1 text-xs text-ink-soft/70">{formatDateTime(n.createdAt)}</p>
                </div>
                {!n.isRead && (
                  <Button size="sm" variant="ghost" isLoading={busy === n.id} onClick={() => markRead(n.id)} aria-label={`Mark "${n.title}" as read`}>
                    Mark read
                  </Button>
                )}
              </Card>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
