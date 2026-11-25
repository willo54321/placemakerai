'use client'

import { useRef, type ReactNode } from 'react'
import { motion, useScroll, useTransform, useReducedMotion } from 'framer-motion'

/**
 * A browser-chrome frame whose contents are live, scroll-driven DOM (not a
 * screenshot). As the frame travels up through the viewport it rises, scales
 * and fades into place — the Stripe-style "moves on scroll" reveal — while its
 * children (pins, bars, rows…) assemble off the same scroll via their own
 * progress. Reduced-motion shows the finished frame, still.
 */
export default function DemoFrame({
  url,
  children,
  aspect = '16 / 10',
  progressRef,
  still = false,
}: {
  url?: string
  children: ReactNode
  aspect?: string
  /** Pass a ref here; children call their own useScroll on it for 0→1 progress. */
  progressRef?: React.RefObject<HTMLDivElement | null>
  /** No scroll-driven rise — for frames pinned in place by their parent. */
  still?: boolean
}) {
  const localRef = useRef<HTMLDivElement>(null)
  const ref = progressRef ?? localRef
  const reduced = useReducedMotion()

  const { scrollYProgress } = useScroll({ target: ref, offset: ['start end', 'end start'] })
  // Rise + parallax + settle as it passes through the viewport.
  const y = useTransform(scrollYProgress, [0, 0.42, 1], [68, 0, -52])
  const scale = useTransform(scrollYProgress, [0, 0.42], [0.92, 1])
  const opacity = useTransform(scrollYProgress, [0, 0.16], [0, 1])

  return (
    <motion.div
      ref={ref}
      className="mkt-frame mkt-frame--browser"
      style={reduced || still ? undefined : { y, scale, opacity, transformOrigin: 'center 35%', willChange: 'transform' }}
    >
      {url && (
        <div className="mkt-frame__bar">
          <span className="mkt-frame__dot" />
          <span className="mkt-frame__dot" />
          <span className="mkt-frame__dot" />
          <span className="mkt-frame__url">{url}</span>
        </div>
      )}
      <div style={{ position: 'relative', aspectRatio: aspect, overflow: 'hidden', background: '#eef1ef' }}>
        {children}
      </div>
    </motion.div>
  )
}
