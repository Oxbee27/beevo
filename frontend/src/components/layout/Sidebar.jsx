import { useState } from 'react'
import { NavLink, useLocation } from 'react-router-dom'

const items = [
  { label: 'Dashboard', path: '/app', icon: '⌂', end: true },
  { label: 'Customers', path: '/app/customers', icon: '♙' },
  { label: 'Enquiries', path: '/app/enquiries', icon: '▤' },
  { label: 'Follow-ups', path: '/app/follow-ups', icon: '◷' },
  { label: 'Communication', path: '/app/communication', icon: '✉' },
  { label: 'Products', path: '/app/products', icon: '▧' },
  { label: 'Wallet', path: '/app/wallet', icon: '◈' },
  { label: 'Team & roles', path: '/app/team', icon: '♧' },
  { label: 'Communication settings', path: '/app/communication/settings', icon: '⚙' },
]

function NavigationLink({ item, mobile = false, onClick }) {
  return (
    <NavLink
      to={item.path}
      end={item.end}
      onClick={onClick}
      className={({ isActive }) =>
        `flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium transition-colors ${
          isActive
            ? 'bg-peach-sand text-inkberry'
            : mobile
              ? 'text-inkberry/65 hover:bg-warm-ivory'
              : 'text-white/65 hover:bg-white/10 hover:text-white'
        }`
      }
    >
      <span className="flex h-6 w-6 items-center justify-center text-xl" aria-hidden="true">
        {item.icon}
      </span>
      {item.label}
    </NavLink>
  )
}

export default function BottomNavigation() {
  const [moreOpen, setMoreOpen] = useState(false)
  const location = useLocation()
  const primaryItems = items.slice(0, 4)
  const moreItems = items.slice(4)
  const moreIsActive = moreItems.some((item) => location.pathname === item.path)

  return (
    <>
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 flex-col bg-inkberry px-5 py-7 md:flex">
        <NavLink to="/app" className="mb-10 px-3 text-3xl font-extrabold tracking-tight text-white">
          beevo<span className="text-[#E9BFA5]">.</span>
        </NavLink>

        <p className="mb-3 px-3 text-[10px] font-bold uppercase tracking-[0.18em] text-white/40">
          Workspace
        </p>
        <nav aria-label="Main navigation" className="flex flex-col gap-1">
          {items.slice(0, 4).map((item) => (
            <NavigationLink key={item.path} item={item} />
          ))}
        </nav>

        <p className="mb-3 mt-9 px-3 text-[10px] font-bold uppercase tracking-[0.18em] text-white/40">
          Manage
        </p>
        <nav aria-label="Management navigation" className="flex flex-col gap-1">
          {moreItems.map((item) => (
            <NavigationLink key={item.path} item={item} />
          ))}
        </nav>

        <div className="mt-auto rounded-2xl border border-white/10 bg-white/5 p-4">
          <p className="text-sm font-semibold text-white">Every enquiry matters.</p>
          <p className="mt-2 text-xs leading-5 text-white/55">
            Keep customer relationships moving with Beevo.
          </p>
        </div>
      </aside>

      {moreOpen && (
        <>
          <button
            type="button"
            aria-label="Close more navigation"
            onClick={() => setMoreOpen(false)}
            className="fixed inset-0 z-40 bg-inkberry/30 md:hidden"
          />
          <section
            id="bottom-more-navigation"
            aria-label="More navigation"
            className="fixed inset-x-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-50 mx-auto max-w-md rounded-2xl border border-inkberry/10 bg-white p-4 shadow-xl md:hidden"
          >
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-inkberry">More</h2>
              <button type="button" onClick={() => setMoreOpen(false)} className="px-3 py-1 text-xl text-inkberry/60" aria-label="Close more navigation">×</button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {moreItems.map((item) => (
                <NavigationLink key={item.path} item={item} mobile onClick={() => setMoreOpen(false)} />
              ))}
            </div>
          </section>
        </>
      )}

      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-50 border-t border-inkberry/10 bg-white/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_18px_rgba(48,38,61,0.07)] backdrop-blur md:hidden"
      >
        <div className="mx-auto grid max-w-3xl grid-cols-5">
          {primaryItems.map((item) => (
            <NavLink
              key={item.path}
              to={item.path}
              end={item.end}
              onClick={() => setMoreOpen(false)}
              className={({ isActive }) =>
                `flex min-h-[66px] flex-col items-center justify-center gap-1 px-1 py-2 text-center text-[10px] font-medium ${
                  isActive ? 'text-inkberry' : 'text-inkberry/55'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <span className={`flex h-8 w-10 items-center justify-center rounded-xl text-xl ${isActive ? 'bg-peach-sand' : ''}`}>
                    {item.icon}
                  </span>
                  <span>{item.label}</span>
                </>
              )}
            </NavLink>
          ))}
          <button
            type="button"
            aria-expanded={moreOpen}
            aria-controls="bottom-more-navigation"
            onClick={() => setMoreOpen((open) => !open)}
            className={`flex min-h-[66px] flex-col items-center justify-center gap-1 px-1 py-2 text-[10px] font-medium ${moreOpen || moreIsActive ? 'text-inkberry' : 'text-inkberry/55'}`}
          >
            <span className={`flex h-8 w-10 items-center justify-center rounded-xl text-xl ${moreOpen || moreIsActive ? 'bg-peach-sand' : ''}`}>⋯</span>
            <span>More</span>
          </button>
        </div>
      </nav>
    </>
  )
}
