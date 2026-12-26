import Link from 'next/link'

/** Stable entry point. Navigation never polls the legacy WIS endpoint. */
export default function USAlertsLink() {
  return (
    <Link href="/warnings#us-activity" prefetch={false}
      className="inline-flex min-h-11 items-center whitespace-nowrap text-sm font-semibold underline-offset-4 hover:underline">
      US alerts
    </Link>
  )
}
