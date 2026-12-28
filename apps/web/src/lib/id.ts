/**
 * A random id. `crypto.randomUUID` only exists on https and localhost, and a
 * self-hosted OpenView is also opened from other machines over plain http.
 */
export function randomId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}
