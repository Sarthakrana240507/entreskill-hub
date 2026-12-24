"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import Button from "@/components/ui/Button";
import ButtonLink from "@/components/ui/ButtonLink";
import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { NOTIFICATIONS_CHANGED } from "@/lib/events";
import { Menu, X, BookOpen, Bell } from "lucide-react";

const navLinks = [
  { href: "/ideas", label: "Business Ideas" },
  { href: "/mentors", label: "Mentors" },
  { href: "/resources", label: "Resources" },
];

export default function Header() {
  const { user, logout, isLoading } = useAuth();
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [unread, setUnread] = useState(0);

  // Unread badge: refresh on navigation, when notifications change elsewhere, and every few minutes
  // while the tab is visible (the API rate limit is per IP, so background polling is kept light).
  const userId = user?.id;
  const refreshUnread = useCallback(async () => {
    try {
      const { data } = await api.get("/notifications/mine");
      setUnread(data.data.unreadCount);
    } catch {
      // The badge is a convenience; a failed refresh must never disturb the page.
    }
  }, []);

  useEffect(() => {
    if (!userId) {
      setUnread(0);
      return;
    }
    refreshUnread();
    const timer = setInterval(() => {
      if (!document.hidden) refreshUnread();
    }, 5 * 60_000);
    window.addEventListener(NOTIFICATIONS_CHANGED, refreshUnread);
    return () => {
      clearInterval(timer);
      window.removeEventListener(NOTIFICATIONS_CHANGED, refreshUnread);
    };
  }, [userId, pathname, refreshUnread]);

  const mentorshipLink = user && user.role !== "ADMIN";
  const unreadLabel = unread > 0 ? `Notifications, ${unread} unread` : "Notifications";

  const dashboardHref = user?.role === "ADMIN" ? "/admin" : user?.role === "MENTOR" ? "/mentors/dashboard" : "/dashboard";

  return (
    <header className="sticky top-0 z-50 border-b border-paper-line bg-paper/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
        <Link href="/" className="flex items-center gap-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-full border-2 border-ink text-ink rotate-[-3deg]">
            <BookOpen size={18} strokeWidth={2.2} />
          </span>
          <span className="font-display text-xl font-semibold text-ink">
            EntreSkill <span className="text-marigold">Hub</span>
          </span>
        </Link>

        <nav className="hidden items-center gap-8 md:flex">
          {navLinks.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className={`text-sm font-medium transition-colors hover:text-marigold ${
                pathname?.startsWith(link.href) ? "text-marigold" : "text-ink-soft"
              }`}
            >
              {link.label}
            </Link>
          ))}
        </nav>

        <div className="hidden items-center gap-3 md:flex">
          {!isLoading && !user && (
            <>
              <Link href="/login" className="text-sm font-medium text-ink-soft hover:text-ink">
                Log in
              </Link>
              <ButtonLink href="/register" size="sm">Get Started</ButtonLink>
            </>
          )}
          {!isLoading && user && (
            <>
              <Link href={dashboardHref} className="text-sm font-medium text-ink-soft hover:text-ink">
                Dashboard
              </Link>
              {user.role === "MENTOR" && (
                <Link href="/dashboard" className="text-sm font-medium text-ink-soft hover:text-ink">
                  My learning
                </Link>
              )}
              {mentorshipLink && (
                <Link href="/mentorship" className="text-sm font-medium text-ink-soft hover:text-ink">
                  My mentorship
                </Link>
              )}
              <Link href="/notifications" aria-label={unreadLabel} className="relative text-ink-soft hover:text-ink">
                <Bell size={18} aria-hidden />
                {unread > 0 && (
                  <span className="absolute -right-2 -top-2 flex h-4 min-w-4 items-center justify-center rounded-full bg-clay px-1 text-[10px] font-semibold leading-none text-white">
                    {unread > 99 ? "99+" : unread}
                  </span>
                )}
              </Link>
              <Link href="/account" className="text-sm font-medium text-ink-soft hover:text-ink">
                Account
              </Link>
              <Button size="sm" variant="outline" onClick={() => logout()}>
                Log out
              </Button>
            </>
          )}
        </div>

        <button className="md:hidden" onClick={() => setMobileOpen((o) => !o)} aria-label="Toggle menu" aria-expanded={mobileOpen}>
          {mobileOpen ? <X size={24} /> : <Menu size={24} />}
        </button>
      </div>

      {mobileOpen && (
        <div className="border-t border-paper-line bg-paper px-6 py-4 md:hidden">
          <nav className="flex flex-col gap-4">
            {navLinks.map((link) => (
              <Link key={link.href} href={link.href} className="text-sm font-medium text-ink-soft" onClick={() => setMobileOpen(false)}>
                {link.label}
              </Link>
            ))}
            <hr className="border-paper-line" />
            {!user ? (
              <>
                <Link href="/login" className="text-sm font-medium text-ink-soft" onClick={() => setMobileOpen(false)}>
                  Log in
                </Link>
                <ButtonLink href="/register" size="sm" className="w-full" onClick={() => setMobileOpen(false)}>Get Started</ButtonLink>
              </>
            ) : (
              <>
                <Link href={dashboardHref} className="text-sm font-medium text-ink-soft" onClick={() => setMobileOpen(false)}>
                  Dashboard
                </Link>
                {user.role === "MENTOR" && (
                  <Link href="/dashboard" className="text-sm font-medium text-ink-soft" onClick={() => setMobileOpen(false)}>
                    My learning
                  </Link>
                )}
                {mentorshipLink && (
                  <Link href="/mentorship" className="text-sm font-medium text-ink-soft" onClick={() => setMobileOpen(false)}>
                    My mentorship
                  </Link>
                )}
                <Link href="/notifications" className="text-sm font-medium text-ink-soft" onClick={() => setMobileOpen(false)}>
                  {unread > 0 ? `Notifications (${unread})` : "Notifications"}
                </Link>
                <Link href="/account" className="text-sm font-medium text-ink-soft" onClick={() => setMobileOpen(false)}>
                  Account
                </Link>
                <Button size="sm" variant="outline" onClick={() => logout()}>
                  Log out
                </Button>
              </>
            )}
          </nav>
        </div>
      )}
    </header>
  );
}
