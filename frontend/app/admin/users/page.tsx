"use client";

import { useEffect, useState } from "react";
import { api, apiErrorMessage } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { formatDateTime } from "@/lib/format";
import { Card, StampBadge } from "@/components/ui/Card";
import Button from "@/components/ui/Button";
import ConfirmButton from "@/components/ui/ConfirmButton";
import Pager from "@/components/ui/Pager";
import { Input, Select } from "@/components/ui/Input";
import { InlineLoading } from "@/components/ui/Loading";

interface AdminUser {
  id: string;
  name: string;
  email: string;
  role: string;
  isActive: boolean;
  createdAt: string;
}

interface Pagination {
  page: number;
  totalPages: number;
  total: number;
}

const PAGE_SIZE = 20;

export default function AdminUsersPage() {
  const { user: me } = useAuth();
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [search, setSearch] = useState("");
  const [role, setRole] = useState("");
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState<Pagination>({ page: 1, totalPages: 1, total: 0 });
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Changing a filter always starts again from the first page.
  function changeSearch(value: string) {
    setSearch(value);
    setPage(1);
  }
  function changeRole(value: string) {
    setRole(value);
    setPage(1);
  }

  useEffect(() => {
    let cancelled = false; // ignore responses from searches that were superseded
    const t = setTimeout(async () => {
      setIsLoading(true);
      setError("");
      try {
        const params: Record<string, string | number> = { page, limit: PAGE_SIZE };
        if (search.trim()) params.search = search.trim();
        if (role) params.role = role;
        const { data } = await api.get("/admin/users", { params });
        if (!cancelled) {
          setUsers(data.data.users);
          setPagination(data.data.pagination);
        }
      } catch (err) {
        if (!cancelled) setError(apiErrorMessage(err, "Could not load users."));
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [search, role, page]);

  async function setActive(userId: string, isActive: boolean) {
    setBusyId(userId);
    setError("");
    try {
      await api.patch(`/admin/users/${userId}/status`, { isActive });
      setUsers((prev) => prev.map((u) => (u.id === userId ? { ...u, isActive } : u)));
    } catch (err) {
      setError(apiErrorMessage(err, "Could not update user status."));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div>
      <h1 className="font-display text-2xl font-semibold text-ink">User Management</h1>
      <p className="mt-1 text-ink-soft">Search, review, and manage user and mentor accounts.</p>

      <div className="mt-6 grid max-w-xl grid-cols-1 gap-3 sm:grid-cols-[1fr_auto]">
        <Input aria-label="Search users" placeholder="Search by name or email…" value={search} onChange={(e) => changeSearch(e.target.value)} />
        <Select aria-label="Filter by role" value={role} onChange={(e) => changeRole(e.target.value)}>
          <option value="">All roles</option>
          <option value="USER">Learners</option>
          <option value="MENTOR">Mentors</option>
          <option value="ADMIN">Admins</option>
        </Select>
      </div>

      {error && <p role="alert" className="mt-4 rounded-lg bg-clay/10 px-4 py-3 text-sm text-clay">{error}</p>}

      <Card className="relative mt-6 overflow-x-auto">
        {isLoading ? (
          <InlineLoading label="Loading users" />
        ) : users.length === 0 ? (
          <p className="text-center text-ink-soft">No users match these filters.</p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-paper-line text-xs font-mono uppercase text-ink-soft">
                <th className="pb-3">Name</th>
                <th className="pb-3">Email</th>
                <th className="pb-3">Role</th>
                <th className="pb-3">Joined</th>
                <th className="pb-3">Status</th>
                <th className="pb-3"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => {
                const isSelf = u.id === me?.id;
                return (
                  <tr key={u.id} className="border-b border-paper-line/60">
                    <td className="py-3 font-medium text-ink">
                      {u.name} {isSelf && <span className="text-xs font-normal text-ink-soft">(you)</span>}
                    </td>
                    <td className="py-3 text-ink-soft">{u.email}</td>
                    <td className="py-3"><StampBadge tone="ink">{u.role}</StampBadge></td>
                    <td className="py-3 whitespace-nowrap text-ink-soft">{formatDateTime(u.createdAt)}</td>
                    <td className="py-3">
                      <StampBadge tone={u.isActive ? "workshop" : "clay"}>{u.isActive ? "Active" : "Disabled"}</StampBadge>
                    </td>
                    <td className="py-3 text-right">
                      {u.isActive ? (
                        isSelf ? (
                          <Button size="sm" variant="danger" disabled title="You cannot deactivate your own account">Deactivate</Button>
                        ) : (
                          <ConfirmButton
                            label="Deactivate"
                            confirmLabel="Yes, deactivate"
                            variant="danger"
                            isLoading={busyId === u.id}
                            onConfirm={() => setActive(u.id, false)}
                          />
                        )
                      ) : (
                        <Button size="sm" variant="outline" isLoading={busyId === u.id} onClick={() => setActive(u.id, true)}>Activate</Button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Card>

      <Pager page={pagination.page} totalPages={pagination.totalPages} total={pagination.total} noun="users" disabled={isLoading} onChange={setPage} />
    </div>
  );
}
