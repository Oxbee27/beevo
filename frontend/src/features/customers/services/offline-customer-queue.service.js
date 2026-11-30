const DATABASE_NAME = 'beevo-offline'
const DATABASE_VERSION = 1
const STORE_NAME = 'pending_customers'

function openDatabase() {
  return new Promise((resolve, reject) => {
    if (!globalThis.indexedDB) {
      reject(new Error('Offline storage is not supported by this browser.'))
      return
    }

    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION)

    request.onupgradeneeded = () => {
      const database = request.result

      if (!database.objectStoreNames.contains(STORE_NAME)) {
        const store = database.createObjectStore(STORE_NAME, {
          keyPath: 'localId',
        })
        store.createIndex('businessId', 'businessId', { unique: false })
      }
    }

    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(
      new Error('We could not open offline customer storage.')
    )
  })
}

export async function savePendingCustomer({
  businessId,
  data,
  clientRequestId,
}) {
  const database = await openDatabase()
  const localId = globalThis.crypto.randomUUID()

  const record = {
    localId,
    businessId: String(businessId),
    data,
    clientRequestId,
    createdAt: new Date().toISOString(),
  }

  await new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, 'readwrite')
    transaction.objectStore(STORE_NAME).add(record)
    transaction.oncomplete = resolve
    transaction.onerror = () => reject(
      new Error('We could not save this customer for offline syncing.')
    )
    transaction.onabort = () => reject(
      new Error('We could not save this customer for offline syncing.')
    )
  })

  database.close()
  return record
}

export async function getPendingCustomers(businessId) {
  const database = await openDatabase()

  const records = await new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, 'readonly')
    const request = transaction
      .objectStore(STORE_NAME)
      .index('businessId')
      .getAll(String(businessId))

    request.onsuccess = () => resolve(request.result || [])
    request.onerror = () => reject(
      new Error('We could not load pending offline customers.')
    )
  })

  database.close()
  return records
}

export async function removePendingCustomer(localId) {
  const database = await openDatabase()

  await new Promise((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, 'readwrite')
    transaction.objectStore(STORE_NAME).delete(localId)
    transaction.oncomplete = resolve
    transaction.onerror = () => reject(
      new Error('We could not update offline customer storage.')
    )
    transaction.onabort = () => reject(
      new Error('We could not update offline customer storage.')
    )
  })

  database.close()
}

export async function syncPendingCustomers(businessId, createCustomer) {
  const pending = await getPendingCustomers(businessId)
  let synced = 0

  for (const record of pending) {
    try {
      await createCustomer({
        ...record.data,
        clientRequestId: record.clientRequestId,
      })
      await removePendingCustomer(record.localId)
      synced += 1
    } catch (error) {
      if (error.code === 'NETWORK_ERROR') break
      throw error
    }
  }

  return synced
}
