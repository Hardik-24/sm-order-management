export async function fetchWithVersionCache<T = any>(
  cacheKey: string,
  url: string,
  userId?: string | null
): Promise<T[]> {
  const storageKey = `sm_cat_cache_v1_${userId || 'anon'}_${cacheKey}`
  let cached: { version: string; data: T[] } | null = null

  if (typeof window !== 'undefined') {
    try {
      const raw = localStorage.getItem(storageKey)
      if (raw) {
        const parsed = JSON.parse(raw)
        if (parsed && typeof parsed.version === 'string' && Array.isArray(parsed.data) && parsed.data.length > 0) {
          cached = parsed
        }
      }
    } catch {
      cached = null
    }
  }

  const res = await $fetch.raw<any>(url, {
    query: cached?.version ? { v: cached.version } : undefined
  })

  const body = res._data
  if (body && !Array.isArray(body) && body.unchanged === true && cached) {
    return cached.data
  }

  const list: T[] = Array.isArray(body) ? body : []
  const newVersion = res.headers.get('x-catalog-version') || res.headers.get('X-Catalog-Version')

  if (typeof window !== 'undefined' && newVersion && Array.isArray(list) && list.length > 0) {
    try {
      localStorage.setItem(storageKey, JSON.stringify({ version: newVersion, data: list }))
    } catch {
      // Ignore quota exceeded or private-browsing storage errors
    }
  }

  return list
}
