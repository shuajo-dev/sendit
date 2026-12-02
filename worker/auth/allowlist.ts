/** True when the email is verified by Google and appears in the comma-separated allowlist. */
export function isAllowed(email: string, emailVerified: boolean, allowed: string): boolean {
  if (!emailVerified) return false;
  const wanted = email.trim().toLowerCase();
  if (!wanted) return false;
  return allowed
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .some((e) => e !== "" && e === wanted);
}
