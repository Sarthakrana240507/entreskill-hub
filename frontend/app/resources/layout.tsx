import type { Metadata } from "next";

export const metadata: Metadata = { title: "Learning resources" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
