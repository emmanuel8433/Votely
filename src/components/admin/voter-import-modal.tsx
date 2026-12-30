"use client";

import React, { useMemo, useState } from "react";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { Alert } from "@/components/ui/notification";
import { EligibleVoter } from "@/lib/types";
import { parseMasterListCSV, parseVoterCSV } from "@/lib/voters/parse-csv";
import {
  ReconciledVoterRow,
  ReconciliationStatus,
  reconcileVoters,
} from "@/lib/voters/reconcile-voters";
import {
  Upload,
  Download,
  FileSpreadsheet,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  ArrowLeft,
} from "lucide-react";

interface VoterImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  existingVoters?: EligibleVoter[];
  onImport: (
    voters: { email: string; full_name?: string; external_id?: string }[]
  ) => Promise<{
    added: number;
    skipped: number;
    duplicates?: { email: number; external_id: number };
  }>;
}

const STATUS_META: Record<
  ReconciliationStatus,
  { label: string; className: string }
> = {
  verified: {
    label: "Verified",
    className: "bg-teal-100 text-teal-700 border-teal-200",
  },
  duplicate_id: {
    label: "Duplicate ID",
    className: "bg-red-50 text-red-700 border-red-200",
  },
  duplicate_email: {
    label: "Duplicate Email",
    className: "bg-slate-100 text-slate-700 border-slate-200",
  },
  unmatched: {
    label: "Not in Master List",
    className: "bg-amber-50 text-amber-800 border-amber-200",
  },
  name_mismatch: {
    label: "Name Mismatch",
    className: "bg-amber-50 text-amber-800 border-amber-200",
  },
  email_mismatch: {
    label: "Email Mismatch",
    className: "bg-amber-50 text-amber-800 border-amber-200",
  },
  possible_dup_name: {
    label: "Possible Duplicate Name",
    className: "bg-amber-50 text-amber-800 border-amber-200",
  },
};

export function VoterImportModal({
  isOpen,
  onClose,
  existingVoters = [],
  onImport,
}: VoterImportModalProps) {
  const [step, setStep] = useState<"upload" | "review">("upload");
  const [csvText, setCsvText] = useState("");
  const [masterListText, setMasterListText] = useState("");
  const [masterFileName, setMasterFileName] = useState<string | null>(null);
  const [formFileName, setFormFileName] = useState<string | null>(null);

  const [reviewRows, setReviewRows] = useState<ReconciledVoterRow[]>([]);
  const [usedMasterList, setUsedMasterList] = useState(false);
  const [filterTab, setFilterTab] = useState<"all" | "verified" | "flagged">("all");

  const [isLoading, setIsLoading] = useState(false);
  const [result, setResult] = useState<{
    added: number;
    skipped: number;
    duplicates?: { email: number; external_id: number };
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const sampleFormCSV = `Timestamp,Email Address,Full Name,Student ID\n2026-12-30 09:00:00,jordan.lee@apex.edu,Jordan Lee,STU-1001\n2026-12-30 09:02:00,sarah.c@apex.edu,Sarah Connor,STU-1002\n2026-12-30 09:05:00,marcus.a@apex.edu,Marcus Aurelius,STU-1003`;
  const sampleMasterCSV = `student_id,full_name,email\nSTU-1001,Jordan Lee,jordan.lee@apex.edu\nSTU-1002,Sarah Connor,sarah.c@apex.edu\nSTU-1003,Marcus Aurelius,marcus.a@apex.edu`;

  const downloadSample = (content: string, filename: string) => {
    const blob = new Blob([content], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleFileUpload = (
    e: React.ChangeEvent<HTMLInputElement>,
    target: "form" | "master"
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result as string;
      if (content) {
        if (target === "master") {
          setMasterListText(content);
          setMasterFileName(file.name);
        } else {
          setCsvText(content);
          setFormFileName(file.name);
        }
      }
    };
    reader.readAsText(file);
  };

  const resetModal = () => {
    setStep("upload");
    setReviewRows([]);
    setUsedMasterList(false);
    setFilterTab("all");
    setResult(null);
    setError(null);
  };

  const handleReviewAndVerify = () => {
    setError(null);
    setResult(null);

    const parsedForm = parseVoterCSV(csvText);
    if (parsedForm.length === 0) {
      setError(
        "No valid emails found in the voter/Google Form CSV. Please upload or paste at least one row with a valid email address."
      );
      return;
    }

    const parsedMaster = masterListText.trim()
      ? parseMasterListCSV(masterListText)
      : [];

    if (masterListText.trim() && parsedMaster.length === 0) {
      setError(
        "The Master List file could not be parsed. Please ensure it contains at least one column with email, full name, or ID."
      );
      return;
    }

    const reconciliation = reconcileVoters(parsedForm, {
      masterList: parsedMaster,
      existingRoster: existingVoters,
    });

    setReviewRows(reconciliation.rows);
    setUsedMasterList(reconciliation.summary.usedMasterList);
    setFilterTab("all");
    setStep("review");
  };

  const toggleRowSelection = (rowKey: string) => {
    setReviewRows((prev) =>
      prev.map((row) =>
        row.rowKey === rowKey ? { ...row, selected: !row.selected } : row
      )
    );
  };

  const selectVerifiedOnly = () => {
    setReviewRows((prev) =>
      prev.map((row) => ({ ...row, selected: row.status === "verified" }))
    );
  };

  const selectedCount = useMemo(
    () => reviewRows.filter((r) => r.selected).length,
    [reviewRows]
  );

  const verifiedCount = useMemo(
    () => reviewRows.filter((r) => r.status === "verified").length,
    [reviewRows]
  );

  const flaggedCount = reviewRows.length - verifiedCount;

  const filteredRows = useMemo(() => {
    if (filterTab === "verified") {
      return reviewRows.filter((r) => r.status === "verified");
    }
    if (filterTab === "flagged") {
      return reviewRows.filter((r) => r.status !== "verified");
    }
    return reviewRows;
  }, [reviewRows, filterTab]);

  const handleConfirmImport = async () => {
    setError(null);
    setResult(null);

    const toImport = reviewRows
      .filter((r) => r.selected)
      .map((r) => ({
        email: r.response.email,
        full_name: r.response.full_name || r.masterMatch?.full_name,
        external_id: r.response.external_id || r.masterMatch?.external_id,
      }));

    if (toImport.length === 0) {
      setError("Select at least one voter row to import.");
      return;
    }

    try {
      setIsLoading(true);
      const res = await onImport(toImport);
      setResult(res);
      setCsvText("");
      setFormFileName(null);
      setStep("upload");
      setReviewRows([]);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to import voters");
    } finally {
      setIsLoading(false);
    }
  };

  const buildResultMessage = () => {
    if (!result) return "";
    const parts = [`Successfully added ${result.added} voter(s).`];
    if (result.skipped > 0) {
      const dupParts: string[] = [];
      if (result.duplicates?.external_id) {
        dupParts.push(`${result.duplicates.external_id} duplicate ID`);
      }
      if (result.duplicates?.email) {
        dupParts.push(`${result.duplicates.email} duplicate email/alias`);
      }
      parts.push(
        dupParts.length > 0
          ? `${result.skipped} skipped (${dupParts.join(", ")}).`
          : `${result.skipped} duplicate or invalid entries skipped.`
      );
    }
    return parts.join(" ");
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={() => {
        resetModal();
        onClose();
      }}
      title={step === "upload" ? "Import & Verify Eligible Voters" : "Review & Reconcile Voters"}
      description={
        step === "upload"
          ? "Optionally upload a Master List to cross-check Google Form responses and block duplicate or unauthorized emails."
          : usedMasterList
          ? "Only matching voters (including email matches) are pre-selected. Flagged entries require your explicit approval."
          : "Review parsed voters and duplicate warnings before adding them to the roster."
      }
      maxWidth={step === "review" ? "xl" : "lg"}
    >
      <div className="space-y-4">
        {result && (
          <Alert
            type="success"
            title="Import Completed"
            message={buildResultMessage()}
          />
        )}

        {error && <Alert type="error" message={error} />}

        {step === "upload" ? (
          <>
            {/* Optional Master List Section */}
            <div className="rounded-2xl border border-teal-200 bg-teal-50/50 p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-navy">
                  <ShieldCheck size={16} className="text-teal-600 shrink-0" />
                  <span>Master List (Optional — Recommended)</span>
                </div>
                <button
                  type="button"
                  onClick={() => downloadSample(sampleMasterCSV, "votely_master_list_sample.csv")}
                  className="flex items-center gap-1 text-[11px] font-semibold text-teal-700 hover:text-teal-900 transition-colors"
                >
                  <Download size={13} /> Sample Master List
                </button>
              </div>
              <p className="text-[11px] text-ink/75 leading-relaxed">
                Upload your authoritative staff, student, or member list. Columns can be in{" "}
                <strong>any arrangement</strong> (e.g. email first, ID first, or name first).
                Entries matching at least the email—or matching ID and name—are granted access.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="file"
                  accept=".csv,text/csv,text/plain"
                  onChange={(e) => handleFileUpload(e, "master")}
                  className="w-full text-xs text-ink file:mr-3 file:py-1.5 file:px-3.5 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-white file:text-navy hover:file:bg-navy/5 cursor-pointer"
                />
                {masterFileName && (
                  <div className="flex items-center gap-2 text-[11px] font-semibold text-teal-700">
                    <CheckCircle2 size={13} />
                    <span>Loaded: {masterFileName}</span>
                    <button
                      type="button"
                      onClick={() => {
                        setMasterListText("");
                        setMasterFileName(null);
                      }}
                      className="text-ink/50 hover:text-red-600 underline"
                    >
                      Remove
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Google Form / Voter CSV Section */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-navy/10 bg-ice p-3 text-xs">
              <div className="flex items-center gap-2 text-ink">
                <FileSpreadsheet size={16} className="text-teal-600 shrink-0" />
                <span>
                  Supports <code>email</code>, <code>full_name</code>, and optional{" "}
                  <code>staff_id</code> / <code>student_id</code> in any order (Google Forms{" "}
                  <code>Timestamp</code> ignored)
                </span>
              </div>
              <button
                type="button"
                onClick={() => downloadSample(sampleFormCSV, "votely_voter_sample.csv")}
                className="flex items-center gap-1 font-semibold text-teal-600 hover:text-teal transition-colors"
              >
                <Download size={14} /> Sample CSV
              </button>
            </div>

            <div>
              <label className="block text-sm font-semibold text-navy mb-1.5">
                Upload Google Form / Voter CSV
              </label>
              <input
                type="file"
                accept=".csv,text/csv,text/plain"
                onChange={(e) => handleFileUpload(e, "form")}
                className="w-full text-xs text-ink file:mr-3 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-ice file:text-navy hover:file:bg-navy/10 cursor-pointer"
              />
              {formFileName && (
                <p className="mt-1 text-[11px] font-medium text-ink/60">
                  Loaded: {formFileName}
                </p>
              )}
            </div>

            <Textarea
              label="Or Paste Voter CSV Data Directly"
              rows={5}
              placeholder="email,full_name,student_id&#10;amara@apex.edu,Amara Okafor,STU-1001&#10;tunde@apex.edu,Tunde Bello,STU-1002"
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              hint="Columns can appear in any order. Duplicate IDs and Gmail aliases (+tag / dots) are detected automatically."
            />

            <div className="flex justify-end gap-3 pt-3 border-t border-navy/10">
              <Button
                variant="outline"
                type="button"
                onClick={() => {
                  resetModal();
                  onClose();
                }}
              >
                {result ? "Done" : "Cancel"}
              </Button>
              <Button
                type="button"
                disabled={!csvText.trim()}
                onClick={handleReviewAndVerify}
              >
                <ShieldCheck size={16} />
                {masterListText.trim() ? "Compare & Review" : "Review Voters"}
              </Button>
            </div>
          </>
        ) : (
          <>
            {/* Summary Pills & Filters */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setFilterTab("all")}
                  className={`rounded-full px-3 py-1 text-xs font-semibold border transition-colors ${
                    filterTab === "all"
                      ? "bg-navy text-white border-navy"
                      : "bg-white text-ink/75 border-navy/15 hover:bg-ice"
                  }`}
                >
                  All ({reviewRows.length})
                </button>
                <button
                  type="button"
                  onClick={() => setFilterTab("verified")}
                  className={`rounded-full px-3 py-1 text-xs font-semibold border transition-colors ${
                    filterTab === "verified"
                      ? "bg-teal-600 text-white border-teal-600"
                      : "bg-teal-50 text-teal-700 border-teal-200 hover:bg-teal-100"
                  }`}
                >
                  Verified ({verifiedCount})
                </button>
                <button
                  type="button"
                  onClick={() => setFilterTab("flagged")}
                  className={`rounded-full px-3 py-1 text-xs font-semibold border transition-colors ${
                    filterTab === "flagged"
                      ? "bg-amber-600 text-white border-amber-600"
                      : "bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100"
                  }`}
                >
                  Flagged ({flaggedCount})
                </button>
              </div>

              <button
                type="button"
                onClick={selectVerifiedOnly}
                className="text-xs font-semibold text-teal-700 hover:text-teal-900 underline"
              >
                Select verified only
              </button>
            </div>

            {/* Preview Table */}
            <div className="max-h-[360px] overflow-auto rounded-2xl border border-navy/10 bg-white">
              <table className="min-w-[600px] w-full text-left text-xs">
                <thead className="sticky top-0 z-10 bg-ice border-b border-navy/10 text-[10px] uppercase tracking-wider font-bold text-navy">
                  <tr>
                    <th className="pl-4 pr-2 py-2.5 w-9">Include</th>
                    <th className="px-3 py-2.5">Submitted Email</th>
                    <th className="px-3 py-2.5">Name</th>
                    <th className="px-3 py-2.5">ID</th>
                    <th className="px-3 py-2.5">Status / Reason</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-navy/5">
                  {filteredRows.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-ink/60">
                        No rows in this filter view.
                      </td>
                    </tr>
                  ) : (
                    filteredRows.map((row) => {
                      const meta = STATUS_META[row.status];
                      const isVerified = row.status === "verified";
                      const isHardDup =
                        row.status === "duplicate_id" || row.status === "duplicate_email";
                      return (
                        <tr
                          key={row.rowKey}
                          className={row.selected ? "bg-teal-50/30" : "bg-white hover:bg-ice/30"}
                        >
                          <td className="pl-4 pr-2 py-2.5">
                            <input
                              type="checkbox"
                              checked={row.selected}
                              onChange={() => toggleRowSelection(row.rowKey)}
                              aria-label={`Include ${row.response.email}`}
                              className="h-4 w-4 rounded border-navy/30 text-teal-600 focus:ring-teal-500 cursor-pointer"
                            />
                          </td>
                          <td className="px-3 py-2.5 font-semibold text-navy break-all">
                            {row.response.email}
                          </td>
                          <td className="px-3 py-2.5 text-ink/80">
                            {row.response.full_name || row.masterMatch?.full_name || "—"}
                          </td>
                          <td className="px-3 py-2.5 text-ink/70 font-mono text-[11px]">
                            {row.response.external_id || row.masterMatch?.external_id || "—"}
                          </td>
                          <td className="px-3 py-2.5">
                            <span
                              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${meta.className}`}
                            >
                              {isVerified ? (
                                <CheckCircle2 size={11} />
                              ) : isHardDup ? (
                                <XCircle size={11} />
                              ) : (
                                <AlertTriangle size={11} />
                              )}
                              {meta.label}
                            </span>
                            {row.reasons.length > 0 && (
                              <p className="mt-0.5 text-[11px] text-ink/60 leading-snug">
                                {row.reasons.join(" · ")}
                              </p>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-navy/10">
              <Button
                variant="outline"
                type="button"
                disabled={isLoading}
                onClick={() => setStep("upload")}
              >
                <ArrowLeft size={15} /> Back to Files
              </Button>
              <Button
                type="button"
                isLoading={isLoading}
                disabled={selectedCount === 0}
                onClick={handleConfirmImport}
              >
                <Upload size={16} /> Import {selectedCount} Selected Voter
                {selectedCount === 1 ? "" : "s"}
              </Button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
