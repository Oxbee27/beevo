import { apiRequest } from '../../../services/api/api-client.js'

export async function getPlatformOverview() {
  const result = await apiRequest('/platform/overview')
  return result.data
}
