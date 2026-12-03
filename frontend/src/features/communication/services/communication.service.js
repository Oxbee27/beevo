import { apiRequest } from '../../../services/api/api-client.js'

export async function getCommunicationChannels() {
  const result = await apiRequest('/communications/channels')
  return result.data
}

export async function getCommunicationsOverview() {
  const result = await apiRequest('/communications/overview')
  return result.data
}

export async function getCommunicationMessages(filters = {}) {
  const params = new URLSearchParams()

  Object.entries(filters).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      params.set(key, String(value))
    }
  })

  const query = params.toString()
  const result = await apiRequest(
    `/communications/messages${query ? `?${query}` : ''}`,
  )

  return {
    messages: result.data || [],
    pagination: result.pagination || {
      page: 1,
      limit: 20,
      total: 0,
      totalPages: 0,
    },
  }
}

export async function getCommunicationMessage(id) {
  const result = await apiRequest(`/communications/messages/${id}`)
  return result.data
}

export async function cancelCommunicationMessage(id) {
  const result = await apiRequest(
    `/communications/messages/${id}/cancel`,
    { method: 'PATCH' },
  )
  return result.data
}

export async function retryCommunicationMessage(id) {
  const result = await apiRequest(
    `/communications/messages/${id}/retry`,
    { method: 'POST' },
  )
  return result.data
}

function conversationQuery(filters = {}) {
  const params = new URLSearchParams()
  Object.entries(filters).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      params.set(key, String(value))
    }
  })
  const query = params.toString()
  return query ? `?${query}` : ''
}

export async function getPendingConversations(filters = {}) {
  const result = await apiRequest(`/conversations/inbox${conversationQuery(filters)}`)
  return result.data
}

export async function getPendingConversation(id) {
  const result = await apiRequest(`/conversations/inbox/${id}`)
  return result.data
}

export async function classifyConversation(id, classification, customerId) {
  const payload = { classification }

  if (customerId !== undefined && customerId !== null) {
    payload.customerId = customerId
  }

  const result = await apiRequest(`/conversations/${id}/classification`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  })
  return result.data
}

export async function getConversations(filters = {}) {
  const result = await apiRequest(`/conversations${conversationQuery(filters)}`)
  return result.data
}

export async function getConversation(id) {
  const result = await apiRequest(`/conversations/${id}`)
  return result.data
}

export async function sendConversationReply(id, payload) {
  const result = await apiRequest(`/conversations/${id}/replies`, {
    method: 'POST',
    body: JSON.stringify(payload),
  })
  return result.data
}

export function getBusinessCommunicationSettings() {
  return apiRequest('/communications/business-settings')
}

export function updateBusinessCommunicationSettings(settings) {
  return apiRequest('/communications/business-settings', {
    method: 'PATCH',
    body: JSON.stringify(settings),
  })
}

export async function getBusinessEmailDomain() {
  const result = await apiRequest('/communications/email-domain')
  return result.data
}

export async function createBusinessEmailDomain() {
  return apiRequest('/communications/email-domain', { method: 'POST' })
}

export async function verifyBusinessEmailDomain() {
  return apiRequest('/communications/email-domain/verify', { method: 'POST' })
}


export async function getBusinessGmailConnection() {
  const result = await apiRequest('/communications/gmail-connection')
  return result.data
}

export async function createBusinessGmailAuthorization() {
  return apiRequest('/communications/gmail-connection', { method: 'POST' })
}

export async function disconnectBusinessGmail() {
  return apiRequest('/communications/gmail-connection', { method: 'DELETE' })
}

export async function getBusinessResendInbox() {
  const result = await apiRequest('/communications/resend-inbox')
  return result.data
}

export async function connectBusinessResendInbox() {
  const result = await apiRequest('/communications/resend-inbox', {
    method: 'POST',
  })
  return result.data
}

export async function getWhatsAppConnectionStatus() {
  const result = await apiRequest('/communications/whatsapp-connection')
  return result.data
}

export async function disconnectWhatsAppConnection() {
  const result = await apiRequest('/communications/whatsapp-connection', {
    method: 'DELETE',
  })
  return result.data
}

export async function createMetaWhatsAppSignupState() {
  const result = await apiRequest(
    '/communications/whatsapp-embedded-signup/state',
    { method: 'POST' },
  )

  return result
}

export async function completeMetaWhatsAppEmbeddedSignup(payload) {
  const result = await apiRequest(
    '/communications/whatsapp-embedded-signup/complete',
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  )

  return result
}

export async function composeBusinessEmail(payload) {
  const result = await apiRequest('/conversations/compose-email', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  })

  return result.data
}
