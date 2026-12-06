import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../../context/AuthContext.jsx'
import {
  getPendingCustomers,
  savePendingCustomer,
  syncPendingCustomers,
} from '../services/offline-customer-queue.service.js'
import {
  createCustomer,
  getCustomerDirectory,
} from '../services/customer.service.js'

function formatDate(value) {
  if (!value) return '—'

  return new Intl.DateTimeFormat('en-NG', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(value))
}

function getInitials(name = '') {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('')
}

function AddCustomerDialog({ onClose, onCreated, businessId }) {
  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    notes: '',
  })
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  function updateField(event) {
    setForm((current) => ({
      ...current,
      [event.target.name]: event.target.value,
    }))
  }

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')

    if (form.name.trim().length < 2) {
      setError('Please enter the customer’s full name.')
      return
    }

    if (form.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      setError('Please enter a valid email address.')
      return
    }

    setSaving(true)

    const customerData = {
      name: form.name.trim(),
      email: form.email.trim(),
      phone: form.phone.trim(),
      notes: form.notes.trim(),
    }
    const clientRequestId = crypto.randomUUID()

    try {
      let queued = false

      if (!navigator.onLine) {
        await savePendingCustomer({
          businessId,
          data: customerData,
          clientRequestId,
        })
        queued = true
      } else {
        try {
          await createCustomer({ ...customerData, clientRequestId })
        } catch (err) {
          if (err.code !== 'NETWORK_ERROR') throw err

          await savePendingCustomer({
            businessId,
            data: customerData,
            clientRequestId,
          })
          queued = true
        }
      }

      await onCreated({ queued })
      onClose()
    } catch (err) {
      setError(err.message || 'We could not save this customer. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  const inputClass =
    'mt-2 w-full rounded-lg border border-inkberry/15 bg-white px-3.5 py-3 text-sm text-inkberry outline-none transition-colors placeholder:text-inkberry/35 focus:border-inkberry/60'

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-inkberry/35 p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving) onClose()
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="add-customer-title"
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-inkberry/10 bg-warm-ivory p-4 shadow-xl sm:p-7"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-inkberry/45">
              Customer directory
            </p>
            <h2 id="add-customer-title" className="mt-1 text-xl font-semibold text-inkberry">
              Add a customer
            </h2>
            <p className="mt-2 text-sm text-inkberry/60">
              Save their details so you can keep every enquiry organised.
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Close dialog"
            className="rounded-lg px-2 py-1 text-xl text-inkberry/50 hover:bg-peach-sand/60 hover:text-inkberry"
          >
            ×
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <div>
            <label htmlFor="customer-name" className="text-sm font-medium text-inkberry">
              Customer name <span className="text-inkberry/50">*</span>
            </label>
            <input
              id="customer-name"
              name="name"
              value={form.name}
              onChange={updateField}
              placeholder="Enter full name"
              autoFocus
              maxLength={150}
              required
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="customer-email" className="text-sm font-medium text-inkberry">
              Email address
            </label>
            <input
              id="customer-email"
              name="email"
              type="email"
              value={form.email}
              onChange={updateField}
              placeholder="customer@example.com"
              maxLength={255}
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="customer-phone" className="text-sm font-medium text-inkberry">
              Phone number
            </label>
            <input
              id="customer-phone"
              name="phone"
              type="tel"
              value={form.phone}
              onChange={updateField}
              placeholder="Enter phone number"
              maxLength={30}
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="customer-notes" className="text-sm font-medium text-inkberry">
              Notes
            </label>
            <textarea
              id="customer-notes"
              name="notes"
              value={form.notes}
              onChange={updateField}
              placeholder="Additional information about this customer"
              rows={3}
              maxLength={2000}
              className={`${inputClass} resize-y`}
            />
          </div>

          {error && (
            <p role="alert" className="rounded-lg bg-peach-sand/60 px-3 py-3 text-sm text-inkberry">
              {error}
            </p>
          )}

          <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="rounded-lg border border-inkberry/15 px-5 py-3 text-sm font-medium text-inkberry hover:bg-peach-sand/40 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="rounded-lg bg-inkberry px-5 py-3 text-sm font-semibold text-warm-ivory hover:bg-inkberry/90 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {saving ? 'Saving customer...' : 'Save customer'}
            </button>
          </div>
        </form>
      </section>
    </div>
  )
}

export default function CustomersPage() {
  const { user } = useAuth()
  const [customers, setCustomers] = useState([])
  const [totalCustomers, setTotalCustomers] = useState(null)
  const [search, setSearch] = useState('')
  const [directoryPage, setDirectoryPage] = useState(1)
  const [totalPages, setTotalPages] = useState(1)
  const [matchingCustomers, setMatchingCustomers] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [showAddDialog, setShowAddDialog] = useState(false)
  const [notice, setNotice] = useState('')

  const loadCustomers = useCallback(async ({
    queued = false,
    page = directoryPage,
    search: directorySearch = search,
  } = {}) => {
    setError('')
    setLoading(true)

    let serverCustomers = []
    let serverCustomerCount = null
    let serverMatchingCount = 0
    let serverTotalPages = 1
    let serverError = null
    let syncError = null
    let pending = []
    let synced = 0

    if (!user?.businessId) {
      setError('We could not identify your business workspace. Please refresh and try again.')
      setLoading(false)
      return
    }

    const loadDirectory = async () => {
      const directory = await getCustomerDirectory({
        page,
        limit: 25,
        search: directorySearch,
      })
      serverCustomers = directory.customers
      serverCustomerCount = directory.totalCount
      serverMatchingCount = directory.count
      serverTotalPages = directory.totalPages
    }

    try {
      await loadDirectory()
    } catch (err) {
      serverError = err
    }

    try {
      pending = await getPendingCustomers(user.businessId)

      if (navigator.onLine && pending.length > 0) {
        synced = await syncPendingCustomers(user.businessId, createCustomer)
      }
    } catch (err) {
      syncError = err
    } finally {
      try {
        pending = await getPendingCustomers(user.businessId)
      } catch (err) {
        syncError = syncError || err
      }
    }

    if (synced > 0) {
      try {
        await loadDirectory()
      } catch (err) {
        serverError = err
      }
    }

    const matchingPending = pending.filter((record) => {
      const term = directorySearch.trim().toLowerCase()
      return !term || [
        record.data.name,
        record.data.email,
        record.data.phone,
      ].some((value) => String(value || '').toLowerCase().includes(term))
    })

    setTotalCustomers(
      serverCustomerCount === null
        ? null
        : serverCustomerCount + pending.length,
    )
    setMatchingCustomers(serverMatchingCount + matchingPending.length)
    setTotalPages(serverTotalPages)
    setCustomers([
      ...serverCustomers,
      ...(page === 1 ? matchingPending.map((record) => ({
        id: `offline-${record.localId}`,
        name: record.data.name,
        email: record.data.email,
        phone: record.data.phone,
        created_at: record.createdAt,
        syncStatus: 'pending',
      })) : []),
    ])

    if (syncError && syncError.code !== 'NETWORK_ERROR') {
      setError(syncError.message || 'We could not sync pending customers.')
    } else if (serverError) {
      setError(
        pending.length
          ? 'You are offline. Your saved customers are kept on this device and will sync when you reconnect.'
          : serverError.message || 'We could not load your customers. Please try again.'
      )
    }

    if (queued && pending.length > 0) {
      setNotice('Customer saved on this device. It will sync when you reconnect.')
    } else if (queued && synced > 0) {
      setNotice('Customer saved and synced successfully.')
    } else if (pending.length === 0) {
      setNotice('')
    }

    setLoading(false)
  }, [user?.businessId, directoryPage, search])

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      void loadCustomers()
    }, search.trim() ? 250 : 0)

    const handleOnline = () => {
      void loadCustomers()
    }

    window.addEventListener('online', handleOnline)
    return () => {
      window.clearTimeout(timeout)
      window.removeEventListener('online', handleOnline)
    }
  }, [loadCustomers, search])

  const filteredCustomers = useMemo(() => customers, [customers])

  return (
    <div className="mx-auto w-full min-w-0 max-w-7xl space-y-6 pb-10 sm:space-y-7">
      <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-inkberry/45">
            Business workspace
          </p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-inkberry sm:text-3xl">
            Customers
          </h1>
          <p className="mt-2 text-sm text-inkberry/60">
            Keep customer details organised and every relationship moving.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowAddDialog(true)}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-inkberry px-5 py-3 text-sm font-semibold text-warm-ivory transition-colors hover:bg-inkberry/90"
        >
          <span className="text-lg leading-none">+</span>
          Add customer
        </button>
      </div>

      <div className="grid min-w-0 gap-3 sm:grid-cols-2 sm:gap-4">
        <section className="min-w-0 rounded-xl border border-inkberry/10 bg-white p-4 sm:p-5">
          <p className="text-sm text-inkberry/55">Total customers</p>
          <p className="mt-2 text-3xl font-semibold tabular-nums text-inkberry">
            {loading || totalCustomers === null
              ? '—'
              : totalCustomers.toLocaleString('en-NG')}
          </p>
          <p className="mt-1 text-xs text-inkberry/45">Customers in this workspace</p>
        </section>

        <section className="min-w-0 rounded-xl border border-inkberry/10 bg-white p-4 sm:p-5">
          <p className="text-sm text-inkberry/55">Search directory</p>
          <input
            type="search"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value)
              setDirectoryPage(1)
            }}
            placeholder="Search name, email or phone..."
            aria-label="Search customers"
            className="mt-2 w-full rounded-lg border border-inkberry/15 bg-warm-ivory px-3.5 py-3 text-sm text-inkberry outline-none placeholder:text-inkberry/35 focus:border-inkberry/60"
          />
        </section>
      </div>

      <section className="overflow-hidden rounded-xl border border-inkberry/10 bg-white">
        <div className="flex items-center justify-between gap-3 border-b border-inkberry/10 px-4 py-4 sm:px-6">
          <div>
            <h2 className="font-semibold text-inkberry">Customer directory</h2>
            <p className="mt-1 text-xs text-inkberry/50">
              {loading ? 'Loading customers...' : `${matchingCustomers.toLocaleString('en-NG')} customer${matchingCustomers === 1 ? '' : 's'} found`}
            </p>
            <p className="mt-1 text-xs text-inkberry/55">
              Select a customer to view their profile and details.
            </p>
          </div>

          <button
            type="button"
            onClick={loadCustomers}
            disabled={loading}
            className="rounded-lg px-3 py-2 text-sm font-medium text-inkberry hover:bg-peach-sand/40 disabled:opacity-50"
          >
            Refresh
          </button>
        </div>

        {notice && (
          <p role="status" className="mx-5 mt-4 rounded-lg bg-peach-sand/60 px-4 py-3 text-sm text-inkberry sm:mx-6">
            {notice}
          </p>
        )}

        {error && (
          <div className="m-5 rounded-lg bg-peach-sand/60 p-4 sm:m-6">
            <p role="alert" className="text-sm text-inkberry">{error}</p>
            <button
              type="button"
              onClick={loadCustomers}
              className="mt-3 text-sm font-semibold text-inkberry underline underline-offset-4"
            >
              Try again
            </button>
          </div>
        )}

        {loading ? (
          <div className="px-6 py-16 text-center">
            <p className="text-sm text-inkberry/55">Loading your customers...</p>
          </div>
        ) : filteredCustomers.length === 0 ? (
          <div className="px-6 py-16 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-peach-sand/60 text-xl text-inkberry">
              ♧
            </div>
            <h3 className="mt-4 font-semibold text-inkberry">
              {search ? 'No matching customers' : 'Your customer list starts here'}
            </h3>
            <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-inkberry/55">
              {search
                ? 'Try another name, email address or phone number.'
                : 'Add your first customer to keep their details and enquiries organised in one place.'}
            </p>
            {!search && (
              <button
                type="button"
                onClick={() => setShowAddDialog(true)}
                className="mt-5 rounded-lg bg-inkberry px-5 py-3 text-sm font-semibold text-warm-ivory hover:bg-inkberry/90"
              >
                Add your first customer
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="divide-y divide-inkberry/10 md:hidden">
              {filteredCustomers.map((customer) => (
                <article key={customer.id} className="flex min-w-0 items-start gap-3 px-4 py-4">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-peach-sand text-xs font-semibold text-inkberry">
                    {getInitials(customer.name)}
                  </div>
                  <div className="min-w-0 flex-1">
                    {customer.syncStatus === 'pending' ? (
                      <div>
                        <span className="block break-words text-sm font-semibold text-inkberry">
                          {customer.name}
                        </span>
                        <span className="mt-1 inline-block rounded-full bg-peach-sand px-2 py-1 text-xs font-medium text-inkberry">
                          Pending sync
                        </span>
                      </div>
                    ) : (
                      <Link to={`/app/customers/${customer.id}`} className="block break-words text-sm font-semibold text-inkberry hover:underline">
                        {customer.name}
                      </Link>
                    )}
                    <p className="mt-1 break-all text-xs text-inkberry/60">{customer.email || 'No email provided'}</p>
                    <p className="mt-1 text-xs text-inkberry/60">{customer.phone || 'No phone number'}</p>
                    <p className="mt-2 text-xs text-inkberry/45">Added {formatDate(customer.created_at)}</p>
                  </div>
                </article>
              ))}
            </div>

            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[650px] text-left">
                <thead className="bg-warm-ivory">
                  <tr className="text-xs font-semibold uppercase tracking-wider text-inkberry/50">
                    <th className="px-6 py-3">Customer</th>
                    <th className="px-6 py-3">Phone</th>
                    <th className="px-6 py-3">Email</th>
                    <th className="px-6 py-3">Date added</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-inkberry/10">
                  {filteredCustomers.map((customer) => (
                    <tr key={customer.id} className="transition-colors hover:bg-warm-ivory/70">
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-3">
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-peach-sand text-xs font-semibold text-inkberry">
                            {getInitials(customer.name)}
                          </div>
                          {customer.syncStatus === 'pending' ? (
                            <div>
                              <span className="text-sm font-medium text-inkberry">{customer.name}</span>
                              <span className="mt-1 block text-xs font-medium text-inkberry/55">
                                Pending sync
                              </span>
                            </div>
                          ) : (
                            <Link to={`/app/customers/${customer.id}`} className="text-sm font-medium text-inkberry hover:underline hover:underline-offset-4">
                              {customer.name}
                            </Link>
                          )}
                        </div>
                      </td>
                      <td className="px-6 py-4 text-sm text-inkberry/65">{customer.phone || '—'}</td>
                      <td className="px-6 py-4 text-sm text-inkberry/65">{customer.email || '—'}</td>
                      <td className="px-6 py-4 text-sm text-inkberry/55">{formatDate(customer.created_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {totalPages > 1 && (
          <div className="flex flex-col gap-3 border-t border-inkberry/10 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <p className="text-xs text-inkberry/55">
              Page {directoryPage} of {totalPages}
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setDirectoryPage((current) => Math.max(1, current - 1))}
                disabled={loading || directoryPage <= 1}
                className="rounded-lg border border-inkberry/15 px-4 py-2 text-sm font-medium text-inkberry disabled:opacity-40"
              >
                Previous
              </button>
              <button
                type="button"
                onClick={() => setDirectoryPage((current) => Math.min(totalPages, current + 1))}
                disabled={loading || directoryPage >= totalPages}
                className="rounded-lg border border-inkberry/15 px-4 py-2 text-sm font-medium text-inkberry disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </section>

      {showAddDialog && (
        <AddCustomerDialog
          onClose={() => setShowAddDialog(false)}
          onCreated={loadCustomers}
          businessId={user.businessId}
        />
      )}
    </div>
  )
}
