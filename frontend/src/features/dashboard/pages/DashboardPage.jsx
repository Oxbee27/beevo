import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../../context/AuthContext.jsx'
import { getDashboardData } from '../services/dashboard.service.js'

function formatDate(value) {
  if (!value) return 'No date'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'No date'

  return new Intl.DateTimeFormat('en-NG', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(date)
}

function formatMoney(value) {
  const amount = Number(value || 0)

  return new Intl.NumberFormat('en-NG', {
    style: 'currency',
    currency: 'NGN',
    maximumFractionDigits: 0,
  }).format(amount)
}

function getInitials(name) {
  return (name || 'Customer')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase()
}

function Status({ value }) {
  const status = (value || 'new').toLowerCase()

  const styles = {
    new: 'bg-blue-50 text-blue-700',
    contacted: 'bg-amber-50 text-amber-700',
    qualified: 'bg-violet-50 text-violet-700',
    converted: 'bg-emerald-50 text-emerald-700',
    lost: 'bg-rose-50 text-rose-700',
    pending: 'bg-amber-50 text-amber-700',
    completed: 'bg-emerald-50 text-emerald-700',
    overdue: 'bg-rose-50 text-rose-700',
  }

  return (
    <span className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold capitalize ${styles[status] || 'bg-inkberry/5 text-inkberry/70'}`}>
      {status.replaceAll('_', ' ')}
    </span>
  )
}

function MetricCard({ label, value, description, icon, tone }) {
  const tones = {
    peach: 'bg-peach-sand/60 text-inkberry',
    ivory: 'bg-white text-inkberry',
    lavender: 'bg-[#EEE9F4] text-inkberry',
    green: 'bg-[#E8F1E9] text-[#315E40]',
  }

  return (
    <article className="rounded-2xl border border-inkberry/5 bg-white p-5 shadow-sm sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-inkberry/60">{label}</p>
          <p className="mt-3 text-2xl font-bold tracking-tight text-inkberry sm:text-3xl">
            {value}
          </p>
        </div>
        <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-xl ${tones[tone] || tones.ivory}`}>
          {icon}
        </span>
      </div>
      <p className="mt-4 text-xs text-inkberry/50">{description}</p>
    </article>
  )
}

function SectionHeading({ title, link, to }) {
  return (
    <div className="mb-5 flex items-center justify-between gap-3">
      <h2 className="text-base font-bold text-inkberry sm:text-lg">{title}</h2>
      {link && (
        <Link
          to={to}
          className="text-sm font-semibold text-inkberry/65 transition hover:text-inkberry"
        >
          {link}
        </Link>
      )}
    </div>
  )
}

function PipelineChart({ enquiries, summary }) {
  const statuses = [
    { key: 'new', label: 'New', color: 'bg-[#D9A98D]' },
    { key: 'contacted', label: 'Contacted', color: 'bg-[#B8A7CA]' },
    { key: 'qualified', label: 'Qualified', color: 'bg-[#8D7AA6]' },
    { key: 'converted', label: 'Converted', color: 'bg-[#7BA487]' },
    { key: 'lost', label: 'Lost', color: 'bg-[#D69A9A]' },
  ]

  const counts = summary?.enquiriesByStatus || {}
  const total = statuses.reduce(
    (sum, item) => sum + Number(counts[item.key] || 0),
    0,
  )

  return (
    <section className="rounded-2xl border border-inkberry/5 bg-white p-5 shadow-sm sm:p-6">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-inkberry">Enquiry pipeline</h2>
          <p className="mt-1 text-sm text-inkberry/50">
            How your enquiries are progressing
          </p>
        </div>
        <Link
          to="/app/enquiries"
          className="text-sm font-semibold text-inkberry/65 hover:text-inkberry"
        >
          View enquiries
        </Link>
      </div>

      {total === 0 ? (
        <div className="flex min-h-44 flex-col items-center justify-center rounded-xl bg-warm-ivory/70 px-5 text-center">
          <span className="text-3xl">▤</span>
          <p className="mt-3 text-sm font-semibold text-inkberry">
            Your enquiry pipeline is empty
          </p>
          <p className="mt-1 text-xs text-inkberry/50">
            New enquiries will appear here as you add them.
          </p>
        </div>
      ) : (
        <>
          <div className="flex h-4 w-full overflow-hidden rounded-full bg-warm-ivory">
            {statuses.map((item) => {
              const count = Number(counts[item.key] || 0)
              if (!count) return null

              return (
                <div
                  key={item.key}
                  className={item.color}
                  style={{ width: `${(count / total) * 100}%` }}
                  title={`${item.label}: ${count}`}
                />
              )
            })}
          </div>

          <div className="mt-6 grid grid-cols-2 gap-x-5 gap-y-4 sm:grid-cols-3">
            {statuses.map((item) => (
              <div key={item.key} className="flex items-center gap-2">
                <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${item.color}`} />
                <div className="min-w-0">
                  <p className="text-xs text-inkberry/55">{item.label}</p>
                  <p className="text-base font-bold text-inkberry">
                    {Number(counts[item.key] || 0)}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      <p className="mt-5 border-t border-inkberry/5 pt-4 text-xs text-inkberry/45">
        {enquiries.length} recent {enquiries.length === 1 ? 'enquiry' : 'enquiries'} loaded
      </p>
    </section>
  )
}

function QuickActions() {
  const actions = [
    {
      title: 'Add customer',
      description: 'Save a new customer',
      icon: '＋',
      path: '/app/customers',
      tone: 'bg-peach-sand/60',
    },
    {
      title: 'Record enquiry',
      description: 'Track a new opportunity',
      icon: '▤',
      path: '/app/enquiries',
      tone: 'bg-[#EEE9F4]',
    },
    {
      title: 'Plan follow-up',
      description: 'Stay on top of tasks',
      icon: '◷',
      path: '/app/follow-ups',
      tone: 'bg-[#E8F1E9]',
    },
  ]

  return (
    <section className="rounded-2xl border border-inkberry/5 bg-white p-5 shadow-sm sm:p-6">
      <h2 className="text-lg font-bold text-inkberry">Quick actions</h2>
      <p className="mt-1 text-sm text-inkberry/50">
        Keep your business moving
      </p>

      <div className="mt-5 space-y-3">
        {actions.map((action) => (
          <Link
            key={action.title}
            to={action.path}
            className="flex items-center gap-3 rounded-xl border border-inkberry/5 p-3 transition hover:border-peach-sand hover:bg-warm-ivory/60"
          >
            <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-xl text-inkberry ${action.tone}`}>
              {action.icon}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold text-inkberry">
                {action.title}
              </span>
              <span className="mt-1 block text-xs text-inkberry/50">
                {action.description}
              </span>
            </span>
            <span className="text-lg text-inkberry/35">›</span>
          </Link>
        ))}
      </div>
    </section>
  )
}

function EnquiryList({ enquiries }) {
  if (!enquiries.length) {
    return (
      <div className="rounded-xl bg-warm-ivory/70 px-4 py-8 text-center">
        <p className="text-sm font-semibold text-inkberry">No enquiries yet</p>
        <p className="mt-1 text-xs text-inkberry/50">
          Your latest enquiries will appear here.
        </p>
      </div>
    )
  }

  return (
    <div className="divide-y divide-inkberry/5">
      {enquiries.map((enquiry) => (
        <div
          key={enquiry.id}
          className="flex items-center gap-3 py-4 first:pt-0 last:pb-0"
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-peach-sand/60 text-xs font-bold text-inkberry">
            {getInitials(enquiry.customerName || enquiry.name)}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-inkberry">
              {enquiry.title || enquiry.customerName || enquiry.name || 'Untitled enquiry'}
            </p>
            <p className="mt-1 text-xs text-inkberry/45">
              {formatDate(enquiry.createdAt || enquiry.created_at)}
            </p>
          </div>
          <Status value={enquiry.status} />
        </div>
      ))}
    </div>
  )
}

function FollowUpList({ followUps }) {
  if (!followUps.length) {
    return (
      <div className="rounded-xl bg-warm-ivory/70 px-4 py-8 text-center">
        <p className="text-sm font-semibold text-inkberry">
          No upcoming follow-ups
        </p>
        <p className="mt-1 text-xs text-inkberry/50">
          Scheduled follow-ups will appear here.
        </p>
      </div>
    )
  }

  return (
    <div className="divide-y divide-inkberry/5">
      {followUps.map((followUp) => (
        <div
          key={followUp.id}
          className="flex items-center gap-3 py-4 first:pt-0 last:pb-0"
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EEE9F4] text-lg text-inkberry">
            ◷
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-inkberry">
              {followUp.title || followUp.customerName || 'Customer follow-up'}
            </p>
            <p className="mt-1 text-xs text-inkberry/45">
              {formatDate(followUp.scheduledAt || followUp.dueDate || followUp.due_at)}
            </p>
          </div>
          <Status value={followUp.status || 'pending'} />
        </div>
      ))}
    </div>
  )
}

export default function DashboardPage() {
  const { user } = useAuth()
  const [dashboard, setDashboard] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const loadDashboard = useCallback(async () => {
    setLoading(true)
    setError('')

    try {
      const result = await getDashboardData()
      setDashboard(result)
    } catch (err) {
      setError(err.message || 'We could not load your dashboard. Please try again.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadDashboard()
  }, [loadDashboard])

  const summary = dashboard?.summary || {}
  const enquiries = dashboard?.enquiries || []
  const followUps = dashboard?.followUps || []
  const overdueCount = Number(summary.overdueFollowUps || 0)

  const firstName = user?.name?.trim()?.split(/\s+/)[0] || 'there'

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl">
        <div className="animate-pulse space-y-6">
          <div className="h-20 rounded-2xl bg-peach-sand/40" />
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {[1, 2, 3, 4].map((item) => (
              <div key={item} className="h-36 rounded-2xl bg-white" />
            ))}
          </div>
          <div className="h-72 rounded-2xl bg-white" />
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="mx-auto max-w-3xl rounded-2xl border border-rose-200 bg-white p-6">
        <h2 className="font-bold text-inkberry">Dashboard unavailable</h2>
        <p className="mt-2 text-sm text-inkberry/65">{error}</p>
        <button
          type="button"
          onClick={loadDashboard}
          className="mt-5 rounded-xl bg-inkberry px-5 py-3 text-sm font-semibold text-white transition hover:bg-inkberry/90"
        >
          Try again
        </button>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-7xl space-y-7 sm:space-y-8">
      <header className="flex flex-col justify-between gap-5 sm:flex-row sm:items-center">
        <div>
          <p className="text-sm font-medium text-inkberry/50">
            {new Intl.DateTimeFormat('en-NG', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date())}
          </p>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-inkberry sm:text-3xl">
            Good day, {firstName} 👋
          </h1>
          <p className="mt-2 text-sm text-inkberry/55">
            Here is what is happening with your business today.
          </p>
        </div>

        <Link
          to="/app/customers"
          className="inline-flex min-h-11 items-center justify-center rounded-xl bg-inkberry px-5 py-3 text-sm font-semibold text-white transition hover:bg-inkberry/90"
        >
          + Add customer
        </Link>
      </header>

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <MetricCard
          label="Total customers"
          value={Number(summary.totalCustomers || 0).toLocaleString('en-NG')}
          description="Customers in your records"
          icon="♙"
          tone="peach"
        />
        <MetricCard
          label="Total enquiries"
          value={Number(summary.totalEnquiries || 0).toLocaleString('en-NG')}
          description="Enquiries received"
          icon="▤"
          tone="lavender"
        />
        <MetricCard
          label="Pending follow-ups"
          value={Number(summary.pendingFollowUps || 0).toLocaleString('en-NG')}
          description="Follow-ups awaiting action"
          icon="◷"
          tone="ivory"
        />
        <MetricCard
          label="Converted value"
          value={formatMoney(summary.convertedEstimatedValue)}
          description="Estimated value of converted enquiries"
          icon="₦"
          tone="green"
        />
      </section>

      {overdueCount > 0 && (
        <Link
          to="/app/follow-ups"
          className="flex flex-col gap-2 rounded-2xl border border-rose-200 bg-rose-50 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5"
        >
          <div>
            <p className="font-bold text-rose-800">
              You have {overdueCount} overdue {overdueCount === 1 ? 'follow-up' : 'follow-ups'}
            </p>
            <p className="mt-1 text-sm text-rose-700/75">
              Review them and reconnect with your customers.
            </p>
          </div>
          <span className="text-sm font-semibold text-rose-800">
            Review follow-ups →
          </span>
        </Link>
      )}

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-[1.6fr_1fr]">
        <PipelineChart enquiries={enquiries} summary={summary} />
        <QuickActions />
      </div>

      <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
        <section className="rounded-2xl border border-inkberry/5 bg-white p-5 shadow-sm sm:p-6">
          <SectionHeading
            title="Recent enquiries"
            link="View all"
            to="/app/enquiries"
          />
          <EnquiryList enquiries={enquiries.slice(0, 5)} />
        </section>

        <section className="rounded-2xl border border-inkberry/5 bg-white p-5 shadow-sm sm:p-6">
          <SectionHeading
            title="Upcoming follow-ups"
            link="View all"
            to="/app/follow-ups"
          />
          <FollowUpList followUps={followUps.slice(0, 5)} />
        </section>
      </div>

      <section className="rounded-2xl bg-inkberry p-6 text-white sm:p-7">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-peach-sand">
          The Beevo promise
        </p>
        <h2 className="mt-3 text-xl font-bold">
          Every enquiry deserves a follow-up.
        </h2>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-white/65">
          Keep customer conversations organised, follow up on time, and turn
          more opportunities into lasting business relationships.
        </p>
      </section>
    </div>
  )
}
