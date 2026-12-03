import { isValidEmail } from "@/lib/security/validation";

export interface ParsedVoter {
  email: string;
  full_name?: string;
}

const EMAIL_HEADER_REGEX = /\b(e-?mail|mail)\b|email/i;
const NAME_HEADER_REGEX = /name/i;
const TIMESTAMP_HEADER_REGEX = /\b(time\s*stamp|submitted(\s*at)?|created(\s*at)?|date)\b/i;

const TIMESTAMP_VALUE_REGEX =
  /^(?:\d{4}-\d{1,2}-\d{1,2}|\d{1,2}\/\d{1,2}\/\d{2,4})(?:[T\s]+\d{1,2}:\d{2}(?::\d{2})?(?:\s*(?:AM|PM))?(?:\s*(?:GMT|UTC)(?:[+-]\d{1,2}(?::?\d{2})?)?)?)?$|^\d{1,2}:\d{2}(?::\d{2})?(?:\s*(?:AM|PM))?$/i;

function isTimestampValue(value: string): boolean {
  return TIMESTAMP_VALUE_REGEX.test(value.trim());
}

/**
 * Parses CSV text into rows of trimmed cell strings, respecting RFC 4180 quotes.
 */
function parseCSVRows(text: string): string[][] {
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

/**
 * Parses voter CSV data (including Google Forms exports with a Timestamp column)
 * and extracts email and optional full_name regardless of column order.
 */
export function parseVoterCSV(text: string): ParsedVoter[] {
  const rows = parseCSVRows(text);
  if (rows.length === 0) return [];

  const firstRow = rows[0];
  const hasEmailInFirstRow = firstRow.some((cell) => isValidEmail(cell));
  const looksLikeHeader =
    !hasEmailInFirstRow &&
    firstRow.some(
      (cell) =>
        EMAIL_HEADER_REGEX.test(cell) ||
        NAME_HEADER_REGEX.test(cell) ||
        TIMESTAMP_HEADER_REGEX.test(cell)
    );

  let emailIdx = -1;
  let nameIdx = -1;
  const timestampIndices = new Set<number>();

  if (looksLikeHeader) {
    firstRow.forEach((header, idx) => {
      if (TIMESTAMP_HEADER_REGEX.test(header)) {
        timestampIndices.add(idx);
      } else if (emailIdx === -1 && EMAIL_HEADER_REGEX.test(header)) {
        emailIdx = idx;
      } else if (nameIdx === -1 && NAME_HEADER_REGEX.test(header)) {
        nameIdx = idx;
      }
    });
  }

  const startIndex = looksLikeHeader ? 1 : 0;
  const voters: ParsedVoter[] = [];

  for (let i = startIndex; i < rows.length; i++) {
    const row = rows[i];

    let resolvedEmailIdx = emailIdx;
    if (resolvedEmailIdx === -1 || !isValidEmail(row[resolvedEmailIdx])) {
      if (emailIdx !== -1) {
        // Header specified an email column, but this row doesn't have a valid email there.
        continue;
      }
      resolvedEmailIdx = row.findIndex((cell) => isValidEmail(cell));
      if (resolvedEmailIdx === -1) continue;
    }

    const email = row[resolvedEmailIdx].toLowerCase().trim();
    let fullName: string | undefined;

    if (nameIdx !== -1) {
      const candidate = row[nameIdx]?.trim();
      if (candidate) fullName = candidate;
    } else {
      for (let col = 0; col < row.length; col++) {
        if (col === resolvedEmailIdx || timestampIndices.has(col)) continue;
        const candidate = row[col]?.trim();
        if (candidate && !isTimestampValue(candidate)) {
          fullName = candidate;
          break;
        }
      }
    }

    voters.push({
      email,
      full_name: fullName,
    });
  }

  return voters;
}
