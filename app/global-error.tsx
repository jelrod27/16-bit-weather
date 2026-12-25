'use client'

import { useEffect } from "react";
import Link from "next/link";

export const runtime = 'nodejs';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    // An unavailable reporting chunk must not break the recovery screen.
    void import("@sentry/nextjs")
      .then(({ captureException }) => captureException(error))
      .catch((reportingError: unknown) => {
        console.warn("Unable to report the application error.", { error, reportingError });
      });
  }, [error]);

  return (
    <html lang="en">
      <body style={{ margin: 0, background: "#0c1f3e", color: "white", fontFamily: "system-ui, sans-serif" }}>
        <div style={{ display: "grid", placeItems: "center", minHeight: "100svh", paddingInline: 16, textAlign: "center" }}>
          <div className="text-center">
            <h2 className="text-2xl font-bold text-white mb-4">Something went wrong!</h2>
            <p className="text-gray-300 mb-6">An unexpected error occurred</p>
            <button
              onClick={() => reset()}
              style={{ background: "#b3e6ff", color: "#0c1f3e", font: "inherit", borderRadius: 6, border: 0, padding: "12px 16px", marginRight: 16 }}
            >
              Try again
            </button>
            <Link href="/" style={{ color: "white" }}>
              Go home
            </Link>
          </div>
        </div>
      </body>
    </html>
  )
}
