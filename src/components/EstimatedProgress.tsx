'use client'

import { useEffect, useState } from 'react'

/**
 * A progress bar for one long AI call that reports no real progress. It moves
 * quickly at first and slows as it nears the end, paced by the expected
 * duration, and never reaches 100% by itself: the caller removes it when the
 * work actually finishes.
 */
export function EstimatedProgress({ label, expectedSeconds }: { label: string; expectedSeconds: number }) {
  const [elapsed, setElapsed] = useState(0)
  useEffect(() => {
    const start = performance.now()
    const id = window.setInterval(() => setElapsed((performance.now() - start) / 1000), 100)
    return () => window.clearInterval(id)
  }, [])
  const share = 0.94 * (1 - Math.exp((-2.2 * elapsed) / expectedSeconds))
  const percent = Math.round(share * 100)
  return (
    <div>
      <div className="flex items-center justify-between gap-3 text-sm text-slate-600">
        <span>{label}</span>
        <span className="tabular-nums text-xs text-slate-400">{percent}%</span>
      </div>
      <div
        className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-slate-100"
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
      >
        <div className="h-full rounded-full bg-green-600 transition-[width] duration-100 ease-linear" style={{ width: `${share * 100}%` }} />
      </div>
    </div>
  )
}
