import type { Metadata } from "next";

export const metadata: Metadata = { title: "My mentorship" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
