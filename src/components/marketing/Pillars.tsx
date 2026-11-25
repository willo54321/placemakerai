'use client'

import { useEffect, useRef, useState, type ComponentType } from 'react'
import { animate, motion, useMotionValue, useReducedMotion, type MotionValue } from 'framer-motion'
import { ArrowRight, Check } from 'lucide-react'
import Reveal from './Reveal'
import { FEATURES, type Feature } from './features'
import ThemesChartDemo from './demos/ThemesChartDemo'
import StakeholderMatrixDemo from './demos/StakeholderMatrixDemo'
import IssuesDashboardDemo from './demos/IssuesDashboardDemo'

/**
 * The three parts of the platform as one pinned story (desktop): the copy for
 * each part scrolls past on the left while a single product frame stays put on
 * the right, swapping to that part's demo and playing it the first time its
 * step reaches the middle of the screen. Phones get stacked rows instead, each
 * demo driven by its own scroll.
 */

const DEMO: Record<Feature['slug'], ComponentType<{ progress?: MotionValue<number> }>> = {
  consultation: ThemesChartDemo,
  stakeholders: StakeholderMatrixDemo,
  construction: IssuesDashboardDemo,
}

const DESKTOP = '(min-width: 960px)'

function useDesktop() {
  const [desktop, setDesktop] = useState(false)
  useEffect(() => {
    const mq = window.matchMedia(DESKTOP)
    const on = () => setDesktop(mq.matches)
    on()
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  return desktop
}

function StepCopy({ f }: { f: Feature }) {
  return (
    <>
      <p className="mkt-eyebrow mkt-eyebrow--plain" style={{ marginBottom: 14 }}>
        <f.icon size={18} strokeWidth={2} /> {f.name}
      </p>
      <h3 className="mkt-h3" style={{ fontSize: 'clamp(1.45rem, 2.4vw, 1.9rem)', lineHeight: 1.15 }}>
        {f.title} <span className="mkt-mute">{f.titleMute}</span>
      </h3>
      <ul style={{ listStyle: 'none', margin: '22px 0 0', padding: 0, display: 'grid', gap: 12 }}>
        {f.points.map(t => (
          <li key={t} style={{ display: 'flex', gap: 12, fontSize: '1rem', color: 'var(--ink)' }}>
            <span className="mkt-tick">
              <Check size={15} strokeWidth={3} />
            </span>
            {t}
          </li>
        ))}
      </ul>
      <a href={`/${f.slug}`} className="mkt-textlink" style={{ marginTop: 24 }}>
        {f.cta} <ArrowRight size={17} />
      </a>
    </>
  )
}

function Pinned() {
  const reduced = useReducedMotion() ?? false
  const [active, setActive] = useState(0)
  const steps = useRef<(HTMLDivElement | null)[]>([])
  const played = useRef<boolean[]>([])
  const p0 = useMotionValue(reduced ? 1 : 0)
  const p1 = useMotionValue(reduced ? 1 : 0)
  const p2 = useMotionValue(reduced ? 1 : 0)
  const progress = [p0, p1, p2]

  // The step crossing the middle of the viewport is the active one.
  useEffect(() => {
    const io = new IntersectionObserver(
      entries => {
        for (const e of entries) {
          if (e.isIntersecting) setActive(steps.current.indexOf(e.target as HTMLDivElement))
        }
      },
      { rootMargin: '-45% 0px -55% 0px' },
    )
    steps.current.forEach(s => s && io.observe(s))
    return () => io.disconnect()
  }, [])

  // Play each demo once, the first time its step becomes active.
  useEffect(() => {
    if (reduced || played.current[active]) return
    played.current[active] = true
    // Not stopped on cleanup: it should finish even if the reader scrolls on.
    animate(progress[active], 1, { duration: 1.6, ease: [0.19, 1, 0.22, 1], delay: 0.15 })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- motion values are stable
  }, [active, reduced])

  return (
    <div className="mkt-story">
      <div>
        {FEATURES.map((f, i) => (
          <div
            key={f.slug}
            id={f.slug}
            ref={el => {
              steps.current[i] = el
            }}
            className={`mkt-story__step ${i === active ? 'is-active' : ''}`}
          >
            <StepCopy f={f} />
          </div>
        ))}
      </div>
      <div className="mkt-story__stage">
        {FEATURES.map((f, i) => {
          const Demo = DEMO[f.slug]
          return (
            <motion.div
              key={f.slug}
              className="mkt-story__demo"
              initial={false}
              animate={i === active ? { opacity: 1, y: 0, scale: 1 } : { opacity: 0, y: i < active ? -16 : 16, scale: 0.985 }}
              transition={{ duration: reduced ? 0 : 0.5, ease: [0.19, 1, 0.22, 1] }}
              style={{ pointerEvents: i === active ? 'auto' : 'none' }}
              aria-hidden={i !== active}
            >
              <Demo progress={progress[i]} />
            </motion.div>
          )
        })}
      </div>
    </div>
  )
}

function Stacked() {
  return (
    <>
      {FEATURES.map((f, i) => {
        const Demo = DEMO[f.slug]
        return (
          <div key={f.slug} id={f.slug} style={{ marginTop: i === 0 ? 40 : 64 }}>
            <div className="mkt-feature">
              <Reveal>
                <StepCopy f={f} />
              </Reveal>
              <div className="mkt-feature__media">
                <Demo />
              </div>
            </div>
          </div>
        )
      })}
    </>
  )
}

export default function Pillars() {
  const desktop = useDesktop()
  return (
    <section id="platform" className="mkt-section">
      <div className="mkt-container">
        <Reveal>
          <p className="mkt-eyebrow">The platform</p>
          <h2 className="mkt-h2" style={{ maxWidth: 900 }}>
            Three parts of the job. <span className="mkt-mute">One platform.</span>
          </h2>
        </Reveal>
        {desktop ? <Pinned /> : <Stacked />}
      </div>
    </section>
  )
}
