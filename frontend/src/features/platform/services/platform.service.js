import { apiRequest } from '../../../services/api/api-client.js'

export async function getPlatformOverview() {
  const result = await apiRequest('/platform/overview')
  return result.data
}

export async function getPlatformFinancialOverview() {
  const result = await apiRequest('/platform/financial-overview')
  return result.data
}

export async function getCommunicationPricing() {
  const result = await apiRequest('/platform/communication-pricing')
  return result.data
}

export async function updateCommunicationPricing(payload) {
  const result = await apiRequest('/platform/communication-pricing', {
    method: 'PUT',
    body: payload,
  })
  return result.data
}
