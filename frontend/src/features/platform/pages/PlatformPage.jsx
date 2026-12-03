import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  getPlatformOverview,
  getPlatformFinancialOverview,
  getCommunicationPricing,
  updateCommunicationPricing,
} from '../services/platform.service.js'
import './PlatformPage.css'

const money = (value) => new Intl.NumberFormat('en-NG', {
  style: 'currency',
  currency: 'NGN',
  minimumFractionDigits: 2,
}).format(Number(value || 0))

const fromKobo = (value) => (Number(value || 0) / 100).toFixed(2)

function makePricingRows(data) {
  return [
    ...(data?.channels || []).map((row) => ({
      key: row.channel,
      channel: row.channel,
      category: null,
      label: row.channel.toUpperCase(),
      unit: row.unit_name || (row.channel === 'sms' ? 'SMS segment' : 'message'),
      providerRate: fromKobo(row.provider_rate_kobo),
      markup: fromKobo(row.markup_kobo),
      enabled: Boolean(row.enabled),
    })),
    ...(data?.whatsappCategories || []).map((row) => ({
      key: `whatsapp:${row.category}`,
      channel: 'whatsapp',
      category: row.category,
      label: `WhatsApp · ${row.category}`,
      unit: 'message',
      providerRate: fromKobo(row.provider_rate_kobo),
      markup: fromKobo(row.markup_kobo),
      enabled: Boolean(row.enabled),
    })),
  ]
}

function PlatformPage() {
  const navigate = useNavigate()
  const [overview, setOverview] = useState(null)
  const [financials, setFinancials] = useState(null)
  const [administrator, setAdministrator] = useState(null)
  const [pricingRows, setPricingRows] = useState([])
  const [history, setHistory] = useState([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [savingKey, setSavingKey] = useState('')
  const [error, setError] = useState('')
  const [pricingNotice, setPricingNotice] = useState('')
  const [accessDenied, setAccessDenied] = useState(false)

  const loadOverview = useCallback(async (refresh = false) => {
    if (refresh) setRefreshing(true)
    else setLoading(true)

    setError('')
    setAccessDenied(false)

    try {
      const [data, pricing, finance] = await Promise.all([
        getPlatformOverview(),
        getCommunicationPricing(),
        getPlatformFinancialOverview(),
      ])
      setOverview(data.overview)
      setAdministrator(data.administrator)
      setPricingRows(makePricingRows(pricing))
      setHistory(pricing.history || [])
      setFinancials(finance)
    } catch (requestError) {
      if (requestError.status === 403) {
        setAccessDenied(true)
      } else {
        setError(requestError.message || 'Unable to load platform information.')
      }
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [])

  useEffect(() => {
    loadOverview()
  }, [loadOverview])

  function changePricing(key, field, value) {
    setPricingRows((rows) => rows.map((row) =>
      row.key === key ? { ...row, [field]: value } : row,
    ))
  }

  async function savePricing(row) {
    const provider = Number(row.providerRate)
    const markup = Number(row.markup)

    if (!Number.isFinite(provider) || provider <= 0 ||
        !Number.isFinite(markup) || markup < 0) {
      setError('Enter a provider rate greater than zero and a non-negative Beevo markup.')
      return
    }

    if (provider * 100 > Number.MAX_SAFE_INTEGER ||
        markup * 100 > Number.MAX_SAFE_INTEGER) {
      setError('The entered amount is too large.')
      return
    }

    setSavingKey(row.key)
    setError('')
    setPricingNotice('')

    try {
      await updateCommunicationPricing({
        channel: row.channel,
        category: row.category,
        providerRateKobo: String(Math.round(provider * 100)),
        markupKobo: String(Math.round(markup * 100)),
        enabled: row.enabled,
      })
      setPricingNotice(`${row.label} pricing saved successfully.`)
      await loadOverview(true)
    } catch (requestError) {
      setError(requestError.message || 'Unable to save communication pricing.')
    } finally {
      setSavingKey('')
    }
  }

  if (loading) {
    return (
      <main className="platform-shell">
        <p className="platform-loading">Loading platform administration...</p>
      </main>
    )
  }

  if (accessDenied) {
    return (
      <main className="platform-shell">
        <section className="platform-access-card">
          <span className="platform-eyebrow">BEEVO PLATFORM</span>
          <h1>Access restricted</h1>
          <p>
            This area is reserved for authorized Beevo platform administrators.
            Your business account remains unchanged.
          </p>
          <button type="button" onClick={() => navigate('/app')}>Return to Beevo</button>
        </section>
      </main>
    )
  }

  return (
    <main className="platform-shell">
      <header className="platform-header">
        <div>
          <span className="platform-eyebrow">BEEVO CONTROL CENTRE</span>
          <h1>Platform administration</h1>
          <p>Manage and monitor the Beevo platform independently of individual businesses.</p>
        </div>
        <div className="platform-header-actions">
          <span className="platform-admin-label">Platform administrator</span>
          <button
            type="button"
            className="platform-secondary-button"
            onClick={() => loadOverview(true)}
            disabled={refreshing}
          >
            {refreshing ? 'Refreshing...' : 'Refresh'}
          </button>
          <button type="button" className="platform-secondary-button" onClick={() => navigate('/app')}>
            Business workspace
          </button>
        </div>
      </header>

      {error && <div className="platform-error" role="alert">{error}</div>}

      <section className="platform-welcome">
        <div>
          <h2>Platform overview</h2>
          <p>
            Global administration controls are separate from business-level
            owner and staff permissions.
          </p>
        </div>
        <span className="platform-status">Authorization verified</span>
      </section>

      <section className="platform-stat-grid" aria-label="Platform statistics">
        <article className="platform-stat-card">
          <span>Total businesses</span>
          <strong>{overview?.total_businesses ?? '—'}</strong>
          <small>Registered business accounts</small>
        </article>
        <article className="platform-stat-card">
          <span>Active users</span>
          <strong>{overview?.active_users ?? '—'}</strong>
          <small>Currently active user accounts</small>
        </article>
        <article className="platform-stat-card">
          <span>Platform administrators</span>
          <strong>{overview?.platform_administrators ?? '—'}</strong>
          <small>Active global administrators</small>
        </article>
      </section>

      <section className="platform-section">
        <span className="platform-eyebrow">BEEVO FINANCIAL ACCOUNTING</span>
        <h2>Communication finances</h2>
        <p>
          Revenue represents captured communication charges. Provider costs and
          gross margin are estimates based on the pricing configuration saved
          when each reservation was created.
        </p>

        <div className="platform-stat-grid platform-finance-grid">
          <article className="platform-stat-card">
            <span>Communication revenue</span>
            <strong>
              {money(Number(financials?.communication_revenue_kobo || 0) / 100)}
            </strong>
            <small>Captured charges collected from business wallets</small>
          </article>

          <article className="platform-stat-card">
            <span>Estimated provider costs</span>
            <strong>
              {money(Number(financials?.estimated_provider_cost_kobo || 0) / 100)}
            </strong>
            <small>Based on saved provider-rate snapshots</small>
          </article>

          <article className="platform-stat-card">
            <span>Estimated gross margin</span>
            <strong>
              {money(Number(financials?.estimated_gross_margin_kobo || 0) / 100)}
            </strong>
            <small>Revenue less estimated provider costs</small>
          </article>

          <article className="platform-stat-card">
            <span>Outstanding wallet balances</span>
            <strong>
              {money(Number(financials?.outstanding_wallet_balance_kobo || 0) / 100)}
            </strong>
            <small>Unspent business wallet balances; not platform revenue</small>
          </article>

          <article className="platform-stat-card">
            <span>Reserved communication funds</span>
            <strong>
              {money(Number(financials?.reserved_communication_funds_kobo || 0) / 100)}
            </strong>
            <small>Included within outstanding wallet balances</small>
          </article>

          <article className="platform-stat-card">
            <span>Communications captured</span>
            <strong>{financials?.captured_communications ?? '—'}</strong>
            <small>
              {financials?.cost_estimate_count ?? 0} with cost estimates ·{' '}
              {financials?.unestimated_cost_count ?? 0} without historical cost data
            </small>
          </article>
        </div>
      </section>

      <section className="platform-section">
        <span className="platform-eyebrow">COMMUNICATION BILLING</span>
        <h2>Communication pricing</h2>
        <p>
          Set provider costs and Beevo markup for each channel. Businesses are
          charged the resulting final rate from their prepaid communication wallet.
          Amounts below are in Nigerian naira.
        </p>

        {pricingNotice && <p className="platform-pricing-notice" role="status">{pricingNotice}</p>}

        <div className="platform-pricing-list">
          {pricingRows.map((row) => (
            <article className="platform-pricing-card" key={row.key}>
              <div className="platform-pricing-heading">
                <div>
                  <strong>{row.label}</strong>
                  <small>Charged per {row.unit}</small>
                </div>
                <label className="platform-enabled-toggle">
                  <input
                    type="checkbox"
                    checked={row.enabled}
                    onChange={(event) => changePricing(row.key, 'enabled', event.target.checked)}
                  />
                  <span>{row.enabled ? 'Enabled' : 'Disabled'}</span>
                </label>
              </div>

              <div className="platform-pricing-fields">
                <label>
                  <span>Provider cost (NGN)</span>
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    value={row.providerRate}
                    onChange={(event) => changePricing(row.key, 'providerRate', event.target.value)}
                  />
                </label>
                <label>
                  <span>Beevo markup (NGN)</span>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={row.markup}
                    onChange={(event) => changePricing(row.key, 'markup', event.target.value)}
                  />
                </label>
                <div className="platform-final-rate">
                  <span>Final business rate</span>
                  <strong>{money(Number(row.providerRate || 0) + Number(row.markup || 0))}</strong>
                </div>
              </div>

              <div className="platform-pricing-actions">
                <button
                  type="button"
                  className="platform-save-button"
                  disabled={savingKey !== '' || !row.providerRate || row.markup === ''}
                  onClick={() => savePricing(row)}
                >
                  {savingKey === row.key ? 'Saving...' : 'Save rate'}
                </button>
              </div>
            </article>
          ))}
          {pricingRows.length === 0 && (
            <p className="platform-empty">No communication pricing records were returned.</p>
          )}
        </div>
      </section>

      <section className="platform-section">
        <span className="platform-eyebrow">CONFIGURATION HISTORY</span>
        <h2>Recent pricing changes</h2>
        {history.length === 0 ? (
          <p>No pricing changes have been recorded yet.</p>
        ) : (
          <div className="platform-history-list">
            {history.map((entry) => (
              <div key={entry.id}>
                <strong>
                  {entry.channel.toUpperCase()}
                  {entry.category ? ` · ${entry.category}` : ''}
                </strong>
                <span>
                  Administrator {entry.changed_by} · {new Date(entry.created_at).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="platform-section">
        <span className="platform-eyebrow">OTHER CONTROLS</span>
        <h2>Platform controls</h2>
        <div className="platform-control-list">
          <div>
            <strong>Platform settings</strong>
            <span>Global platform configuration</span>
            <span className="platform-coming-soon">Not yet available</span>
          </div>
          <div>
            <strong>Administrator access</strong>
            <span>Global administrator authorization</span>
            <span className="platform-active">Access verified</span>
          </div>
        </div>
      </section>

      <footer className="platform-footer">
        Signed-in administrator ID: {administrator?.userId ?? '—'}
      </footer>
    </main>
  )
}

export default PlatformPage
