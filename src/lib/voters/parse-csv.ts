import { isValidEmail, normalizeEmail } from "@/lib/security/validation";

export interface ParsedVoter {
  email: string;
  normalized_email: string;
  full_name?: string;
  external_id?: string;
  submitted_at?: string;
}

export interface MasterVoterRecord {
  email?: string;
  normalized_email?: string;
  full_name?: string;
  external_id?: string;
}

const EMAIL_HEADER_REGEX = /\b(e-?mail|mail)\b|email/i;
const FULL_NAME_HEADER_REGEX = /\b(full[\s_-]*name|name|voter|student[\s_-]*name|staff[\s_-]*name|member[\s_-]*name)\b|name/i;
const FIRST_NAME_HEADER_REGEX = /\bfirst[\s_-]*name\b|\bgiven[\s_-]*name\b|\bfname\b/i;
const LAST_NAME_HEADER_REGEX = /\b(last|sur|family)[\s_-]*name\b|\blname\b/i;
const ID_HEADER_REGEX =
  /\b(student|staff|member|employee|matric|matriculation|reg|registration|emp|voter|user|roll|index|identity|id)?[\s_-]*(id|number|no\.?|code)\b|\bmatric\b|\bstaff[\s_-]*id\b|\bstudent[\s_-]*id\b/i;
const TIMESTAMP_HEADER_REGEX = /\b(time\s*stamp|submitted(\s*at)?|created(\s*at)?|date)\b/i;

const TIMESTAMP_VALUE_REGEX =
  /^(?:\d{4}-\d{1,2}-\d{1,2}|\d{1,2}\/\d{1,2}\/\d{2,4})(?:[T\s]+\d{1,2}:\d{2}(?::\d{2})?(?:\s*(?:AM|PM))?(?:\s*(?:GMT|UTC)(?:[+-]\d{1,2}(?::?\d{2})?)?)?)?$|^\d{1,2}:\d{2}(?::\d{2})?(?:\s*(?:AM|PM))?$/i;

function isTimestampValue(value: string): boolean {
  return TIMESTAMP_VALUE_REGEX.test(value.trim());
}

/**
 * Heuristic check for headerless CSVs: identifies whether a cell looks like an ID
 * (e.g. "STU-1042", "2024/1234", "EMP0091", "10042") rather than a human name.
 */
function looksLikeIdValue(value: string): boolean {
  const clean = value.trim();
  if (!clean || clean.length > 40) return false;
  if (isValidEmail(clean) || isTimestampValue(clean)) return false;
  // Contains at least one digit and no more than one whitespace-separated token (or compact ID pattern)
  if (!/\d/.test(clean)) return false;
  if (clean.split(/\s+/).length > 2) return false;
  return /^[A-Za-z0-9][A-Za-z0-9._/\-\s]*$/.test(clean);
}

/**
 * Parses CSV text into rows of trimmed cell strings, respecting RFC 4180 quotes.
 */
export function parseCSVRows(text: string): string[][] {
  const cleanText = text.replace(/^\uFEFF/, "").trim();
  if (!cleanText) return [];

  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = "";
  let inQuotes = false;

  for (let i = 0; i < cleanText.length; i++) {
    const char = cleanText[i];

    if (inQuotes) {
      if (char === '"') {
        if (cleanText[i + 1] === '"') {
          currentField += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        currentField += char;
      }
      continue;
    }

    if (char === '"') {
      inQuotes = true;
    } else if (char === ",") {
      currentRow.push(currentField.trim());
      currentField = "";
    } else if (char === "\r" || char === "\n") {
      if (char === "\r" && cleanText[i + 1] === "\n") {
        i++;
      }
      currentRow.push(currentField.trim());
      if (currentRow.some((cell) => cell.length > 0)) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentField = "";
    } else {
      currentField += char;
    }
  }

  currentRow.push(currentField.trim());
  if (currentRow.some((cell) => cell.length > 0)) {
    rows.push(currentRow);
  }

  return rows;
}

interface DetectedColumns {
  hasHeader: boolean;
  emailIdx: number;
  nameIdx: number;
  firstNameIdx: number;
  lastNameIdx: number;
  idIdx: number;
  timestampIndices: Set<number>;
}

function detectColumns(rows: string[][]): DetectedColumns {
  const firstRow = rows[0] || [];
  const hasEmailInFirstRow = firstRow.some((cell) => isValidEmail(cell));
  const hasIdValueInFirstRow = firstRow.some((cell) => looksLikeIdValue(cell));

  const looksLikeHeader =
    !hasEmailInFirstRow &&
    !hasIdValueInFirstRow &&
    firstRow.some(
      (cell) =>
        EMAIL_HEADER_REGEX.test(cell) ||
        FULL_NAME_HEADER_REGEX.test(cell) ||
        FIRST_NAME_HEADER_REGEX.test(cell) ||
        LAST_NAME_HEADER_REGEX.test(cell) ||
        ID_HEADER_REGEX.test(cell) ||
        TIMESTAMP_HEADER_REGEX.test(cell)
    );

  let emailIdx = -1;
  let nameIdx = -1;
  let firstNameIdx = -1;
  let lastNameIdx = -1;
  let idIdx = -1;
  const timestampIndices = new Set<number>();

  if (looksLikeHeader) {
    firstRow.forEach((rawHeader, idx) => {
      const header = rawHeader.trim();
      if (!header) return;

      if (TIMESTAMP_HEADER_REGEX.test(header)) {
        timestampIndices.add(idx);
      } else if (emailIdx === -1 && EMAIL_HEADER_REGEX.test(header)) {
        emailIdx = idx;
      } else if (firstNameIdx === -1 && FIRST_NAME_HEADER_REGEX.test(header)) {
        firstNameIdx = idx;
      } else if (lastNameIdx === -1 && LAST_NAME_HEADER_REGEX.test(header)) {
        lastNameIdx = idx;
      } else if (idIdx === -1 && ID_HEADER_REGEX.test(header) && !FULL_NAME_HEADER_REGEX.test(header.replace(/\bid\b/i, ""))) {
        idIdx = idx;
      } else if (nameIdx === -1 && FULL_NAME_HEADER_REGEX.test(header)) {
        nameIdx = idx;
      } else if (idIdx === -1 && ID_HEADER_REGEX.test(header)) {
        idIdx = idx;
      }
    });
  }

  return {
    hasHeader: looksLikeHeader,
    emailIdx,
    nameIdx,
    firstNameIdx,
    lastNameIdx,
    idIdx,
    timestampIndices,
  };
}

function extractFieldsFromRow(
  row: string[],
  cols: DetectedColumns
): { email?: string; full_name?: string; external_id?: string; submitted_at?: string } {
  // 1. Resolve email
  let resolvedEmailIdx = cols.emailIdx;
  if (resolvedEmailIdx === -1) {
    resolvedEmailIdx = row.findIndex((cell) => isValidEmail(cell));
  }
  const rawEmail = resolvedEmailIdx !== -1 ? row[resolvedEmailIdx]?.trim() : undefined;
  const email = rawEmail && isValidEmail(rawEmail) ? rawEmail.toLowerCase() : undefined;

  // 2. Resolve timestamp
  let submittedAt: string | undefined;
  for (const tsIdx of cols.timestampIndices) {
    const val = row[tsIdx]?.trim();
    if (val) {
      submittedAt = val;
      break;
    }
  }
  if (!submittedAt && !cols.hasHeader) {
    const tsVal = row.find((cell) => isTimestampValue(cell));
    if (tsVal) submittedAt = tsVal.trim();
  }

  // 3. Resolve external_id
  let resolvedIdIdx = cols.idIdx;
  let externalId: string | undefined;
  if (resolvedIdIdx !== -1) {
    const candidate = row[resolvedIdIdx]?.trim();
    if (candidate) externalId = candidate;
  } else if (!cols.hasHeader) {
    resolvedIdIdx = row.findIndex(
      (cell, idx) =>
        idx !== resolvedEmailIdx &&
        !cols.timestampIndices.has(idx) &&
        looksLikeIdValue(cell)
    );
    if (resolvedIdIdx !== -1) {
      externalId = row[resolvedIdIdx]?.trim();
    }
  }

  // 4. Resolve full_name (handles full_name column, first+last columns, or fallback cell in any order)
  let fullName: string | undefined;
  if (cols.nameIdx !== -1) {
    const candidate = row[cols.nameIdx]?.trim();
    if (candidate) fullName = candidate;
  } else if (cols.firstNameIdx !== -1 || cols.lastNameIdx !== -1) {
    const parts = [
      cols.firstNameIdx !== -1 ? row[cols.firstNameIdx]?.trim() : "",
      cols.lastNameIdx !== -1 ? row[cols.lastNameIdx]?.trim() : "",
    ].filter(Boolean);
    if (parts.length > 0) fullName = parts.join(" ");
  } else {
    for (let col = 0; col < row.length; col++) {
      if (col === resolvedEmailIdx || col === resolvedIdIdx || cols.timestampIndices.has(col)) {
        continue;
      }
      const candidate = row[col]?.trim();
      if (candidate && !isTimestampValue(candidate) && !looksLikeIdValue(candidate) && !isValidEmail(candidate)) {
        fullName = candidate;
        break;
      }
    }
  }

  return {
    email,
    full_name: fullName,
    external_id: externalId,
    submitted_at: submittedAt,
  };
}

/**
 * Parses voter CSV data (including Google Forms exports with a Timestamp column)
 * and extracts email, optional full_name, and optional external_id regardless of column order.
 */
export function parseVoterCSV(text: string): ParsedVoter[] {
  const rows = parseCSVRows(text);
  if (rows.length === 0) return [];

  const cols = detectColumns(rows);
  const startIndex = cols.hasHeader ? 1 : 0;
  const voters: ParsedVoter[] = [];

  for (let i = startIndex; i < rows.length; i++) {
    const row = rows[i];

    // If header explicitly declared an email column, require a valid email in that column
    if (cols.emailIdx !== -1 && !isValidEmail(row[cols.emailIdx])) {
      continue;
    }

    const extracted = extractFieldsFromRow(row, cols);
    if (!extracted.email) continue;

    voters.push({
      email: extracted.email,
      normalized_email: normalizeEmail(extracted.email),
      full_name: extracted.full_name,
      external_id: extracted.external_id,
      submitted_at: extracted.submitted_at,
    });
  }

  return voters;
}

/**
 * Parses an authoritative Master List CSV in ANY column order.
 * Rows are accepted if they contain at least one identifying field (email, external_id, or full_name).
 */
export function parseMasterListCSV(text: string): MasterVoterRecord[] {
  const rows = parseCSVRows(text);
  if (rows.length === 0) return [];

  const cols = detectColumns(rows);
  const startIndex = cols.hasHeader ? 1 : 0;
  const records: MasterVoterRecord[] = [];

  for (let i = startIndex; i < rows.length; i++) {
    const row = rows[i];
    const extracted = extractFieldsFromRow(row, cols);

    if (!extracted.email && !extracted.external_id && !extracted.full_name) {
      continue;
    }

    records.push({
      email: extracted.email,
      normalized_email: extracted.email ? normalizeEmail(extracted.email) : undefined,
      full_name: extracted.full_name,
      external_id: extracted.external_id,
    });
  }

  return records;
}
