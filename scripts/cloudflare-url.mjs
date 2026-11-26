export function quickTunnelOrigin(text) {
  return text.match(/https:\/\/[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.trycloudflare\.com(?=[\s|"'<>]|$)/)?.[0] ?? null
}
