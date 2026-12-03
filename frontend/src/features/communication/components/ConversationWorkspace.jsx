import { useCallback, useEffect, useState } from 'react'
import { useAuth } from '../../../context/AuthContext.jsx'
import { buildConversationReplyPayload } from '../utils/whatsapp-template.js'
import {
  classifyConversation,
  composeBusinessEmail,
  getBusinessGmailConnection,
  getConversation,
  getConversations,
  getPendingConversation,
  getPendingConversations,
  sendConversationReply,
} from '../services/communication.service.js'
import { getCustomers } from '../../customers/services/customer.service.js'

function formatDate(value) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date)
}

function contactName(item = {}) {
  return item.contact_display_name || item.contact_identifier || 'Unknown contact'
}

function conversationMessageTime(message) {
  return message.direction === 'outbound'
    ? (message.sent_at || message.created_at)
    : (message.received_at || message.created_at)
}

function sortConversationMessages(messages = []) {
  return [...messages].sort((a, b) => {
    const firstTime = new Date(conversationMessageTime(a) || 0).getTime()
    const secondTime = new Date(conversationMessageTime(b) || 0).getTime()

    const safeFirstTime = Number.isNaN(firstTime) ? 0 : firstTime
    const safeSecondTime = Number.isNaN(secondTime) ? 0 : secondTime

    return safeFirstTime - safeSecondTime || Number(a.id) - Number(b.id)
  })
}

function messageStatusLabel(status) {
  const labels = {
    received: 'Received',
    queued: 'Sending',
    sent: 'Sent',
    delivered: 'Delivered',
    read: 'Read',
    failed: 'Not sent',
    unknown: 'Status unknown',
  }

  return labels[status] || 'Message'
}

function ErrorMessage({ children }) {
  return children ? (
    <p role="alert" className="mt-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
      {children}
    </p>
  ) : null
}

export default function ConversationWorkspace() {
  const { user } = useAuth()
  const isOwner = user?.role === 'owner'

  const [pending, setPending] = useState([])
  const [pendingLoading, setPendingLoading] = useState(isOwner)
  const [pendingError, setPendingError] = useState('')
  const [selectedPending, setSelectedPending] = useState(null)
  const [pendingDetail, setPendingDetail] = useState(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [classifying, setClassifying] = useState(false)
  const [confirmExclude, setConfirmExclude] = useState(false)

  const [conversations, setConversations] = useState([])
  const [channelFilter, setChannelFilter] = useState('all')
  const [conversationLoading, setConversationLoading] = useState(true)
  const [conversationError, setConversationError] = useState('')
  const [selectedConversation, setSelectedConversation] = useState(null)
  const [conversationDetail, setConversationDetail] = useState(null)
  const [conversationDetailLoading, setConversationDetailLoading] = useState(false)
  const [linkCustomerSearch, setLinkCustomerSearch] = useState('')
  const [linkCustomerId, setLinkCustomerId] = useState('')
  const [linkingCustomer, setLinkingCustomer] = useState(false)
  const [linkCustomerError, setLinkCustomerError] = useState('')
  const [linkCustomerSuccess, setLinkCustomerSuccess] = useState('')
  const [customersLoading, setCustomersLoading] = useState(true)
  const [customersError, setCustomersError] = useState('')
  const [replyBody, setReplyBody] = useState('')
  const [replySubject, setReplySubject] = useState('')
  const [replyTemplateKey, setReplyTemplateKey] = useState('')
  const [replyWhatsappCategory, setReplyWhatsappCategory] = useState('utility')
  const [replySending, setReplySending] = useState(false)
  const [replyError, setReplyError] = useState('')
  const [replySuccess, setReplySuccess] = useState('')

  const [customers, setCustomers] = useState([])
  const [gmailConnection, setGmailConnection] = useState(null)
  const [composeOpen, setComposeOpen] = useState(false)
  const [composeCustomerId, setComposeCustomerId] = useState('')
  const [composeSubject, setComposeSubject] = useState('')
  const [composeBody, setComposeBody] = useState('')
  const [composeLoading, setComposeLoading] = useState(false)
  const [composeSending, setComposeSending] = useState(false)
  const [composeError, setComposeError] = useState('')
  const [composeSuccess, setComposeSuccess] = useState('')

  const loadPending = useCallback(async () => {
    if (!isOwner) return
    setPendingLoading(true)
    setPendingError('')
    try {
      const result = await getPendingConversations({ page: 1, limit: 20 })
      setPending(result?.conversations || [])
    } catch (error) {
      setPendingError(error.message || 'Unable to load pending messages.')
      setPending([])
    } finally {
      setPendingLoading(false)
    }
  }, [isOwner])

  const loadConversations = useCallback(async () => {
    setConversationLoading(true)
    setConversationError('')

    try {
      const filters = {
        classification: 'business',
        page: 1,
        limit: 20,
      }

      if (channelFilter !== 'all') {
        filters.channel = channelFilter
      }

      const result = await getConversations(filters)
      setConversations(result?.conversations || [])
    } catch (error) {
      setConversationError(
        error.status === 403
          ? 'Your account does not have permission to view tracked conversations.'
          : error.message || 'Unable to load tracked conversations.',
      )
      setConversations([])
    } finally {
      setConversationLoading(false)
    }
  }, [channelFilter])

  useEffect(() => {
    void Promise.resolve().then(loadPending)
  }, [loadPending])

  useEffect(() => {
    void Promise.resolve().then(loadConversations)
  }, [loadConversations])

  useEffect(() => {
    if (!isOwner) return undefined

    let active = true
    async function loadEmailComposerData() {
      setComposeLoading(true)
      setCustomersLoading(true)

      void getCustomers()
        .then((result) => {
          if (!active) return
          setCustomers(
            Array.isArray(result) ? result : result?.customers || [],
          )
          setCustomersError('')
        })
        .catch((error) => {
          if (!active) return
          setCustomers([])
          setCustomersError(
            error.message || 'Unable to load customers for linking.',
          )
        })
        .finally(() => {
          if (active) setCustomersLoading(false)
        })

      try {
        const connection = await getBusinessGmailConnection()
        if (active) setGmailConnection(connection || null)
      } catch (error) {
        if (active) {
          setGmailConnection(null)
          setComposeError(
            error.message || 'Unable to load email composition details.',
          )
        }
      } finally {
        if (active) setComposeLoading(false)
      }
    }

    void loadEmailComposerData()
    return () => { active = false }
  }, [isOwner])

  async function openPending(id) {
    setSelectedPending(id)
    setPendingDetail(null)
    setConfirmExclude(false)
    setDetailLoading(true)
    setPendingError('')
    try {
      setPendingDetail(await getPendingConversation(id))
    } catch (error) {
      setPendingError(error.message || 'Unable to open this conversation.')
    } finally {
      setDetailLoading(false)
    }
  }

  async function classifySelected(classification) {
    if (!selectedPending || classifying) return
    setClassifying(true)
    setPendingError('')
    try {
      await classifyConversation(selectedPending, classification)
      setSelectedPending(null)
      setPendingDetail(null)
      setConfirmExclude(false)
      await Promise.all([loadPending(), loadConversations()])
    } catch (error) {
      setPendingError(error.message || 'Unable to update classification.')
    } finally {
      setClassifying(false)
    }
  }

  async function openTracked(id) {
    setSelectedConversation(id)
    setConversationDetail(null)
    setConversationDetailLoading(true)
    setConversationError('')
    setLinkCustomerId('')
    setLinkCustomerSearch('')
    setLinkCustomerError('')
    setLinkCustomerSuccess('')

    try {
      const detail = await getConversation(id)
      setConversationDetail(detail)

      const conversation = detail?.conversation
      if (conversation?.customer_id) {
        setLinkCustomerId(String(conversation.customer_id))
      } else {
        const sender = String(conversation?.contact_identifier || '')
          .trim()
          .toLowerCase()

        const match = customers.find(
          (customer) =>
            String(customer.email || '').trim().toLowerCase() === sender,
        )

        if (match) {
          setLinkCustomerId(String(match.id))
          setLinkCustomerSearch(match.name || match.email || '')
        }
      }
    } catch (error) {
      setConversationError(error.message || 'Unable to open this conversation.')
    } finally {
      setConversationDetailLoading(false)
    }
  }

  async function handleLinkCustomer() {
    if (!isOwner || !selectedConversation || linkingCustomer) return

    const customer = customers.find(
      (item) => String(item.id) === String(linkCustomerId),
    )

    if (!customer) {
      setLinkCustomerError('Choose a customer before linking this conversation.')
      return
    }

    setLinkingCustomer(true)
    setLinkCustomerError('')
    setLinkCustomerSuccess('')

    try {
      await classifyConversation(
        selectedConversation,
        'business',
        customer.id,
      )

      const [detail] = await Promise.all([
        getConversation(selectedConversation),
        loadConversations(),
      ])

      setConversationDetail(detail)
      setLinkCustomerSuccess(
        `Conversation linked to ${customer.name || customer.email || 'the selected customer'}.`,
      )
      setLinkCustomerId('')
      setLinkCustomerSearch('')
    } catch (error) {
      setLinkCustomerError(
        error.message || 'Unable to link this conversation to the selected customer.',
      )
    } finally {
      setLinkingCustomer(false)
    }
  }

  async function submitConversationReply(event) {
    event.preventDefault()

    if (!selectedConversation || !conversationDetail || replySending) return

    const channel = String(
      conversationDetail.conversation?.channel || '',
    ).toLowerCase()

    setReplyError('')
    setReplySuccess('')
    setReplySending(true)

    try {
      const preparedReply = buildConversationReplyPayload({
        channel,
        body: replyBody,
        subject: replySubject,
        templateKey: replyTemplateKey,
        whatsappCategory: replyWhatsappCategory,
      })

      if (preparedReply.error) {
        setReplyError(preparedReply.error)
        return
      }

      const payload = preparedReply.payload

      await sendConversationReply(selectedConversation, payload)

      setReplyBody('')
      setReplySubject('')
      setReplyTemplateKey('')
      setReplyWhatsappCategory('utility')
      setReplySuccess('Your reply has been added to the delivery queue.')

      const [detail] = await Promise.all([
        getConversation(selectedConversation),
        loadConversations(),
      ])
      setConversationDetail(detail)
    } catch (error) {
      setReplyError(
        error.status === 403
          ? 'You do not have permission to reply to this conversation.'
          : error.message || 'Unable to queue your reply. Please try again.',
      )
    } finally {
      setReplySending(false)
    }
  }

  async function submitComposedEmail(event) {
    event.preventDefault()
    if (composeSending) return

    const customer = customers.find(
      (item) => String(item.id) === String(composeCustomerId),
    )
    if (!customer?.email) {
      setComposeError('Choose a customer with an email address.')
      return
    }

    setComposeSending(true)
    setComposeError('')
    setComposeSuccess('')
    try {
      await composeBusinessEmail({
        customerId: customer.id,
        subject: composeSubject.trim(),
        body: composeBody.trim(),
        idempotencyKey: globalThis.crypto?.randomUUID?.() || `email-${Date.now()}`,
      })
      setComposeSuccess(`Email queued for ${customer.name || customer.email}.`)
      setComposeOpen(false)
      setComposeCustomerId('')
      setComposeSubject('')
      setComposeBody('')
      await loadConversations()
    } catch (error) {
      setComposeError(error.message || 'Unable to send this email.')
    } finally {
      setComposeSending(false)
    }
  }

  return (
    <div className="space-y-6">
      {isOwner && (
        <section className="overflow-hidden rounded-2xl border border-inkberry/10 bg-white">
          <header className="flex flex-wrap items-center justify-between gap-3 border-b border-inkberry/10 p-4 sm:p-5">
            <div>
              <h2 className="font-semibold text-inkberry">Messages to review</h2>
              <p className="mt-1 text-sm text-inkberry/55">
                Review new email, WhatsApp and SMS messages before adding them to business records.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-700">
                {pending.length} to review
              </span>
              <button type="button" onClick={() => void loadPending()}
                className="rounded-lg border border-inkberry/15 px-3 py-2 text-sm font-semibold text-inkberry">
                Refresh
              </button>
            </div>
          </header>

          <div className="px-4 sm:px-5">
            <ErrorMessage>{pendingError}</ErrorMessage>
          </div>

          {pendingLoading ? (
            <p className="p-6 text-sm text-inkberry/55">Loading messages to review…</p>
          ) : pending.length === 0 ? (
            <p className="p-6 text-center text-sm text-inkberry/55">
              No messages to review.
            </p>
          ) : (
            <div className="grid min-w-0 lg:grid-cols-2">
              <div className="divide-y divide-inkberry/5 lg:border-r lg:border-inkberry/10">
                {pending.map((item) => (
                  <button key={item.id} type="button"
                    onClick={() => void openPending(item.id)}
                    className={`block w-full min-w-0 p-4 text-left hover:bg-warm-ivory/60 ${
                      selectedPending === item.id ? 'bg-peach-sand/30' : ''
                    }`}>
                    <div className="flex justify-between gap-3">
                      <span className="truncate text-sm font-semibold text-inkberry">
                        {contactName(item)}
                      </span>
                      <span className="shrink-0 text-xs text-inkberry/45">
                        {item.pending_count} message(s)
                      </span>
                    </div>
                    <p className="mt-1 truncate text-sm text-inkberry/60">
                      {item.latest_message_preview || 'Incoming message'}
                    </p>
                    <p className="mt-2 text-xs text-inkberry/40">
                      {(item.channel || 'Channel').toUpperCase()} · {formatDate(item.latest_received_at)}
                    </p>
                  </button>
                ))}
              </div>

              <div className="min-w-0 p-4 sm:p-5">
                {!selectedPending ? (
                  <p className="py-8 text-center text-sm text-inkberry/50">
                    Select a conversation to review its messages.
                  </p>
                ) : detailLoading ? (
                  <p className="py-8 text-center text-sm text-inkberry/50">
                    Loading conversation…
                  </p>
                ) : pendingDetail ? (
                  <>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="font-semibold text-inkberry">
                          {contactName(pendingDetail.conversation)}
                        </h3>
                        <p className="mt-1 break-all text-xs text-inkberry/50">
                          {pendingDetail.conversation?.contact_identifier}
                        </p>
                      </div>
                      <button type="button"
                        onClick={() => { setSelectedPending(null); setPendingDetail(null) }}
                        className="text-sm font-semibold text-inkberry/55">
                        Close
                      </button>
                    </div>

                    <div className="mt-4 min-w-0 max-w-full max-h-80 space-y-3 overflow-x-hidden overflow-y-auto rounded-xl bg-warm-ivory p-3">
                      {(pendingDetail.messages || []).map((message) => (
                        <article key={message.id} className="box-border w-full min-w-0 max-w-full rounded-xl bg-white p-3">
                          <p className="min-w-0 whitespace-pre-wrap break-words text-sm leading-6 text-inkberry [overflow-wrap:anywhere]">
                            {message.body || `[${message.message_type || 'Message'}]`}
                          </p>
                          <p className="mt-2 text-right text-xs text-inkberry/40">
                            {formatDate(message.received_at)}
                          </p>
                        </article>
                      ))}
                    </div>

                    <div className="mt-4 rounded-xl border border-inkberry/10 p-3">
                      <p className="text-sm font-semibold text-inkberry">Classify conversation</p>
                      <p className="mt-1 text-xs leading-5 text-inkberry/55">
                        Approving moves messages into tracked conversations. Excluding deletes their pending content.
                      </p>

                      {confirmExclude ? (
                        <div className="mt-3 rounded-lg bg-red-50 p-3">
                          <p className="text-sm font-semibold text-red-800">
                            Permanently delete these pending messages?
                          </p>
                          <div className="mt-3 flex flex-wrap gap-2">
                            <button type="button" disabled={classifying}
                              onClick={() => void classifySelected('excluded')}
                              className="rounded-lg bg-red-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">
                              {classifying ? 'Saving…' : 'Confirm exclusion'}
                            </button>
                            <button type="button" disabled={classifying}
                              onClick={() => setConfirmExclude(false)}
                              className="rounded-lg border border-inkberry/15 px-3 py-2 text-sm font-semibold text-inkberry">
                              Keep for review
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                          <button type="button" disabled={classifying}
                            onClick={() => void classifySelected('business')}
                            className="rounded-lg bg-inkberry px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">
                            {classifying ? 'Saving…' : 'Approve as business'}
                          </button>
                          <button type="button" disabled={classifying}
                            onClick={() => setConfirmExclude(true)}
                            className="rounded-lg border border-red-200 px-4 py-2.5 text-sm font-semibold text-red-700">
                            Exclude and delete
                          </button>
                        </div>
                      )}
                    </div>
                  </>
                ) : (
                  <p className="py-8 text-center text-sm text-inkberry/50">
                    Unable to display this conversation.
                  </p>
                )}
              </div>
            </div>
          )}
        </section>
      )}

      <section className="overflow-hidden rounded-2xl border border-inkberry/10 bg-white">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-inkberry/10 p-4 sm:p-5">
          <div>
            <h2 className="font-semibold text-inkberry">Tracked conversations</h2>
            <p className="mt-1 text-sm text-inkberry/55">
              Business conversations approved for customer communication records.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {isOwner && gmailConnection?.connected && (
              <button type="button"
                onClick={() => { setComposeOpen((value) => !value); setComposeError('') }}
                className="rounded-lg bg-inkberry px-4 py-2 text-sm font-semibold text-white">
                {composeOpen ? 'Close composer' : 'Compose email'}
              </button>
            )}
            <button type="button" onClick={() => void loadConversations()}
              className="rounded-lg border border-inkberry/15 px-3 py-2 text-sm font-semibold text-inkberry">
              Refresh
            </button>
          </div>
        </header>

        {isOwner && gmailConnection?.connected && composeOpen && (
          <form onSubmit={submitComposedEmail}
            className="space-y-4 border-b border-inkberry/10 bg-inkberry/[0.02] p-4 sm:p-5">
            <div>
              <h3 className="font-semibold text-inkberry">New email</h3>
              <p className="mt-1 text-sm text-inkberry/55">
                Sending from {gmailConnection.email || 'your connected Gmail mailbox'}.
              </p>
            </div>

            <div>
              <label htmlFor="compose-email-customer"
                className="mb-1 block text-sm font-medium text-inkberry">Customer</label>
              <select id="compose-email-customer" required value={composeCustomerId}
                onChange={(event) => setComposeCustomerId(event.target.value)}
                disabled={composeLoading || composeSending}
                className="w-full rounded-xl border border-inkberry/15 bg-white px-3 py-3 text-sm text-inkberry">
                <option value="">Choose a customer</option>
                {customers.filter((customer) => customer.email).map((customer) => (
                  <option key={customer.id} value={customer.id}>
                    {customer.name ? `${customer.name} — ${customer.email}` : customer.email}
                  </option>
                ))}
              </select>
              {composeLoading && <p className="mt-1 text-xs text-inkberry/55">Loading customers…</p>}
              {!composeLoading && customers.filter((customer) => customer.email).length === 0 && (
                <p className="mt-1 text-xs text-inkberry/55">
                  No customers with email addresses were found. Add an email address to a customer record first.
                </p>
              )}
            </div>

            <div>
              <label htmlFor="compose-email-subject"
                className="mb-1 block text-sm font-medium text-inkberry">Subject</label>
              <input id="compose-email-subject" required maxLength={255}
                value={composeSubject}
                onChange={(event) => setComposeSubject(event.target.value)}
                disabled={composeSending}
                className="w-full rounded-xl border border-inkberry/15 bg-white px-3 py-3 text-sm text-inkberry"
                placeholder="Email subject" />
            </div>

            <div>
              <label htmlFor="compose-email-body"
                className="mb-1 block text-sm font-medium text-inkberry">Message</label>
              <textarea id="compose-email-body" required rows={5} maxLength={5000}
                value={composeBody}
                onChange={(event) => setComposeBody(event.target.value)}
                disabled={composeSending}
                className="w-full rounded-xl border border-inkberry/15 bg-white px-3 py-3 text-sm text-inkberry"
                placeholder="Write your email…" />
            </div>

            <ErrorMessage>{composeError}</ErrorMessage>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <button type="button" onClick={() => setComposeOpen(false)}
                disabled={composeSending}
                className="rounded-lg border border-inkberry/15 px-4 py-2 text-sm font-semibold text-inkberry">
                Cancel
              </button>
              <button type="submit"
                disabled={composeSending || composeLoading || !customers.some((customer) => customer.email)}
                className="rounded-lg bg-inkberry px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50">
                {composeSending ? 'Sending…' : 'Send email'}
              </button>
            </div>
          </form>
        )}
        {composeSuccess && (
          <p role="status" className="border-b border-inkberry/10 px-4 py-3 text-sm text-green-700">
            {composeSuccess}
          </p>
        )}

        <div className="flex flex-wrap gap-2 border-b border-inkberry/10 p-4">
          {[
            { value: 'all', label: 'All' },
            { value: 'email', label: 'Email' },
            { value: 'whatsapp', label: 'WhatsApp' },
            { value: 'sms', label: 'SMS' },
          ].map((filter) => (
            <button
              key={filter.value}
              type="button"
              onClick={() => setChannelFilter(filter.value)}
              aria-pressed={channelFilter === filter.value}
              className={`rounded-lg px-4 py-2 text-sm font-semibold transition ${
                channelFilter === filter.value
                  ? 'bg-inkberry text-white'
                  : 'border border-inkberry/15 text-inkberry hover:bg-warm-ivory'
              }`}
            >
              {filter.label}
            </button>
          ))}
        </div>

        <div className="px-4 sm:px-5">
          <ErrorMessage>{conversationError}</ErrorMessage>
        </div>

        {conversationLoading ? (
          <p className="p-6 text-sm text-inkberry/55">Loading tracked conversations…</p>
        ) : conversations.length === 0 ? (
          <p className="p-6 text-center text-sm text-inkberry/55">
            No approved business conversations have been recorded yet.
          </p>
        ) : (
          <div className="grid min-w-0 lg:grid-cols-2">
            <div className="divide-y divide-inkberry/5 lg:border-r lg:border-inkberry/10">
              {conversations.map((item) => (
                <button key={item.id} type="button"
                  onClick={() => void openTracked(item.id)}
                  className={`block w-full min-w-0 p-4 text-left hover:bg-warm-ivory/60 ${
                    selectedConversation === item.id ? 'bg-peach-sand/30' : ''
                  }`}>
                  <div className="flex items-start justify-between gap-3">
                    <span className="truncate text-sm font-semibold text-inkberry">
                      {contactName(item)}
                    </span>
                    <span className="shrink-0 rounded-full bg-green-50 px-2.5 py-1 text-xs font-semibold text-green-700">
                      {item.conversation_status || 'open'}
                    </span>
                  </div>
                  <p className="mt-1 truncate text-sm text-inkberry/60">
                    {item.last_message_preview || 'No message preview'}
                  </p>
                  <p className="mt-2 text-xs text-inkberry/40">
                    {item.channel || 'Channel'} · {item.message_count ?? 0} messages · {formatDate(item.last_message_at || item.updated_at)}
                  </p>
                </button>
              ))}
            </div>

            <div className="min-w-0 p-4 sm:p-5">
              {!selectedConversation ? (
                <p className="py-8 text-center text-sm text-inkberry/50">
                  Select a tracked conversation to view its history.
                </p>
              ) : conversationDetailLoading ? (
                <p className="py-8 text-center text-sm text-inkberry/50">
                  Loading conversation history…
                </p>
              ) : conversationDetail ? (
                <>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="font-semibold text-inkberry">
                        {contactName(conversationDetail.conversation)}
                      </h3>
                      <p className="mt-1 break-all text-xs text-inkberry/50">
                        {conversationDetail.conversation?.contact_identifier}
                      </p>
                    </div>
                    <button type="button"
                      onClick={() => {
                        setSelectedConversation(null)
                        setConversationDetail(null)
                        setLinkCustomerId('')
                        setLinkCustomerSearch('')
                        setLinkCustomerError('')
                        setLinkCustomerSuccess('')
                      }}
                      className="text-sm font-semibold text-inkberry/55">
                      Close
                    </button>
                  </div>

                  {isOwner && (
                    <section className="mt-4 space-y-3 rounded-xl border border-inkberry/10 bg-white p-4">
                      {conversationDetail.conversation?.customer_id ? (
                        <div>
                          <h4 className="text-sm font-semibold text-inkberry">
                            Customer linked
                          </h4>
                          <p className="mt-1 text-sm text-inkberry/60">
                            {(() => {
                              const linked = customers.find(
                                (item) =>
                                  String(item.id) ===
                                  String(conversationDetail.conversation.customer_id),
                              )
                              return linked
                                ? `${linked.name || 'Customer'}${linked.email ? ` — ${linked.email}` : ''}`
                                : `Customer #${conversationDetail.conversation.customer_id}`
                            })()}
                          </p>
                        </div>
                      ) : (
                        <>
                          <div>
                            <h4 className="text-sm font-semibold text-inkberry">
                              Link this conversation to a customer
                            </h4>
                            <p className="mt-1 text-xs leading-5 text-inkberry/55">
                              Choose the customer who sent this email. Linking does not grant communication consent.
                            </p>
                          </div>

                          <label className="block">
                            <span className="mb-1 block text-xs font-semibold text-inkberry/65">
                              Search customers
                            </span>
                            <input
                              type="search"
                              value={linkCustomerSearch}
                              onChange={(event) => {
                                setLinkCustomerSearch(event.target.value)
                                setLinkCustomerId('')
                                setLinkCustomerError('')
                              }}
                              placeholder="Search by name, email or phone"
                              className="w-full rounded-lg border border-inkberry/15 px-3 py-2.5 text-sm text-inkberry outline-none focus:border-inkberry"
                            />
                          </label>

                          <label className="block">
                            <span className="mb-1 block text-xs font-semibold text-inkberry/65">
                              Select customer
                            </span>
                            <select
                              value={linkCustomerId}
                              onChange={(event) => {
                                setLinkCustomerId(event.target.value)
                                setLinkCustomerError('')
                              }}
                              disabled={customersLoading || linkingCustomer}
                              className="w-full rounded-lg border border-inkberry/15 bg-white px-3 py-2.5 text-sm text-inkberry disabled:opacity-60"
                            >
                              <option value="">Choose a customer</option>
                              {customers
                                .filter((customer) => {
                                  const term = linkCustomerSearch.trim().toLowerCase()
                                  if (!term) return true
                                  return [customer.name, customer.email, customer.phone]
                                    .some((value) => value?.toLowerCase().includes(term))
                                })
                                .map((customer) => (
                                  <option key={customer.id} value={customer.id}>
                                    {customer.name || 'Unnamed customer'}
                                    {customer.email ? ` — ${customer.email}` : ''}
                                  </option>
                                ))}
                            </select>
                          </label>

                          {customersLoading && (
                            <p className="text-xs text-inkberry/55">
                              Loading customers…
                            </p>
                          )}

                          {customersError && (
                            <p role="alert" className="text-sm text-red-700">
                              {customersError}
                            </p>
                          )}

                          {!customersLoading && !customersError && customers.length === 0 && (
                            <p className="text-xs leading-5 text-inkberry/55">
                              No customers are available yet. Add the sender as a customer first.
                            </p>
                          )}

                          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                            <p className="text-xs leading-5 text-inkberry/50">
                              The selected customer must belong to this business.
                            </p>
                            <button
                              type="button"
                              onClick={() => void handleLinkCustomer()}
                              disabled={!linkCustomerId || linkingCustomer || customersLoading}
                              className="min-h-10 rounded-lg bg-inkberry px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              {linkingCustomer ? 'Linking…' : 'Link customer'}
                            </button>
                          </div>
                        </>
                      )}

                      {linkCustomerError && (
                        <p role="alert" className="text-sm text-red-700">
                          {linkCustomerError}
                        </p>
                      )}
                      {linkCustomerSuccess && (
                        <p role="status" className="text-sm text-green-700">
                          {linkCustomerSuccess}
                        </p>
                      )}
                    </section>
                  )}

                  <div className="mt-4 min-w-0 max-w-full max-h-96 space-y-3 overflow-x-hidden overflow-y-auto rounded-xl bg-warm-ivory p-3">
                    {sortConversationMessages(conversationDetail.messages || []).map((message) => (
                      <article key={message.id}
                        className={`box-border min-w-0 w-fit max-w-[calc(100%-1rem)] sm:max-w-[calc(100%-2.5rem)] rounded-xl border border-inkberry/10 bg-white p-3 ${
                          message.direction === 'outbound' ? 'ml-auto' : 'mr-auto'
                        }`}>
                        <div className="flex flex-wrap justify-between gap-2">
                          <span className="min-w-0 max-w-full break-all text-xs font-semibold uppercase text-inkberry/50">
                            {message.direction === 'outbound' ? 'You' : contactName(conversationDetail.conversation)} · {messageStatusLabel(message.delivery_status)}
                          </span>
                          <span className="text-xs text-inkberry/40">
                            {formatDate(conversationMessageTime(message))}
                          </span>
                        </div>
                        <p className="mt-2 block min-w-0 whitespace-pre-wrap break-words text-sm leading-6 text-inkberry [overflow-wrap:anywhere]">
                          {message.body || `[${message.message_type || 'Message'}]`}
                        </p>
                      </article>
                    ))}
                    {(conversationDetail.messages || []).length === 0 && (
                      <p className="py-6 text-center text-sm text-inkberry/50">
                        No messages in this conversation.
                      </p>
                    )}
                  </div>

                  <form onSubmit={submitConversationReply}
                    className="mt-4 space-y-3 rounded-xl border border-inkberry/10 p-4">
                    {(() => {
                      const channel = String(
                        conversationDetail.conversation?.channel || '',
                      ).toLowerCase()
                      const isOpen = ['open', 'pending'].includes(
                        conversationDetail.conversation?.conversation_status,
                      )
                      const supported = ['email', 'sms', 'whatsapp'].includes(channel)

                      if (!supported) {
                        return (
                          <p className="text-sm text-inkberry/55">
                            Replies are not supported for this channel.
                          </p>
                        )
                      }

                      if (!isOpen) {
                        return (
                          <p className="text-sm text-inkberry/55">
                            This conversation is resolved and cannot receive replies.
                          </p>
                        )
                      }

                      return (
                        <>
                          <div>
                            <h4 className="text-sm font-semibold text-inkberry">
                              Reply to customer
                            </h4>
                            <p className="mt-1 text-xs text-inkberry/55">
                              {channel.toUpperCase()} · {conversationDetail.conversation?.contact_identifier}
                            </p>
                          </div>

                          {channel === 'email' && (
                            <label className="block">
                              <span className="mb-1 block text-xs font-semibold text-inkberry/65">
                                Email subject
                              </span>
                              <input
                                type="text"
                                required
                                maxLength={250}
                                value={replySubject}
                                onChange={(event) => setReplySubject(event.target.value)}
                                placeholder="Enter email subject"
                                className="w-full rounded-lg border border-inkberry/15 px-3 py-2.5 text-sm text-inkberry outline-none focus:border-inkberry"
                              />
                            </label>
                          )}

                          {channel === 'whatsapp' && (
                            <>
                              <label className="block">
                                <span className="mb-1 block text-xs font-semibold text-inkberry/65">
                                  WhatsApp template category
                                </span>
                                <select
                                  required
                                  value={replyWhatsappCategory}
                                  onChange={(event) => setReplyWhatsappCategory(event.target.value)}
                                  className="w-full rounded-lg border border-inkberry/15 px-3 py-2.5 text-sm text-inkberry outline-none focus:border-inkberry"
                                >
                                  <option value="utility">Utility</option>
                                  <option value="marketing">Marketing</option>
                                  <option value="authentication">Authentication</option>
                                </select>
                              </label>
                              <label className="block">
                                <span className="mb-1 block text-xs font-semibold text-inkberry/65">
                                  Approved WhatsApp template name
                                </span>
                              <input
                                type="text"
                                required
                                maxLength={250}
                                value={replyTemplateKey}
                                onChange={(event) => setReplyTemplateKey(event.target.value)}
                                placeholder="Enter approved template name"
                                className="w-full rounded-lg border border-inkberry/15 px-3 py-2.5 text-sm text-inkberry outline-none focus:border-inkberry"
                              />
                              <span className="mt-1 block text-xs text-inkberry/45">
                                Enter the exact approved template name.
                              </span>
                              </label>
                            </>
                          )}

                          <label className="block">
                            <span className="mb-1 block text-xs font-semibold text-inkberry/65">
                              {channel === 'whatsapp' ? 'Template body values' : 'Message'}
                            </span>
                            <textarea
                              required={channel !== 'whatsapp'}
                              rows={4}
                              maxLength={5000}
                              value={replyBody}
                              onChange={(event) => setReplyBody(event.target.value)}
                              placeholder={channel === 'whatsapp'
                                ? 'Enter one placeholder value per line, in template order. Leave empty if the template has no body placeholders.'
                                : 'Write your reply to the customer…'}
                              className="w-full resize-y rounded-lg border border-inkberry/15 px-3 py-2.5 text-sm leading-6 text-inkberry outline-none focus:border-inkberry"
                            />
                            {channel === 'whatsapp' && (
                              <span className="mt-1 block text-xs leading-5 text-inkberry/45">
                                These values fill the approved template placeholders. They are not a free-text WhatsApp message.
                              </span>
                            )}
                          </label>

                          <ErrorMessage>{replyError}</ErrorMessage>

                          {replySuccess && (
                            <p role="status"
                              className="rounded-xl border border-green-200 bg-green-50 p-3 text-sm text-green-700">
                              {replySuccess}
                            </p>
                          )}

                          <div className="flex justify-end">
                            <button
                              type="submit"
                              disabled={
                                replySending ||
                                (channel !== 'whatsapp' && !replyBody.trim()) ||
                                (channel === 'email' && !replySubject.trim()) ||
                                (channel === 'whatsapp' && !replyTemplateKey.trim())
                              }
                              className="rounded-lg bg-inkberry px-4 py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50">
                              {replySending ? 'Queueing reply…' : 'Send reply'}
                            </button>
                          </div>
                        </>
                      )
                    })()}
                  </form>
                </>
              ) : (
                <p className="py-8 text-center text-sm text-inkberry/50">
                  Unable to display this conversation.
                </p>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  )
}
