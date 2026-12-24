"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useRequireAuth } from "@/lib/useRequireAuth";
import { LayoutDashboard, Users, Award, FileCheck, Flag, Lightbulb, ScrollText, MessageSquare } from "lucide-react";
import clsx from "clsx";
import { PageLoading } from "@/components/ui/Loading";

const navItems = [
  { href: "/admin", label: "Overview", icon: LayoutDashboard },
  { href: "/admin/users", label: "Users", icon: Users },
  { href: "/admin/mentors", label: "Mentors", icon: Award },
  { href: "/admin/resources", label: "Content", icon: FileCheck },
  { href: "/admin/ideas", label: "Business Ideas", icon: Lightbulb },
  { href: "/admin/reports", label: "Reports", icon: Flag },
  { href: "/admin/feedback", label: "Feedback", icon: MessageSquare },
  { href: "/admin/audit", label: "Audit Log", icon: ScrollText },
];

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const { user, isLoading } = useRequireAuth(["ADMIN"]);
  const pathname = usePathname();

  if (isLoading || !user) return <PageLoading />;

  return (
    <div className="min-h-[calc(100vh-180px)] bg-paper">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-6 sm:px-6 md:flex-row md:gap-8 md:py-10">
        <aside className="shrink-0 md:w-56">
          <nav aria-label="Admin sections" className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1 md:mx-0 md:block md:space-y-1 md:overflow-visible md:px-0 md:pb-0">
            {navItems.map((item) => {
              const isActive = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={isActive ? "page" : undefined}
                  className={clsx(
                    "flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg px-3 py-2.5 text-sm font-medium transition-colors md:gap-3",
                    isActive ? "bg-ink text-paper" : "text-ink-soft hover:bg-paper-line/60"
                  )}
                >
                  <item.icon size={16} />
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </aside>
        <div className="min-w-0 flex-1">{children}</div>
      </div>
    </div>
  );
}
