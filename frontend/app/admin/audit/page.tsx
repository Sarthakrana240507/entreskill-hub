"use client";

import { useEffect, useState } from "react";
import { api, apiErrorMessage } from "@/lib/api";
import { formatDateTime, humanize } from "@/lib/format";
import { Card, StampBadge } from "@/components/ui/Card";
import Button from "@/components/ui/Button";
import Pager from "@/components/ui/Pager";
import { Input, Select } from "@/components/ui/Input";
import { InlineLoading } from "@/components/ui/Loading";

interface LogEntry {
  id: string;
  action: string;
  targetType: string | null;
  targetId: string | null;
  targetLabel: string | null;
  targetExists: boolean;
  metadata?: Record<string, unknown> | null;
  createdAt: string;
  actor: { id: string; name: string; email: string } | null;
}

/** A short human-readable line from the entry's metadata (reason, note, what changed). */
function details(m?: Record<string, unknown> | null): string {
  if (!m) return "";
  const parts: string[] = [];
  if (typeof m.reason === "string") parts.push(`Reason: ${m.reason}`);
  if (typeof m.note === "string") parts.push(`Note: ${m.note}`);
  if (Array.isArray(m.changed)) parts.push(`Changed: ${m.changed.join(", ")}`);
  if (typeof m.steps === "number") parts.push(`${m.steps} steps`);
  if (typeof m.published === "boolean") parts.push(m.published ? "Published" : "Draft");
  if (typeof m.status === "string") parts.push(`Status: ${humanize(m.status)}`);
  return parts.join(" · ");
}

const dayStart = (d: string) => new Date(`${d}T00:00:00`).toISOString();
const dayEnd = (d: string) => new Date(`${d}T23:59:59.999`).toISOString();

export default function AdminAuditLogPage() {
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [actions, setActions] = useState<string[]>([]);
  const [targetTypes, setTargetTypes] = useState<string[]>([]);
  const [action, setAction] = useState("");
  const [targetType, setTargetType] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 });
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(true);

  const filtersActive = Boolean(action || targetType || from || to);
  const dateOrderWrong = Boolean(from && to && from > to);

  useEffect(() => {
    if (dateOrderWrong) return;
    let cancelled = false;
    setIsLoading(true);
    setError("");
    const params: Record<string, string | number> = { page, limit: 25 };
    if (action) params.action = action;
    if (targetType) params.targetType = targetType;
    if (from) params.from = dayStart(from);
    if (to) params.to = dayEnd(to);
    api
      .get("/admin/audit-logs", { params })
      .then((res) => {
        if (cancelled) return;
        setLogs(res.data.data.logs);
        setPagination(res.data.data.pagination);
        setActions(res.data.data.availableActions);
        setTargetTypes(res.data.data.availableTargetTypes);
      })
      .catch((err) => !cancelled && setError(apiErrorMessage(err, "Could not load the audit log.")))
      .finally(() => !cancelled && setIsLoading(false));
    return () => {
      cancelled = true;
    };
  }, [action, targetType, from, to, page, dateOrderWrong]);

  const filter = (setter: (v: string) => void) => (v: string) => {
    setter(v);
    setPage(1);
  };

  return (
    <div>
      <h1 className="font-display text-2xl font-semibold text-ink">Audit Log</h1>
      <p className="mt-1 text-ink-soft">Who did what, to which item, and when. Newest first.</p>

      <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Select label="Action" value={action} onChange={(e) => filter(setAction)(e.target.value)}>
          <option value="">All actions</option>
          {actions.map((a) => <option key={a} value={a}>{humanize(a)}</option>)}
        </Select>
        <Select label="Item type" value={targetType} onChange={(e) => filter(setTargetType)(e.target.value)}>
          <option value="">All items</option>
          {targetTypes.map((t) => <option key={t} value={t}>{humanize(t)}</option>)}
        </Select>
        <Input label="From" type="date" value={from} max={to || undefined} onChange={(e) => filter(setFrom)(e.target.value)} />
        <Input label="To" type="date" value={to} min={from || undefined} onChange={(e) => filter(setTo)(e.target.value)} />
      </div>
      {filtersActive && (
        <div className="mt-3">
          <Button size="sm" variant="ghost" onClick={() => { setAction(""); setTargetType(""); setFrom(""); setTo(""); setPage(1); }}>Clear filters</Button>
        </div>
      )}
      {dateOrderWrong && <p role="alert" className="mt-3 rounded-lg bg-clay/10 px-4 py-3 text-sm text-clay">The start date must not be after the end date.</p>}
      {error && <p role="alert" className="mt-4 rounded-lg bg-clay/10 px-4 py-3 text-sm text-clay">{error}</p>}

      <Card className="relative mt-6 overflow-x-auto">
        {isLoading ? (
          <InlineLoading label="Loading audit log" />
        ) : logs.length === 0 ? (
          <p className="text-center text-ink-soft">{filtersActive ? "No entries match these filters." : "No administrative actions recorded yet."}</p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-paper-line text-xs font-mono uppercase text-ink-soft">
                <th className="pb-3 pr-4">When</th>
                <th className="pb-3 pr-4">Who</th>
                <th className="pb-3 pr-4">Action</th>
                <th className="pb-3 pr-4">Item</th>
                <th className="pb-3">Details</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((l) => (
                <tr key={l.id} className="border-b border-paper-line/60 align-top">
                  <td className="py-3 pr-4 whitespace-nowrap text-ink-soft">{formatDateTime(l.createdAt)}</td>
                  <td className="py-3 pr-4 text-ink">
                    {l.actor ? <>{l.actor.name}<span className="block text-xs text-ink-soft">{l.actor.email}</span></> : <span className="text-ink-soft">System</span>}
                  </td>
                  <td className="py-3 pr-4"><StampBadge tone="ink">{humanize(l.action)}</StampBadge></td>
                  <td className="py-3 pr-4 text-ink">
                    {l.targetType && <span className="block text-xs text-ink-soft">{humanize(l.targetType)}</span>}
                    {l.targetLabel ?? (l.targetId ? <span className="text-ink-soft">{l.targetId.slice(0, 8)}…</span> : "—")}
                    {l.targetLabel && !l.targetExists && <span className="ml-1 text-xs text-ink-soft">(since deleted)</span>}
                  </td>
                  <td className="py-3 text-ink-soft">{details(l.metadata) || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      <Pager page={pagination.page} totalPages={pagination.totalPages} total={pagination.total} noun="entries" disabled={isLoading} onChange={setPage} />
    </div>
  );
}
