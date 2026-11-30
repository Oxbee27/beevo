import { Link, Navigate } from 'react-router-dom'
import { useAuth } from '../../../context/AuthContext.jsx'

const features = [
  {
    number: '01',
    title: 'Keep every customer in reach',
    description: 'Store customer details, revisit profiles and keep important business relationships organised in one place.',
  },
  {
    number: '02',
    title: 'Turn enquiries into sales',
    description: 'Track incoming enquiries, see where each conversation stands and make sure promising leads do not get lost.',
  },
  {
    number: '03',
    title: 'Follow up with confidence',
    description: 'Organise follow-up activities and stay on top of the next step for every customer.',
  },
  {
    number: '04',
    title: 'Communicate on your terms',
    description: 'Connect your business communication channels and manage customer conversations from your workspace.',
  },
]

function ProductPreview() {
  return (
    <div className="relative mx-auto w-full max-w-[570px]">
      <div className="absolute -inset-5 rounded-[2.5rem] bg-[#F1DCCB]/50 blur-2xl" />
      <div className="relative overflow-hidden rounded-2xl border border-[#30263D]/10 bg-white shadow-[0_28px_80px_rgba(48,38,61,0.14)]">
        <div className="flex items-center justify-between border-b border-[#30263D]/10 px-5 py-4">
          <span className="text-xl font-extrabold tracking-tight text-[#30263D]">beevo.</span>
          <span className="rounded-full bg-[#F7F3EE] px-3 py-1 text-xs font-medium text-[#665B6D]">Business workspace</span>
        </div>
        <div className="grid grid-cols-[112px_1fr] sm:grid-cols-[142px_1fr]">
          <aside className="space-y-2 border-r border-[#30263D]/10 bg-[#FCFAF7] p-3 sm:p-4">
            {['Overview', 'Customers', 'Enquiries', 'Follow-ups', 'Products'].map((item, index) => (
              <div key={item} className={`rounded-lg px-2 py-2 text-[10px] font-medium sm:px-3 sm:text-xs ${index === 0 ? 'bg-[#F1DCCB] text-[#30263D]' : 'text-[#817787]'}`}>
                {item}
              </div>
            ))}
          </aside>
          <div className="min-w-0 p-4 sm:p-6">
            <p className="text-xs text-[#817787]">Your business at a glance</p>
            <h3 className="mt-1 text-lg font-bold text-[#30263D] sm:text-2xl">Welcome back</h3>
            <div className="mt-5 grid grid-cols-2 gap-2 sm:gap-3">
              {[
                ['Customers', '128'],
                ['Open enquiries', '24'],
                ['Follow-ups due', '08'],
                ['Products', '36'],
              ].map(([label, value]) => (
                <div key={label} className="rounded-xl border border-[#30263D]/10 p-3 sm:p-4">
                  <p className="text-[10px] text-[#817787] sm:text-xs">{label}</p>
                  <p className="mt-1 text-xl font-bold text-[#30263D] sm:text-2xl">{value}</p>
                </div>
              ))}
            </div>
            <div className="mt-4 rounded-xl border border-[#30263D]/10 p-3 sm:p-4">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-[#30263D] sm:text-sm">Recent activity</p>
                <span className="text-[10px] text-[#817787]">Illustrative preview</span>
              </div>
              {['New customer enquiry received', 'Follow-up scheduled', 'Customer profile updated'].map((item, index) => (
                <div key={item} className="flex items-center gap-3 border-t border-[#30263D]/[0.07] py-3 first:mt-3">
                  <span className="h-2 w-2 shrink-0 rounded-full bg-[#D6A98D]" />
                  <span className="truncate text-[10px] text-[#665B6D] sm:text-xs">{item}</span>
                  <span className="ml-auto text-[9px] text-[#A197A5]">Recent</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
      <div className="absolute -bottom-5 -left-3 rounded-xl border border-[#30263D]/10 bg-white px-4 py-3 shadow-lg sm:-left-7">
        <p className="text-[10px] text-[#817787]">Everything in one place</p>
        <p className="mt-1 text-sm font-semibold text-[#30263D]">Your business, organised.</p>
      </div>
    </div>
  )
}

export default function LandingPage() {
  const { isAuthenticated, isLoading } = useAuth()

  if (isLoading) {
    return <main className="grid min-h-screen place-items-center bg-[#F7F3EE] text-sm text-[#665B6D]">Loading Beevo...</main>
  }

  if (isAuthenticated) return <Navigate to="/app" replace />

  return (
    <main className="min-h-screen overflow-hidden bg-[#F7F3EE] text-[#30263D]">
      <header className="relative z-10 mx-auto flex max-w-7xl items-center justify-between px-5 py-5 sm:px-8 lg:px-12">
        <Link to="/" className="text-2xl font-extrabold tracking-tight">beevo.</Link>
        <nav className="hidden items-center gap-8 text-sm font-medium text-[#665B6D] md:flex">
          <a href="#features" className="transition hover:text-[#30263D]">Features</a>
          <a href="#how-it-works" className="transition hover:text-[#30263D]">How it works</a>
        </nav>
        <div className="flex items-center gap-2 sm:gap-3">
          <Link to="/login" className="rounded-xl px-3 py-2.5 text-sm font-semibold transition hover:bg-white sm:px-4">Log in</Link>
          <Link to="/register" className="rounded-xl bg-[#30263D] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#493B57] sm:px-5">Get started</Link>
        </div>
      </header>

      <section className="mx-auto grid max-w-7xl items-center gap-14 px-5 pb-24 pt-12 sm:px-8 sm:pt-20 lg:grid-cols-[0.9fr_1.1fr] lg:gap-10 lg:px-12 lg:pb-32">
        <div className="max-w-xl">
          <span className="inline-flex items-center gap-2 rounded-full border border-[#D6A98D]/50 bg-white/70 px-3 py-1.5 text-xs font-semibold text-[#765642]">
            <span className="h-2 w-2 rounded-full bg-[#C58E6F]" />
            A clearer way to manage your business
          </span>
          <h1 className="mt-7 text-[2.8rem] font-bold leading-[1.08] tracking-[-0.055em] sm:text-6xl lg:text-[4.25rem]">
            Good customer relationships start with <span className="text-[#B77F62]">good organisation.</span>
          </h1>
          <p className="mt-6 max-w-lg text-base leading-7 text-[#6D6273] sm:text-lg sm:leading-8">
            Beevo helps you manage customers, track enquiries and stay on top of follow-ups — so fewer opportunities slip through the cracks.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link to="/register" className="rounded-xl bg-[#30263D] px-6 py-3.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#493B57]">Create your free account</Link>
            <Link to="/login" className="rounded-xl border border-[#30263D]/15 bg-white/70 px-6 py-3.5 text-sm font-semibold transition hover:bg-white">Sign in</Link>
          </div>
          <p className="mt-4 text-xs text-[#8B8190]">A practical workspace for growing businesses.</p>
        </div>
        <div className="px-2 py-5 sm:px-6 lg:px-0">
          <ProductPreview />
        </div>
      </section>

      <section id="features" className="border-y border-[#30263D]/[0.07] bg-white py-20 sm:py-24">
        <div className="mx-auto max-w-7xl px-5 sm:px-8 lg:px-12">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#B77F62]">One connected workspace</p>
            <h2 className="mt-4 text-3xl font-bold tracking-tight sm:text-4xl">The important parts of customer management, together.</h2>
            <p className="mt-4 leading-7 text-[#6D6273]">Spend less time keeping track of scattered information and more time building customer relationships.</p>
          </div>
          <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {features.map((feature) => (
              <article key={feature.number} className="rounded-2xl border border-[#30263D]/10 bg-[#FCFAF7] p-6">
                <span className="text-xs font-semibold text-[#B77F62]">{feature.number}</span>
                <h3 className="mt-8 text-lg font-bold">{feature.title}</h3>
                <p className="mt-3 text-sm leading-6 text-[#756A7B]">{feature.description}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section id="how-it-works" className="mx-auto grid max-w-7xl gap-12 px-5 py-20 sm:px-8 sm:py-24 lg:grid-cols-2 lg:items-center lg:px-12">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#B77F62]">Simple by design</p>
          <h2 className="mt-4 max-w-lg text-3xl font-bold tracking-tight sm:text-4xl">A better view of every customer journey.</h2>
          <p className="mt-5 max-w-lg leading-7 text-[#6D6273]">Bring customer records, enquiries and follow-up work into one organised flow. Know what needs attention and what to do next.</p>
          <div className="mt-8 space-y-5">
            {[
              ['Bring your records together', 'Create customer profiles and keep useful details close at hand.'],
              ['Keep enquiries moving', 'Track incoming opportunities and their progress.'],
              ['Follow through', 'Keep follow-up work visible so the next step is easier to manage.'],
            ].map(([title, description], index) => (
              <div key={title} className="flex gap-4">
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#F1DCCB] text-sm font-bold">{index + 1}</span>
                <div>
                  <h3 className="font-semibold">{title}</h3>
                  <p className="mt-1 text-sm leading-6 text-[#756A7B]">{description}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="rounded-3xl bg-[#EDE3DA] p-7 sm:p-10">
          <div className="rounded-2xl bg-white p-6 shadow-sm sm:p-8">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#B77F62]">Your next step</p>
            <h3 className="mt-3 text-2xl font-bold tracking-tight">Make every enquiry count.</h3>
            <p className="mt-3 text-sm leading-6 text-[#756A7B]">Give your business a home for customer information and the work that keeps relationships moving.</p>
            <Link to="/register" className="mt-7 inline-flex rounded-xl bg-[#30263D] px-5 py-3 text-sm font-semibold text-white transition hover:bg-[#493B57]">Get started with Beevo</Link>
          </div>
        </div>
      </section>

      <footer className="border-t border-[#30263D]/10 bg-white">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-5 py-8 text-sm text-[#756A7B] sm:flex-row sm:items-center sm:justify-between sm:px-8 lg:px-12">
          <Link to="/" className="text-xl font-extrabold tracking-tight text-[#30263D]">beevo.</Link>
          <p>Customer relationships, better organised.</p>
          <div className="flex gap-5 font-medium">
            <Link to="/login" className="hover:text-[#30263D]">Log in</Link>
            <Link to="/register" className="hover:text-[#30263D]">Create account</Link>
          </div>
        </div>
      </footer>
    </main>
  )
}
