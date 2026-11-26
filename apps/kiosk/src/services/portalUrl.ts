export function portalSignInUrl(raw: string): string | null {
  try {
    const url = new URL(raw)
    if (url.protocol !== 'https:' || url.username || url.password || url.port || !url.hostname.includes('.') || /^(?:[0-9.]+|\[.*\])$/.test(url.hostname) || /\.(?:localhost|local|internal)$/.test(url.hostname)) return null
    return new URL('/login', url.origin).href
  } catch { return null }
}

/** Resolve the active launcher origin at runtime, never from an old frontend build. */
export async function currentPortalSignInUrl(signal: AbortSignal): Promise<string> {
  const response = await fetch('/portal-entry', { cache: 'no-store', credentials: 'same-origin', signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]) })
  if (!response.ok) throw Error('Portal unavailable')
  const data = await response.json() as { url?: unknown }
  const url = typeof data.url === 'string' ? portalSignInUrl(data.url) : null
  if (!url || url !== data.url) throw Error('Invalid portal entry')
  return url
}
