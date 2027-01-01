import { cn } from '@/lib/utils'
import type { ReactNode } from 'react'

export function LandingEyebrow({
  children,
  className,
  dots = 'start',
}: {
  children: ReactNode
  className?: string
  dots?: 'start' | 'both'
}) {
  return (
    <p
      className={cn(
        'inline-flex items-center gap-[0.65rem] text-[0.72rem] font-semibold tracking-[0.18em] text-muted-foreground uppercase',
        className,
      )}
    >
      <span className="size-[0.4rem] rounded-full bg-primary" />
      {children}
      {dots === 'both' && <span className="size-[0.4rem] rounded-full bg-primary" />}
    </p>
  )
}
