import type { Metadata } from "next";

export const metadata: Metadata = { title: "User feedback" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
