const JWT = /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g

export function redact(text: string, secret?: string): string {
  let out = text
  if (secret && secret.length >= 16) out = out.split(secret).join('[redacted]')
  return out.replace(JWT, '[redacted-token]')
}
