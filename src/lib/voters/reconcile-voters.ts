import { EligibleVoter } from "@/lib/types";
import { normalizeEmail, normalizeExternalId, normalizeName } from "@/lib/security/validation";
import { MasterVoterRecord, ParsedVoter } from "@/lib/voters/parse-csv";

export type ReconciliationStatus =
  | "verified"
  | "duplicate_id"
  | "duplicate_email"
  | "unmatched"
  | "name_mismatch"
  | "email_mismatch"
  | "possible_dup_name";

export interface ReconciledVoterRow {
  rowKey: string;
  response: ParsedVoter;
  masterMatch?: MasterVoterRecord;
  status: ReconciliationStatus;
  reasons: string[];
  /** Default selection state: true only for verified rows. */
  selected: boolean;
}

export interface ReconciliationSummary {
  total: number;
  verified: number;
  flagged: number;
  byStatus: Record<ReconciliationStatus, number>;
  usedMasterList: boolean;
}

export interface ReconciliationResult {
  rows: ReconciledVoterRow[];
  summary: ReconciliationSummary;
}

/**
 * Order-independent name matching.
 * - "Lee, Jordan" matches "Jordan Lee"
 * - "Jordan A. Lee" matches "Jordan Lee" (when all tokens of the shorter name appear in the longer name and >= 2 tokens match, or exact single-token match)
 */
export function namesMatch(a?: string | null, b?: string | null): boolean {
  const normA = normalizeName(a);
  const normB = normalizeName(b);
  if (!normA || !normB) return false;
  if (normA === normB) return true;

  const tokensA = normA.split(" ").filter(Boolean);
  const tokensB = normB.split(" ").filter(Boolean);

  const sortedA = [...tokensA].sort().join(" ");
  const sortedB = [...tokensB].sort().join(" ");
  if (sortedA === sortedB) return true;

  const [shorter, longer] =
    tokensA.length <= tokensB.length ? [tokensA, tokensB] : [tokensB, tokensA];
  if (shorter.length >= 2) {
    const longerSet = new Set(longer);
    if (shorter.every((t) => longerSet.has(t))) {
      return true;
    }
  }

  return false;
}

function getMasterByEmail(list: MasterVoterRecord[]): Map<string, MasterVoterRecord> {
  const map = new Map<string, MasterVoterRecord>();
  for (const record of list) {
    const norm = record.normalized_email || (record.email ? normalizeEmail(record.email) : "");
    if (norm && !map.has(norm)) {
      map.set(norm, record);
    }
  }
  return map;
}

function getMasterById(list: MasterVoterRecord[]): Map<string, MasterVoterRecord> {
  const map = new Map<string, MasterVoterRecord>();
  for (const record of list) {
    const normId = normalizeExternalId(record.external_id);
    if (normId && !map.has(normId)) {
      map.set(normId, record);
    }
  }
  return map;
}

function getMasterByName(list: MasterVoterRecord[]): Map<string, MasterVoterRecord[]> {
  const map = new Map<string, MasterVoterRecord[]>();
  for (const record of list) {
    const norm = normalizeName(record.full_name);
    if (!norm) continue;
    const arr = map.get(norm) || [];
    arr.push(record);
    map.set(norm, arr);
  }
  return map;
}

/**
 * Compares parsed Google Form responses against an optional Master List and the existing roster.
 *
 * Rules when Master List is provided:
 * 1. Hard duplicates (same normalized email or same external_id appearing more than once in form
 *    or already present in roster) are always flagged and unchecked by default.
 * 2. If the email matches the Master List -> VERIFIED (granted access), even if name/ID differs slightly
 *    (an informational note is included in `reasons` for transparency).
 * 3. Else if the external_id matches the Master List:
 *    - If Master List has no email AND names match -> VERIFIED.
 *    - If Master List has a different email -> flagged as `email_mismatch` (unchecked).
 *    - If names don't match -> flagged as `name_mismatch` (unchecked).
 * 4. Else -> flagged as `unmatched` (unchecked).
 */
export function reconcileVoters(
  responses: ParsedVoter[],
  options: {
    masterList?: MasterVoterRecord[];
    existingRoster?: EligibleVoter[];
  } = {}
): ReconciliationResult {
  const masterList = options.masterList || [];
  const existingRoster = options.existingRoster || [];
  const usedMasterList = masterList.length > 0;

  // Master list indexes
  const masterByEmail = getMasterByEmail(masterList);
  const masterById = getMasterById(masterList);
  const masterByName = getMasterByName(masterList);

  // Existing roster indexes
  const rosterEmails = new Set<string>();
  const rosterIds = new Map<string, string>(); // normId -> email
  const rosterNames = new Map<string, string[]>(); // normName -> emails
  for (const v of existingRoster) {
    const normE = v.normalized_email || normalizeEmail(v.email);
    rosterEmails.add(normE);
    const normI = normalizeExternalId(v.external_id);
    if (normI) rosterIds.set(normI, v.email);
    const normN = normalizeName(v.full_name);
    if (normN) {
      const list = rosterNames.get(normN) || [];
      list.push(v.email);
      rosterNames.set(normN, list);
    }
  }

  // Within-file occurrence counts
  const emailCounts = new Map<string, number>();
  const idCounts = new Map<string, number>();
  const nameEmails = new Map<string, Set<string>>();

  for (const r of responses) {
    const normE = r.normalized_email || normalizeEmail(r.email);
    emailCounts.set(normE, (emailCounts.get(normE) || 0) + 1);

    const normI = normalizeExternalId(r.external_id);
    if (normI) {
      idCounts.set(normI, (idCounts.get(normI) || 0) + 1);
    }

    const normN = normalizeName(r.full_name);
    if (normN) {
      const set = nameEmails.get(normN) || new Set<string>();
      set.add(normE);
      nameEmails.set(normN, set);
    }
  }

  const byStatus: Record<ReconciliationStatus, number> = {
    verified: 0,
    duplicate_id: 0,
    duplicate_email: 0,
    unmatched: 0,
    name_mismatch: 0,
    email_mismatch: 0,
    possible_dup_name: 0,
  };

  const rows: ReconciledVoterRow[] = responses.map((response, idx) => {
    const normE = response.normalized_email || normalizeEmail(response.email);
    const normI = normalizeExternalId(response.external_id);
    const normN = normalizeName(response.full_name);
    const rowKey = `${idx}:${normE}:${normI}`;

    // Resolve master match if master list is provided
    let masterMatch: MasterVoterRecord | undefined;
    const emailMatch = usedMasterList ? masterByEmail.get(normE) : undefined;
    const idMatch = usedMasterList && normI ? masterById.get(normI) : undefined;
    if (emailMatch) {
      masterMatch = emailMatch;
    } else if (idMatch) {
      masterMatch = idMatch;
    } else if (usedMasterList && normN) {
      const nameCandidates = masterByName.get(normN);
      if (nameCandidates && nameCandidates.length === 1) {
        masterMatch = nameCandidates[0];
      }
    }

    let status: ReconciliationStatus = "verified";
    const reasons: string[] = [];

    // 1. Check duplicate email (roster or within file)
    const isDuplicateEmailInRoster = rosterEmails.has(normE);
    const isDuplicateEmailInFile = (emailCounts.get(normE) || 0) > 1;

    // 2. Check duplicate ID (roster or within file)
    const existingEmailForId = normI ? rosterIds.get(normI) : undefined;
    const isDuplicateIdInRoster = Boolean(existingEmailForId);
    const isDuplicateIdInFile = Boolean(normI && (idCounts.get(normI) || 0) > 1);

    if (isDuplicateEmailInRoster) {
      status = "duplicate_email";
      reasons.push("Email (or alias) is already on the election roster");
    } else if (isDuplicateIdInRoster) {
      status = "duplicate_id";
      reasons.push(`ID "${response.external_id}" is already enrolled with ${existingEmailForId}`);
    } else if (isDuplicateIdInFile) {
      status = "duplicate_id";
      reasons.push(`ID "${response.external_id}" appears multiple times in this upload`);
    } else if (isDuplicateEmailInFile) {
      status = "duplicate_email";
      reasons.push("Email (or alias) appears multiple times in this upload");
    } else if (usedMasterList) {
      // 3. Cross-check against Master List
      if (emailMatch) {
        // Explicit rule: if at least the email matches on both files, grant access!
        status = "verified";
        reasons.push("Matched Master List by email");
        if (normI && emailMatch.external_id && normalizeExternalId(emailMatch.external_id) !== normI) {
          reasons.push(`Note: ID differs (Master: ${emailMatch.external_id})`);
        }
        if (normN && emailMatch.full_name && !namesMatch(response.full_name, emailMatch.full_name)) {
          reasons.push(`Note: Name differs (Master: ${emailMatch.full_name})`);
        }
      } else if (idMatch) {
        const masterHasEmail = Boolean(idMatch.email);
        const masterHasName = Boolean(idMatch.full_name);
        const nameOk = !masterHasName || !normN || namesMatch(response.full_name, idMatch.full_name);

        if (!nameOk) {
          status = "name_mismatch";
          reasons.push(
            `ID matched Master List, but name differs (Master: ${idMatch.full_name})`
          );
        } else if (masterHasEmail) {
          status = "email_mismatch";
          reasons.push(
            `ID matched Master List, but email differs (Master: ${idMatch.email})`
          );
        } else if (normN && masterHasName && nameOk) {
          status = "verified";
          reasons.push("Matched Master List by ID and name");
        } else {
          status = "verified";
          reasons.push("Matched Master List by ID");
        }
      } else {
        status = "unmatched";
        reasons.push("No matching email or ID found in Master List");
      }
    } else {
      // No Master List provided — check for possible duplicate names across different emails
      const otherRosterEmails = normN ? rosterNames.get(normN) || [] : [];
      const fileEmailsForName = normN ? nameEmails.get(normN) : undefined;
      if (otherRosterEmails.length > 0) {
        status = "possible_dup_name";
        reasons.push(`Same name already enrolled under ${otherRosterEmails.join(", ")}`);
      } else if (fileEmailsForName && fileEmailsForName.size > 1) {
        status = "possible_dup_name";
        reasons.push("Same name appears with multiple email addresses in this upload");
      } else {
        status = "verified";
        reasons.push("Ready to import");
      }
    }

    byStatus[status]++;

    return {
      rowKey,
      response,
      masterMatch,
      status,
      reasons,
      selected: status === "verified",
    };
  });

  const verified = byStatus.verified;
  const flagged = responses.length - verified;

  return {
    rows,
    summary: {
      total: responses.length,
      verified,
      flagged,
      byStatus,
      usedMasterList,
    },
  };
}
