"use client";

import { useState } from "react";
import { useRequireAuth } from "@/lib/useRequireAuth";
import { useAuth } from "@/context/AuthContext";
import { api, apiErrorMessage } from "@/lib/api";
import { Card, Pill } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import Button from "@/components/ui/Button";
import { PageLoading } from "@/components/ui/Loading";

export default function AccountPage() {
  const { user, isLoading: authLoading } = useRequireAuth();
  const { refreshUser, logout } = useAuth();

  const [name, setName] = useState<string | null>(null);
  const [nameMsg, setNameMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [savingName, setSavingName] = useState(false);

  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [pwMsg, setPwMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [savingPw, setSavingPw] = useState(false);

  if (authLoading || !user) return <PageLoading />;

  const nameValue = name ?? user.name;

  async function saveName(e: React.FormEvent) {
    e.preventDefault();
    setNameMsg(null);
    setSavingName(true);
    try {
      await api.patch("/auth/me", { name: nameValue });
      await refreshUser();
      setName(null);
      setNameMsg({ ok: true, text: "Your name has been updated." });
    } catch (err) {
      setNameMsg({ ok: false, text: apiErrorMessage(err, "Could not update your name.") });
    } finally {
      setSavingName(false);
    }
  }

  async function changePassword(e: React.FormEvent) {
    e.preventDefault();
    setPwMsg(null);
    if (next !== confirm) {
      setPwMsg({ ok: false, text: "The new password and its confirmation do not match." });
      return;
    }
    setSavingPw(true);
    try {
      await api.patch("/auth/change-password", { currentPassword: current, newPassword: next });
      setPwMsg({ ok: true, text: "Password changed. For your security you are being signed out — please log in again." });
      setTimeout(() => logout(), 2000);
    } catch (err) {
      setPwMsg({ ok: false, text: apiErrorMessage(err, "Could not change your password.") });
      setSavingPw(false);
    }
  }

  const message = (m: { ok: boolean; text: string } | null) =>
    m && (
      <p role={m.ok ? "status" : "alert"} className={`rounded-lg px-3 py-2 text-sm ${m.ok ? "bg-workshop/10 text-workshop-dark" : "bg-clay/10 text-clay"}`}>
        {m.text}
      </p>
    );

  return (
    <div className="ledger-bg min-h-[calc(100vh-180px)] px-6 py-12">
      <div className="mx-auto max-w-xl space-y-6">
        <div>
          <h1 className="font-display text-3xl font-semibold text-ink">Your account</h1>
          <p className="mt-1 text-ink-soft">Manage your name and password.</p>
        </div>

        <Card>
          <h2 className="font-display text-lg font-semibold text-ink">Details</h2>
          <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 text-sm">
            <dt className="text-ink-soft">Email</dt>
            <dd className="text-ink">{user.email}</dd>
            <dt className="text-ink-soft">Role</dt>
            <dd><Pill>{user.role.charAt(0) + user.role.slice(1).toLowerCase()}</Pill></dd>
          </dl>
          <form onSubmit={saveName} className="mt-5 space-y-3">
            <Input label="Name" required minLength={2} maxLength={100} value={nameValue} onChange={(e) => setName(e.target.value)} />
            {message(nameMsg)}
            <Button type="submit" size="sm" isLoading={savingName} disabled={nameValue.trim() === user.name}>Save name</Button>
          </form>
        </Card>

        <Card>
          <h2 className="font-display text-lg font-semibold text-ink">Change password</h2>
          <form onSubmit={changePassword} className="mt-4 space-y-3">
            <Input label="Current password" type="password" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} />
            <Input label="New password" type="password" autoComplete="new-password" required minLength={8} maxLength={72} value={next} onChange={(e) => setNext(e.target.value)} />
            <p className="-mt-1 text-xs text-ink-soft">At least 8 characters, with one uppercase letter and one number.</p>
            <Input label="Confirm new password" type="password" autoComplete="new-password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} />
            {message(pwMsg)}
            <Button type="submit" size="sm" isLoading={savingPw}>Change password</Button>
          </form>
        </Card>
      </div>
    </div>
  );
}
