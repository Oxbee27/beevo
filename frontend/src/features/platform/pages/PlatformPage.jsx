import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { getPlatformOverview } from '../services/platform.service.js'
import './PlatformPage.css'

function PlatformPage() {
  const navigate = useNavigate()
  const [overview, setOverview] = useState(null)
  const [administrator, setAdministrator] = useState(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState('')
  const [accessDenied, setAccessDenied] = useState(false)

  const loadOverview = useCallback(async (refresh = false) => {
    if (refresh) setRefreshing(true)
    else setLoading(true)

    setError('')
    setAccessDenied(false)

    try {
      const data = await getPlatformOverview()
      setOverview(data.overview)
      setAdministrator(data.administrator)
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
          <button type="button" onClick={() => navigate('/')}>
            Return to Beevo
          </button>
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
          <button
            type="button"
            className="platform-secondary-button"
            onClick={() => navigate('/')}
          >
            Business workspace
          </button>
        </div>
      </header>

      {error && (
        <div className="platform-error" role="alert">
          {error}
          <button type="button" onClick={() => loadOverview(true)}>Try again</button>
        </div>
      )}

      <section className="platform-welcome">
        <div>
          <h2>Platform overview</h2>
          <p>
            This is your global administration space. Changes made here will
            be separate from business-level owner and staff permissions.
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
        <span className="platform-eyebrow">ADMINISTRATION</span>
        <h2>Platform controls</h2>
        <p>
          The administration foundation is active. Global communication
          pricing, channel configuration, and platform settings will be added
          here as separately permission-protected controls.
        </p>
        <div className="platform-control-list">
          <div>
            <strong>Communication pricing</strong>
            <span>Configure platform rates and Beevo markup</span>
            <span className="platform-coming-soon">Not yet available</span>
          </div>
          <div>
            <strong>Platform settings</strong>
            <span>Manage global platform configuration</span>
            <span className="platform-coming-soon">Not yet available</span>
          </div>
          <div>
            <strong>Administrator access</strong>
            <span>Review global administrator authorization</span>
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
