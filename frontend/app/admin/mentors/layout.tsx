import type { Metadata } from "next";

export const metadata: Metadata = { title: "Mentor applications" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
