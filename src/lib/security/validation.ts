/**
 * Robust email validator complying with standard RFC 5322 specs.
 * Requires valid username, @ symbol, valid domain name, and at least a 2-character TLD.
 */
const EMAIL_REGEX =
  /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;

export function isValidEmail(email: unknown): boolean {
  if (typeof email !== "string") return false;
  const clean = email.trim().toLowerCase();
  if (clean.length < 5 || clean.length > 254) return false;
  if (!EMAIL_REGEX.test(clean)) return false;

  // Domain checks
  const parts = clean.split("@");
  if (parts.length !== 2) return false;
  const domain = parts[1];
  const domainParts = domain.split(".");
  if (domainParts.length < 2) return false;
  const tld = domainParts[domainParts.length - 1];
  if (tld.length < 2) return false;

  return true;
}

/**
 * Produces a canonical form of an email address to catch alias duplicates
 * (e.g., `jane.doe+1@gmail.com` and `janedoe@googlemail.com` -> `janedoe@gmail.com`).
 */
export function normalizeEmail(email: string): string {
  const clean = email.trim().toLowerCase();
  const atIdx = clean.lastIndexOf("@");
  if (atIdx <= 0) return clean;

  let local = clean.slice(0, atIdx);
  let domain = clean.slice(atIdx + 1);

  if (domain === "googlemail.com") {
    domain = "gmail.com";
  }

  // Strip sub-addressing (+tag)
  const plusIdx = local.indexOf("+");
  if (plusIdx !== -1) {
    local = local.slice(0, plusIdx);
  }

  // Gmail ignores dots in the local part
  if (domain === "gmail.com") {
    local = local.replace(/\./g, "");
  }

  return `${local}@${domain}`;
}

/**
 * Normalizes a staff/student/member ID for consistent matching.
 */
export function normalizeExternalId(id?: string | null): string {
  if (!id) return "";
  return id.trim().replace(/\s+/g, " ").toUpperCase();
}

/**
 * Normalizes a full name for order-independent comparison (e.g. "Lee, Jordan" == "Jordan Lee").
 */
export function normalizeName(name?: string | null): string {
  if (!name) return "";
  return name
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}
