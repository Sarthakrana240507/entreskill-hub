import type { Metadata } from "next";

export const metadata: Metadata = { title: "Your skills & interests" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
