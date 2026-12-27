"use client";

import { useEffect } from "react";
import Button from "@/components/ui/Button";

export default function GlobalRouteError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="px-6 py-24 text-center">
      <h1 className="font-display text-2xl font-semibold text-ink">Something went wrong</h1>
      <p className="mx-auto mt-2 max-w-md text-ink-soft">An unexpected error occurred while showing this page. You can try again, or head back to the homepage.</p>
      <div className="mt-6 flex justify-center gap-3">
        <Button onClick={reset}>Try again</Button>
        {/* A full page load on purpose: it throws away whatever broken client state caused the error. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/" className="inline-flex items-center rounded-lg border border-paper-line px-4 py-2 text-sm font-medium text-ink hover:bg-paper-line/40">Go home</a>
      </div>
    </div>
  );
}
