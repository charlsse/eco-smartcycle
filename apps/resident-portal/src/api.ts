let csrf = ''
export async function api<T>(path: string, body?: object, method = 'POST'): Promise<T> {
  const response = await fetch(`/resident-api${path}`, { method: body ? method : 'GET', credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json', ...(body ? {'Content-Type':'application/json','X-CSRF-TOKEN':csrf} : {}) }, ...(body ? {body:JSON.stringify(body)} : {}), signal: AbortSignal.timeout(path === '/otp/request' ? 20000 : 10000) })
  let value: { csrfToken?: string; error?: { message?: string } }
  try { value = await response.json() } catch { throw new Error('Account services are unavailable. Please try again later.') }
  if (!response.ok) throw new Error(value.error?.message || 'Your request could not be completed. Please try again.')
  if (value.csrfToken) csrf = value.csrfToken
  return value as T
}
