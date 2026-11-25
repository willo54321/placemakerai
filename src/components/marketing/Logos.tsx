const CLIENTS = [
  { name: 'Vistry Homes', logo: '/logos/vistry-logo-dark.svg' },
  { name: 'GLP', logo: '/logos/glp-logo-green.svg' },
  { name: 'Brockwell Energy', logo: '/logos/brockwell-energy-logo.svg' },
  { name: 'Church of England', logo: '/logos/church-of-england-logo.svg' },
  { name: 'Royal Mail', logo: '/logos/royal-mail.png' },
]

export default function Logos() {
  return (
    <section aria-label="Used by" style={{ paddingBlock: 'clamp(44px, 6vw, 64px) 8px' }}>
      <div className="mkt-container">
        <p style={{ fontSize: '0.8rem', fontWeight: 700, letterSpacing: '0.1em', textTransform: 'uppercase', color: 'var(--ink-soft)' }}>
          Used by teams at
        </p>
        <div
          style={{
            marginTop: 22,
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 'clamp(24px, 5vw, 56px)',
          }}
        >
          {CLIENTS.map(c => (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={c.name}
              src={c.logo}
              alt={c.name}
              height={34}
              style={{ height: 34, width: 'auto', opacity: 0.72, filter: 'grayscale(1)' }}
              loading="lazy"
            />
          ))}
        </div>
      </div>
    </section>
  )
}
