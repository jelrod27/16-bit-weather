import type { ReactElement, ReactNode } from 'react'

export default function SupportLink({ children }: { children: ReactNode }): ReactElement {
  return (
    <a
      href="https://buy.stripe.com/14A3cv3HOaZth0g1AC9fW00"
      rel="nofollow"
      className="inline-block rounded-sm py-1 font-mono text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2"
    >
      {children}
    </a>
  )
}
