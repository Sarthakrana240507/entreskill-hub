import Link from "next/link";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <div className="px-6 py-24 text-center">
      <p className="font-mono text-sm text-marigold">404</p>
      <h1 className="mt-2 font-display text-3xl font-semibold text-ink">We couldn&apos;t find that page</h1>
      <p className="mx-auto mt-2 max-w-md text-ink-soft">The link may be broken or the page may have moved.</p>
      <div className="mt-6 flex justify-center gap-4 text-sm font-medium">
        <Link href="/" className="text-marigold hover:underline">Home</Link>
        <Link href="/ideas" className="text-marigold hover:underline">Browse business ideas</Link>
      </div>
    </div>
  );
}
