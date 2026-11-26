'use client'

import { GoogleMap, useJsApiLoader } from '@react-google-maps/api'

/**
 * A real satellite map base — the same Google Maps the product's embed uses, so
 * the demo sits on the genuine article. One shared loader config (matching the
 * product) means several map demos on the page never conflict. Where no key is
 * available (e.g. local dev) it falls back to a schematic site base so the
 * overlaid UI still reads.
 */

const KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || ''
const LIBRARIES: ('drawing' | 'geometry' | 'visualization')[] = ['drawing', 'geometry', 'visualization']

// A new housing development on the edge of open countryside — the built estate
// fills the frame so feedback pins sit on real streets and homes. Deliberately
// unconnected to any real scheme.
const DEFAULT_CENTER = { lat: 51.8416, lng: -0.8506 }

export default function MapBase({ zoom = 16, center = DEFAULT_CENTER }: { zoom?: number; center?: { lat: number; lng: number } }) {
  const { isLoaded } = useJsApiLoader({
    id: 'google-map-script-embed',
    googleMapsApiKey: KEY,
    version: '3.64',
    libraries: LIBRARIES,
  })

  if (isLoaded && KEY) {
    // Decorative: no pointer events, so the Google logo and Terms / report
    // links (which must stay visible) can't take visitors off the site.
    return (
      <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
        <GoogleMap
          mapContainerStyle={{ width: '100%', height: '100%' }}
          center={center}
          zoom={zoom}
          options={{
            disableDefaultUI: true,
            gestureHandling: 'none',
            clickableIcons: false,
            keyboardShortcuts: false,
            mapTypeId: 'satellite',
            tilt: 0,
          }}
        />
      </div>
    )
  }

  // Schematic fallback (no key): a muted site base so the green UI reads.
  return (
    <svg viewBox="0 0 160 100" preserveAspectRatio="xMidYMid slice" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }} aria-hidden>
      <rect width="160" height="100" fill="#e7ede4" />
      <path d="M0 0 H95 L108 34 L92 62 L30 70 L0 58 Z" fill="#d6e4cc" />
      <path d="M95 0 H160 V40 L120 44 L108 34 Z" fill="#e3e8d6" />
      <path d="M30 70 L92 62 L108 78 L96 100 H20 Z" fill="#dde6cf" />
      <path d="M108 34 L160 40 V100 H96 L108 78 Z" fill="#e7ebdc" />
      <path d="M0 58 Q70 50 160 70 L160 78 Q70 58 0 66 Z" fill="#b9d6ef" opacity="0.8" />
      <g stroke="#ffffff" strokeWidth="3.2" fill="none" strokeLinecap="round">
        <path d="M-4 50 L60 46 L112 60 L164 54" />
        <path d="M70 -4 L78 48 L72 104" />
      </g>
      <g fill="#cbd5c0">
        <rect x="44" y="30" width="9" height="6" rx="1" transform="rotate(-6 48 33)" />
        <rect x="56" y="26" width="7" height="6" rx="1" transform="rotate(-6 59 29)" />
        <rect x="40" y="58" width="8" height="6" rx="1" />
        <rect x="63" y="60" width="9" height="6" rx="1" transform="rotate(4 67 63)" />
      </g>
    </svg>
  )
}
