import './marketing.css'
import Nav from '@/components/marketing/Nav'
import Demo from '@/components/marketing/Demo'
import Footer from '@/components/marketing/Footer'

// Marketing site: the homepage (served at / on placemakerai.io via a middleware
// rewrite to /testpage) and one page per part of the platform. Light editorial
// SEC Newgate house style, from the 2026 PlaceMaker AI product brochure.
export default function MarketingLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="mkt">
      <div className="mkt-guides" aria-hidden>
        <div />
      </div>
      <Nav />
      {children}
      <Demo />
      <Footer />
    </main>
  )
}
