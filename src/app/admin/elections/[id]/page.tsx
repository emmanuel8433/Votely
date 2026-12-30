"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { store } from "@/lib/store";
import { Election, Position, Candidate, EligibleVoter, ElectionStatus } from "@/lib/types";
import { StatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Modal } from "@/components/ui/modal";
import { Alert } from "@/components/ui/notification";
import { VoterImportModal } from "@/components/admin/voter-import-modal";
import { CandidateModal } from "@/components/admin/candidate-modal";
import { CandidateCard } from "@/components/voter/candidate-card";
import { SecretBallotBanner } from "@/components/voter/secret-ballot-banner";
import {
  ArrowLeft,
  Calendar,
  Users,
  Vote,
  Plus,
  Trash2,
  Upload,
  BarChart3,
  CheckCircle2,
  ExternalLink,
  ShieldCheck,
  Search,
  Eye,
  Settings,
  AlertCircle,
  Link2,
  Copy,
  Check,
  Clock,
  Ban,
  Mail,
  Send,
} from "lucide-react";

export default function ElectionDetailPage() {
  const params = useParams();
  const router = useRouter();
  const electionId = params.id as string;

  const [election, setElection] = useState<Election | null>(null);
  const [positions, setPositions] = useState<Position[]>([]);
  const [voters, setVoters] = useState<EligibleVoter[]>([]);
  const [activeTab, setActiveTab] = useState<"positions" | "voters" | "preview" | "settings">("positions");

  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Modals state
  const [isNewPositionOpen, setIsNewPositionOpen] = useState(false);
  const [newPositionTitle, setNewPositionTitle] = useState("");
  const [isCandidateModalOpen, setIsCandidateModalOpen] = useState(false);
  const [selectedPositionForCandidate, setSelectedPositionForCandidate] = useState<Position | null>(null);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);

  // Invite link copy state
  const [copiedLink, setCopiedLink] = useState(false);
  const getInviteLink = () =>
    typeof window !== "undefined"
      ? `${window.location.origin}/vote/join?election=${electionId}`
      : `/vote/join?election=${electionId}`;

  const handleCopyInviteLink = async () => {
    try {
      await navigator.clipboard.writeText(getInviteLink());
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      // Fallback: select the text in a temporary input
      const input = document.createElement("input");
      input.value = getInviteLink();
      document.body.appendChild(input);
      input.select();
      document.execCommand("copy");
      document.body.removeChild(input);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    }
  };

  // Single voter add form & bulk selection state
  const [voterEmail, setVoterEmail] = useState("");
  const [voterName, setVoterName] = useState("");
  const [voterExternalId, setVoterExternalId] = useState("");
  const [voterSearch, setVoterSearch] = useState("");
  const [deletingVoterId, setDeletingVoterId] = useState<string | null>(null);
  const [blockingVoterId, setBlockingVoterId] = useState<string | null>(null);
  const [selectedVoterIds, setSelectedVoterIds] = useState<string[]>([]);
  const [isBulkDeleting, setIsBulkDeleting] = useState(false);
  const [isBulkBlocking, setIsBulkBlocking] = useState(false);

  // Bulk email invite modal state
  const [isInviteModalOpen, setIsInviteModalOpen] = useState(false);
  const [inviteMode, setInviteMode] = useState<"all" | "uninvited" | "unvoted" | "selected">("all");
  const [isSendingInvites, setIsSendingInvites] = useState(false);

  const refreshData = useCallback(async () => {
    try {
      const el = await store.getElectionById(electionId);
      if (!el) {
        setError("Election not found");
        return;
      }
      setElection(el);
      const pos = await store.getPositions(electionId);
      setPositions(pos);
      const vt = await store.getVoters(electionId);
      setVoters(vt);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load election data");
    } finally {
      setIsLoading(false);
    }
  }, [electionId]);

  useEffect(() => {
    refreshData();
  }, [refreshData]);

  // Real-time duration monitor: automatically switches status from Active to Completed when duration elapses
  useEffect(() => {
    if (!election) return;

    const checkDuration = async () => {
      const now = new Date();
      const end = election.ends_at ? new Date(election.ends_at) : null;
      if (!end || isNaN(end.getTime())) return;

      if ((election.status === "active" || election.status === "scheduled") && now >= end) {
        setElection((prev) => (prev ? { ...prev, status: "completed" } : null));
        await store.updateElection(election.id, { status: "completed" });
        setFeedback("The election duration has elapsed. Status has been automatically switched to Completed.");
      } else if (election.status === "scheduled" && election.starts_at) {
        const start = new Date(election.starts_at);
        if (!isNaN(start.getTime()) && now >= start && now < end) {
          setElection((prev) => (prev ? { ...prev, status: "active" } : null));
          await store.updateElection(election.id, { status: "active" });
          setFeedback("The election voting window has opened. Status has been automatically switched to Active.");
        }
      }
    };

    checkDuration();
    const timer = setInterval(checkDuration, 4000);
    return () => clearInterval(timer);
  }, [election]);

  // Handle Add Position
  const handleAddPosition = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPositionTitle.trim()) return;
    try {
      await store.addPosition(electionId, newPositionTitle.trim());
      setNewPositionTitle("");
      setIsNewPositionOpen(false);
      setFeedback("Position created successfully");
      await refreshData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to create position");
    }
  };

  // Handle Delete Position
  const handleDeletePosition = async (posId: string) => {
    if (!confirm("Are you sure you want to delete this position and its candidates?")) return;
    try {
      await store.deletePosition(electionId, posId);
      setFeedback("Position removed");
      await refreshData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to delete position");
    }
  };

  // Handle Add Candidate
  const handleSaveCandidate = async (candidate: { full_name: string; bio: string }) => {
    if (!selectedPositionForCandidate) return;
    await store.addCandidate(electionId, selectedPositionForCandidate.id, candidate);
    setFeedback(`Candidate ${candidate.full_name} added`);
    await refreshData();
  };

  // Handle Delete Candidate
  const handleDeleteCandidate = async (posId: string, candId: string) => {
    if (!confirm("Remove this candidate from the ballot?")) return;
    try {
      await store.deleteCandidate(electionId, posId, candId);
      setFeedback("Candidate removed");
      await refreshData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to delete candidate");
    }
  };

  // Handle Add Single Voter
  const handleAddSingleVoter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!voterEmail.trim()) return;
    try {
      await store.addVoter(electionId, {
        email: voterEmail.trim(),
        full_name: voterName.trim() || undefined,
        external_id: voterExternalId.trim() || undefined,
      });
      setVoterEmail("");
      setVoterName("");
      setVoterExternalId("");
      setFeedback("Voter added to roster");
      await refreshData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to add voter");
    }
  };

  // Handle Delete Voter
  const handleDeleteVoter = async (voter: EligibleVoter) => {
    if (voter.voted) {
      setError("Cannot remove a voter who has already cast a ballot.");
      return;
    }
    if (!confirm(`Remove ${voter.email} from the eligible voter roster?`)) return;
    setDeletingVoterId(voter.id);
    setError(null);
    try {
      await store.deleteVoter(electionId, voter.id);
      setSelectedVoterIds((prev) => prev.filter((id) => id !== voter.id));
      setFeedback(`Removed ${voter.email} from roster`);
      await refreshData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to remove voter");
    } finally {
      setDeletingVoterId(null);
    }
  };

  // Handle Bulk Delete Voters
  const handleBulkDeleteVoters = async () => {
    if (selectedVoterIds.length === 0) return;
    if (
      !confirm(
        `Remove ${selectedVoterIds.length} selected ${
          selectedVoterIds.length === 1 ? "voter" : "voters"
        } from the eligible voter roster?`
      )
    ) {
      return;
    }
    setIsBulkDeleting(true);
    setError(null);
    try {
      const { deleted, skipped } = await store.deleteVoters(electionId, selectedVoterIds);
      setSelectedVoterIds([]);
      setFeedback(
        skipped > 0
          ? `Removed ${deleted} voter(s) from roster (${skipped} skipped)`
          : `Removed ${deleted} ${deleted === 1 ? "voter" : "voters"} from roster`
      );
      await refreshData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to remove selected voters");
    } finally {
      setIsBulkDeleting(false);
    }
  };

  const toggleVoterSelection = (voterId: string) => {
    setSelectedVoterIds((prev) =>
      prev.includes(voterId) ? prev.filter((id) => id !== voterId) : [...prev, voterId]
    );
  };

  // Handle Toggle Single Voter Block
  const handleToggleVoterBlocked = async (voter: EligibleVoter) => {
    if (voter.voted) {
      setError("Cannot block a voter who has already cast a ballot.");
      return;
    }
    const nextBlocked = !voter.is_blocked;
    setBlockingVoterId(voter.id);
    setError(null);
    try {
      await store.setVotersBlocked(electionId, [voter.id], nextBlocked);
      setFeedback(
        nextBlocked
          ? `Temporarily blocked ${voter.email} from voting`
          : `Restored voting access for ${voter.email}`
      );
      await refreshData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to update voter access");
    } finally {
      setBlockingVoterId(null);
    }
  };

  // Handle Bulk Block / Unblock Voters
  const handleBulkSetBlocked = async (isBlocked: boolean) => {
    const targetIds = voters
      .filter((v) => selectedVoterIds.includes(v.id) && !v.voted && Boolean(v.is_blocked) !== isBlocked)
      .map((v) => v.id);
    if (targetIds.length === 0) return;

    setIsBulkBlocking(true);
    setError(null);
    try {
      const { updated } = await store.setVotersBlocked(electionId, targetIds, isBlocked);
      setSelectedVoterIds([]);
      setFeedback(
        isBlocked
          ? `Temporarily blocked ${updated} ${updated === 1 ? "voter" : "voters"} from voting`
          : `Restored voting access for ${updated} ${updated === 1 ? "voter" : "voters"}`
      );
      await refreshData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to update selected voters");
    } finally {
      setIsBulkBlocking(false);
    }
  };

  // Handle Status Update
  const handleUpdateStatus = async (newStatus: ElectionStatus) => {
    try {
      await store.updateElection(electionId, { status: newStatus });
      setFeedback(`Election status updated to "${newStatus}"`);
      await refreshData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to update election status");
    }
  };

  // Handle Toggle Results Published
  const handleTogglePublishResults = async () => {
    if (!election) return;
    try {
      const next = !election.results_published;
      await store.updateElection(electionId, { results_published: next });
      setFeedback(next ? "Results published to public and voters" : "Results made private");
      await refreshData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to toggle result publication");
    }
  };

  const handleOpenInviteModal = (preferredMode: "all" | "uninvited" | "unvoted" | "selected") => {
    setInviteMode(preferredMode);
    setIsInviteModalOpen(true);
  };

  const handleSendVoterInvites = async () => {
    if (!election) return;
    setIsSendingInvites(true);
    setError(null);
    setFeedback(null);
    try {
      const selectedUnblockedIds = voters
        .filter((v) => selectedVoterIds.includes(v.id) && !v.is_blocked)
        .map((v) => v.id);

      const res = await store.sendVoterInvites(electionId, {
        mode: inviteMode,
        voterIds: inviteMode === "selected" ? selectedUnblockedIds : undefined,
      });

      setIsInviteModalOpen(false);
      if (inviteMode === "selected") {
        setSelectedVoterIds([]);
      }

      if (res.demo) {
        setFeedback(
          `Demo mode: simulated sending voting links to ${res.sent} voter${res.sent === 1 ? "" : "s"}.`
        );
      } else {
        const parts = [`Sent voting link to ${res.sent} voter${res.sent === 1 ? "" : "s"}`];
        if (res.skipped > 0) parts.push(`${res.skipped} skipped`);
        if (res.failed > 0) parts.push(`${res.failed} failed`);
        setFeedback(parts.join(" · "));
      }
      await refreshData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to send voting link emails");
    } finally {
      setIsSendingInvites(false);
    }
  };

  if (isLoading) {
    return (
      <div className="bg-white rounded-3xl p-12 text-center border border-navy/10">
        <p className="text-sm font-semibold text-navy">Loading election workspace...</p>
      </div>
    );
  }

  if (!election) {
    return (
      <div className="bg-white rounded-3xl p-10 sm:p-12 text-center border border-navy/10">
        <AlertCircle size={32} className="mx-auto text-red-500 mb-3" />
        <h2 className="text-lg font-bold text-navy">Election not found</h2>
        <div className="mt-4">
          <Link href="/admin">
            <Button size="sm">Back to Elections</Button>
          </Link>
        </div>
      </div>
    );
  }

  const startDate = new Date(election.starts_at).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
  const endDate = new Date(election.ends_at).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  const ballotsCount = election.ballots_cast_count || voters.filter((v) => v.voted).length;
  const eligibleCount = voters.length || election.eligible_voters_count || 0;
  const turnoutPercent = eligibleCount > 0 ? Math.round((ballotsCount / eligibleCount) * 100) : 0;

  const filteredVoters = voters.filter(
    (v) =>
      v.email.toLowerCase().includes(voterSearch.toLowerCase()) ||
      (v.full_name && v.full_name.toLowerCase().includes(voterSearch.toLowerCase())) ||
      (v.external_id && v.external_id.toLowerCase().includes(voterSearch.toLowerCase()))
  );

  const selectableFilteredVoters = filteredVoters.filter((v) => !v.voted);
  const allSelectableSelected =
    selectableFilteredVoters.length > 0 &&
    selectableFilteredVoters.every((v) => selectedVoterIds.includes(v.id));

  const selectedVoters = voters.filter((v) => selectedVoterIds.includes(v.id) && !v.voted);
  const unblockedSelectedCount = selectedVoters.filter((v) => !v.is_blocked).length;
  const blockedSelectedCount = selectedVoters.filter((v) => v.is_blocked).length;
  const isBulkBusy = isBulkDeleting || isBulkBlocking || isSendingInvites;

  const unblockedVoters = voters.filter((v) => !v.is_blocked);
  const uninvitedVotersCount = unblockedVoters.filter((v) => !v.last_invited_at).length;
  const unvotedVotersCount = unblockedVoters.filter((v) => !v.voted).length;
  const inviteRecipientCount =
    inviteMode === "selected"
      ? unblockedSelectedCount
      : inviteMode === "uninvited"
      ? uninvitedVotersCount
      : inviteMode === "unvoted"
      ? unvotedVotersCount
      : unblockedVoters.length;
  const isInviteBlockedByStatus =
    election.status === "completed" || election.status === "cancelled";

  const handleToggleSelectAll = () => {
    const selectableIds = selectableFilteredVoters.map((v) => v.id);
    if (allSelectableSelected) {
      const selectableSet = new Set(selectableIds);
      setSelectedVoterIds((prev) => prev.filter((id) => !selectableSet.has(id)));
    } else {
      setSelectedVoterIds((prev) => Array.from(new Set([...prev, ...selectableIds])));
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Breadcrumb & Actions Header */}
      <div className="flex flex-col gap-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-ink/60">
          <Link href="/admin" className="hover:text-navy transition-colors">
            Elections
          </Link>
          <span>/</span>
          <span className="text-navy truncate max-w-[200px] sm:max-w-none">{election.title}</span>
        </div>

        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={election.status} />
              {election.status === "active" && (
                <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 border border-teal/20 text-teal-700 px-2.5 py-0.5 text-xs font-semibold">
                  <Clock size={12} /> Auto-completes at {endDate}
                </span>
              )}
              {election.status === "completed" && (
                <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 border border-slate-200 text-slate-700 px-2.5 py-0.5 text-xs font-semibold">
                  <CheckCircle2 size={12} /> Duration Concluded
                </span>
              )}
              {election.results_published && (
                <span className="inline-flex items-center gap-1 rounded-full bg-teal-100 px-2.5 py-0.5 text-xs font-semibold text-teal-600">
                  <CheckCircle2 size={12} /> Results Published
                </span>
              )}
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-navy break-words">
              {election.title}
            </h1>
            <p className="text-xs text-ink/65 flex items-center gap-1.5 flex-wrap">
              <Calendar size={13} className="text-navy/60 shrink-0" />
              <span>{startDate} – {endDate}</span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link href={`/admin/elections/${election.id}/results`}>
              <Button variant="secondary" size="sm">
                <BarChart3 size={15} /> Results & Turnout
              </Button>
            </Link>

            <Link href={`/vote/${election.id}`} target="_blank">
              <Button variant="outline" size="sm">
                <Eye size={15} /> Voter View <ExternalLink size={12} />
              </Button>
            </Link>

            {/* Quick Status Control Dropdown */}
            <select
              value={election.status}
              onChange={(e) => handleUpdateStatus(e.target.value as ElectionStatus)}
              className="rounded-xl border border-navy/20 bg-white px-3 py-2 text-xs font-semibold text-navy focus:outline-none focus:ring-2 focus:ring-teal"
            >
              <option value="draft">Status: Draft</option>
              <option value="scheduled">Status: Scheduled</option>
              <option value="active">Status: Active (Open)</option>
              <option value="completed">Status: Completed</option>
              <option value="cancelled">Status: Cancelled</option>
            </select>
          </div>
        </div>
      </div>

      {feedback && (
        <Alert
          type="success"
          message={feedback}
          onDismiss={() => setFeedback(null)}
        />
      )}

      {error && (
        <Alert
          type="error"
          message={error}
          onDismiss={() => setError(null)}
        />
      )}

      {/* ── Invite Link Panel ───────────────────────────────────────────────── */}
      <div className="bg-teal-50 rounded-2xl p-4 sm:p-5 border border-teal/20 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-100 text-teal-600">
            <Link2 size={18} />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-bold text-navy">Voter Invitation Link</p>
            <p className="text-xs text-ink/70 mt-0.5">
              Share this link with voters. Clicking it will guide them through sign-in or
              registration and land them directly on this election&apos;s ballot.
            </p>
            <p className="mt-1.5 text-xs font-mono text-teal-700 bg-teal-100/60 rounded-lg px-2 py-1 break-all">
              {typeof window !== "undefined"
                ? `${window.location.origin}/vote/join?election=${electionId}`
                : `/vote/join?election=${electionId}`}
            </p>
          </div>
        </div>
        <button
          onClick={handleCopyInviteLink}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold border transition-all shrink-0 ${
            copiedLink
              ? "bg-teal-600 text-white border-teal-600"
              : "bg-white text-navy border-navy/20 hover:bg-teal-50 hover:border-teal/30"
          }`}
        >
          {copiedLink ? (
            <>
              <Check size={14} /> Copied!
            </>
          ) : (
            <>
              <Copy size={14} /> Copy Link
            </>
          )}
        </button>
      </div>

      {/* Turnout & Key Statistics Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-white p-4 rounded-2xl border border-navy/10 shadow-2xs">
        <div>
          <span className="text-[10px] sm:text-[11px] font-semibold text-ink/60 uppercase tracking-wider">Positions</span>
          <p className="text-xl sm:text-2xl font-bold text-navy mt-0.5">{positions.length}</p>
        </div>
        <div>
          <span className="text-[10px] sm:text-[11px] font-semibold text-ink/60 uppercase tracking-wider">Candidates</span>
          <p className="text-xl sm:text-2xl font-bold text-navy mt-0.5">
            {positions.reduce((acc, p) => acc + p.candidates.length, 0)}
          </p>
        </div>
        <div>
          <span className="text-[10px] sm:text-[11px] font-semibold text-ink/60 uppercase tracking-wider">Eligible Voters</span>
          <p className="text-xl sm:text-2xl font-bold text-navy mt-0.5">{eligibleCount}</p>
        </div>
        <div>
          <span className="text-[10px] sm:text-[11px] font-semibold text-ink/60 uppercase tracking-wider">Turnout</span>
          <p className="text-xl sm:text-2xl font-bold text-teal-600 mt-0.5">
            {turnoutPercent}% <span className="text-xs font-normal text-ink/50">({ballotsCount})</span>
          </p>
        </div>
      </div>

      {/* Tabs Bar with mobile horizontal scrolling */}
      <div className="flex border-b border-navy/10 overflow-x-auto whitespace-nowrap scrollbar-none">
        {[
          { id: "positions", label: `Positions & Candidates (${positions.length})` },
          { id: "voters", label: `Eligible Voters (${eligibleCount})` },
          { id: "preview", label: "Ballot Preview" },
          { id: "settings", label: "Settings & Status" },
        ].map((tab) => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id as typeof activeTab)}
            className={`px-3.5 sm:px-4 py-3 text-xs sm:text-sm font-semibold border-b-2 transition-colors shrink-0 ${
              activeTab === tab.id
                ? "border-navy text-navy font-bold"
                : "border-transparent text-ink/60 hover:text-navy hover:border-navy/20"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* TAB 1: POSITIONS & CANDIDATES */}
      {activeTab === "positions" && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-bold text-navy">Election Positions</h2>
              <p className="text-xs text-ink/70">
                Define the roles open for voting and add candidates with their manifestos.
              </p>
            </div>
            <Button size="sm" onClick={() => setIsNewPositionOpen(true)} className="self-start sm:self-auto">
              <Plus size={15} /> Add Position
            </Button>
          </div>

          {positions.length === 0 ? (
            <div className="bg-white rounded-3xl p-8 sm:p-10 text-center border border-navy/10">
              <Vote size={28} className="mx-auto text-teal-600 mb-2" />
              <h3 className="font-semibold text-navy">No positions created yet</h3>
              <p className="text-xs text-ink/70 mt-1 max-w-sm mx-auto">
                Add at least one position (e.g. &quot;President&quot;, &quot;Secretary&quot;) and assign candidates to it.
              </p>
              <Button size="sm" className="mt-4" onClick={() => setIsNewPositionOpen(true)}>
                <Plus size={14} /> Add First Position
              </Button>
            </div>
          ) : (
            <div className="space-y-6">
              {positions.map((position) => (
                <div
                  key={position.id}
                  className="bg-white rounded-3xl p-5 sm:p-6 border border-navy/10 shadow-2xs space-y-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-navy/10">
                    <div className="min-w-0">
                      <h3 className="font-display text-lg font-bold text-navy break-words">
                        {position.title}
                      </h3>
                      <p className="text-xs text-ink/60">
                        {position.candidates.length} {position.candidates.length === 1 ? "candidate" : "candidates"} registered
                      </p>
                    </div>

                    <div className="flex items-center gap-2">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          setSelectedPositionForCandidate(position);
                          setIsCandidateModalOpen(true);
                        }}
                      >
                        <Plus size={14} /> Add Candidate
                      </Button>
                      <button
                        onClick={() => handleDeletePosition(position.id)}
                        className="rounded-lg p-2 text-ink/40 hover:text-red-600 hover:bg-red-50 transition-colors"
                        title="Delete position"
                        aria-label="Delete position"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </div>

                  {position.candidates.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-navy/20 p-6 text-center text-xs text-ink/60">
                      No candidates yet for {position.title}. Click &quot;Add Candidate&quot; to add nominees.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                      {position.candidates.map((candidate) => (
                        <div
                          key={candidate.id}
                          className="rounded-2xl border border-navy/10 bg-ice/50 p-4 relative group flex flex-col justify-between"
                        >
                          <div>
                            <div className="flex items-start justify-between gap-2">
                              <div className="flex items-center gap-2.5 min-w-0">
                                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-100 text-teal-600 font-bold text-sm">
                                  {candidate.full_name.charAt(0)}
                                </span>
                                <div className="min-w-0">
                                  <h4 className="font-semibold text-navy text-sm break-words">
                                    {candidate.full_name}
                                  </h4>
                                </div>
                              </div>
                              <button
                                onClick={() => handleDeleteCandidate(position.id, candidate.id)}
                                className="sm:opacity-0 group-hover:opacity-100 p-1 text-ink/40 hover:text-red-600 transition-opacity shrink-0"
                                title="Remove candidate"
                                aria-label="Remove candidate"
                              >
                                <Trash2 size={14} />
                              </button>
                            </div>

                            {candidate.bio && (
                              <p className="mt-3 text-xs text-ink/75 leading-relaxed break-words">
                                {candidate.bio}
                              </p>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: ELIGIBLE VOTERS */}
      {activeTab === "voters" && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <h2 className="font-display text-lg font-bold text-navy">Eligible Voter Roster</h2>
              <p className="text-xs text-ink/70">
                Only enrolled emails can authenticate and cast one secret ballot in this election.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
              <Button
                size="sm"
                variant="primary"
                onClick={() =>
                  handleOpenInviteModal(uninvitedVotersCount > 0 && uninvitedVotersCount < unblockedVoters.length ? "uninvited" : "all")
                }
                disabled={unblockedVoters.length === 0 || isInviteBlockedByStatus}
                title={
                  isInviteBlockedByStatus
                    ? `Cannot send links for a ${election.status} election`
                    : unblockedVoters.length === 0
                    ? "Add at least one unblocked voter first"
                    : "Email the voting link to eligible voters"
                }
              >
                <Mail size={14} /> Send Voting Link
              </Button>
              <Button size="sm" variant="secondary" onClick={() => setIsImportModalOpen(true)}>
                <Upload size={14} /> Import CSV
              </Button>
            </div>
          </div>

          {/* Quick single voter add form */}
          <form
            onSubmit={handleAddSingleVoter}
            className="bg-white rounded-2xl p-4 border border-navy/10 flex flex-col sm:flex-row items-end gap-3"
          >
            <div className="flex-1 w-full">
              <Input
                label="Add Individual Voter Email"
                type="email"
                placeholder="voter@organisation.org"
                value={voterEmail}
                onChange={(e) => setVoterEmail(e.target.value)}
                required
              />
            </div>
            <div className="flex-1 w-full">
              <Input
                label="Full Name (Optional)"
                placeholder="e.g. Jordan Lee"
                value={voterName}
                onChange={(e) => setVoterName(e.target.value)}
              />
            </div>
            <div className="w-full sm:w-44">
              <Input
                label="Staff / Student ID (Optional)"
                placeholder="e.g. STU-1001"
                value={voterExternalId}
                onChange={(e) => setVoterExternalId(e.target.value)}
              />
            </div>
            <Button type="submit" size="md" className="w-full sm:w-auto">
              <Plus size={15} /> Add to Roster
            </Button>
          </form>

          {/* Voter Search Bar */}
          <div className="flex items-center gap-2 rounded-xl bg-white px-3.5 py-2.5 border border-navy/10 text-xs">
            <Search size={16} className="text-ink/40 shrink-0" />
            <input
              type="text"
              placeholder="Search voters by name, email, or ID..."
              value={voterSearch}
              onChange={(e) => setVoterSearch(e.target.value)}
              className="w-full bg-transparent text-ink placeholder:text-ink/40 focus:outline-none"
            />
            {voterSearch && (
              <button
                onClick={() => setVoterSearch("")}
                className="text-xs font-bold text-ink/40 hover:text-navy shrink-0"
              >
                Clear
              </button>
            )}
          </div>

          {/* Bulk Selection Action Bar */}
          {selectedVoterIds.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-navy/5 border border-navy/15 px-4 py-3 text-xs">
              <div className="flex items-center gap-3">
                <span className="font-bold text-navy">
                  {selectedVoterIds.length} {selectedVoterIds.length === 1 ? "voter" : "voters"} selected
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedVoterIds([])}
                  disabled={isBulkBusy}
                  className="font-semibold text-ink/60 hover:text-navy transition-colors disabled:opacity-50"
                >
                  Clear selection
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {unblockedSelectedCount > 0 && (
                  <Button
                    type="button"
                    size="sm"
                    variant="primary"
                    onClick={() => handleOpenInviteModal("selected")}
                    disabled={isBulkBusy || isInviteBlockedByStatus}
                  >
                    <Mail size={14} />
                    Send Link ({unblockedSelectedCount})
                  </Button>
                )}
                {unblockedSelectedCount > 0 && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => handleBulkSetBlocked(true)}
                    disabled={isBulkBusy}
                    className="border-amber-300 text-amber-700 hover:bg-amber-50"
                  >
                    <Ban size={14} />
                    {isBulkBlocking ? "Updating..." : `Block (${unblockedSelectedCount})`}
                  </Button>
                )}
                {blockedSelectedCount > 0 && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => handleBulkSetBlocked(false)}
                    disabled={isBulkBusy}
                    className="border-teal/30 text-teal-700 hover:bg-teal-50"
                  >
                    <ShieldCheck size={14} />
                    {isBulkBlocking ? "Updating..." : `Unblock (${blockedSelectedCount})`}
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  onClick={handleBulkDeleteVoters}
                  disabled={isBulkBusy}
                  className="bg-red-600 hover:bg-red-700 text-white border-transparent"
                >
                  <Trash2 size={14} />
                  {isBulkDeleting ? "Removing..." : `Delete (${selectedVoterIds.length})`}
                </Button>
              </div>
            </div>
          )}

          {/* Voters Table */}
          <div className="bg-white rounded-3xl border border-navy/10 overflow-hidden shadow-2xs">
            <div className="overflow-x-auto">
              <table className="min-w-[560px] w-full text-left text-xs text-ink">
                <thead className="bg-ice border-b border-navy/10 text-navy uppercase text-[10px] tracking-wider font-bold">
                  <tr>
                    <th className="pl-5 pr-2 py-3.5 w-10">
                      <input
                        type="checkbox"
                        checked={allSelectableSelected}
                        onChange={handleToggleSelectAll}
                        disabled={selectableFilteredVoters.length === 0}
                        aria-label="Select all removable voters"
                        title={
                          selectableFilteredVoters.length === 0
                            ? "No removable voters in current view"
                            : "Select all removable voters"
                        }
                        className="h-4 w-4 rounded border-navy/30 text-navy focus:ring-navy/30 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                      />
                    </th>
                    <th className="px-5 py-3.5">Voter Email</th>
                    <th className="px-5 py-3.5">Full Name</th>
                    <th className="px-5 py-3.5">ID</th>
                    <th className="px-5 py-3.5">Ballot Status</th>
                    <th className="px-5 py-3.5">Activity Time</th>
                    <th className="px-5 py-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-navy/5">
                  {filteredVoters.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-5 py-8 text-center text-ink/60">
                        {voters.length === 0
                          ? "No eligible voters enrolled yet. Add a voter or import via CSV."
                          : "No voters match your search query."}
                      </td>
                    </tr>
                  ) : (
                    filteredVoters.map((voter) => {
                      const isSelected = selectedVoterIds.includes(voter.id);
                      return (
                        <tr
                          key={voter.id}
                          className={`transition-colors ${isSelected ? "bg-navy/[0.04]" : "hover:bg-ice/40"}`}
                        >
                          <td className="pl-5 pr-2 py-3.5">
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => toggleVoterSelection(voter.id)}
                              disabled={voter.voted || isBulkBusy}
                              aria-label={`Select ${voter.email}`}
                              title={
                                voter.voted
                                  ? "Cannot select a voter who has already cast a ballot"
                                  : `Select ${voter.email}`
                              }
                              className="h-4 w-4 rounded border-navy/30 text-navy focus:ring-navy/30 cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                            />
                          </td>
                          <td className="px-5 py-3.5 font-semibold text-navy break-all">{voter.email}</td>
                          <td className="px-5 py-3.5 text-ink/75 break-words">{voter.full_name || "—"}</td>
                          <td className="px-5 py-3.5 font-mono text-[11px] text-ink/70 whitespace-nowrap">{voter.external_id || "—"}</td>
                          <td className="px-5 py-3.5">
                            {voter.voted ? (
                              <span className="inline-flex items-center gap-1 text-teal-600 font-semibold bg-teal-100 px-2 py-0.5 rounded-full whitespace-nowrap">
                                <CheckCircle2 size={12} /> Ballot Cast
                              </span>
                            ) : voter.is_blocked ? (
                              <span className="inline-flex items-center gap-1 text-red-700 font-semibold bg-red-50 border border-red-200 px-2 py-0.5 rounded-full whitespace-nowrap">
                                <Ban size={12} /> Blocked
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-ink/60 bg-ice px-2 py-0.5 rounded-full whitespace-nowrap">
                                Eligible (Pending)
                              </span>
                            )}
                          </td>
                          <td className="px-5 py-3.5 text-ink/50 whitespace-nowrap">
                            {voter.voted_at ? (
                              new Date(voter.voted_at).toLocaleTimeString([], {
                                hour: "2-digit",
                                minute: "2-digit",
                              })
                            ) : voter.last_invited_at ? (
                              <span
                                className="inline-flex items-center gap-1 text-[11px] font-medium text-teal-700"
                                title={`Last invited ${new Date(voter.last_invited_at).toLocaleString()}`}
                              >
                                <Mail size={11} />
                                Invited
                                {(voter.invite_count || 0) > 1 ? ` (${voter.invite_count}x)` : ""}
                              </span>
                            ) : (
                              "—"
                            )}
                          </td>
                          <td className="px-5 py-3.5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1">
                              <button
                                type="button"
                                onClick={() => handleToggleVoterBlocked(voter)}
                                disabled={
                                  voter.voted ||
                                  blockingVoterId === voter.id ||
                                  deletingVoterId === voter.id ||
                                  isBulkBusy
                                }
                                title={
                                  voter.voted
                                    ? "Cannot block a voter who has already cast a ballot"
                                    : voter.is_blocked
                                    ? "Unblock voter (restore voting access)"
                                    : "Temporarily block voter from voting"
                                }
                                aria-label={
                                  voter.is_blocked
                                    ? `Unblock ${voter.email}`
                                    : `Block ${voter.email}`
                                }
                                className={`inline-flex items-center justify-center rounded-lg p-1.5 transition-colors disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:bg-transparent ${
                                  voter.is_blocked
                                    ? "text-teal-600 hover:text-teal-700 hover:bg-teal-50 disabled:hover:text-teal-600"
                                    : "text-ink/40 hover:text-amber-600 hover:bg-amber-50 disabled:hover:text-ink/40"
                                }`}
                              >
                                {voter.is_blocked ? <ShieldCheck size={15} /> : <Ban size={15} />}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteVoter(voter)}
                                disabled={
                                  voter.voted ||
                                  deletingVoterId === voter.id ||
                                  blockingVoterId === voter.id ||
                                  isBulkBusy
                                }
                                title={
                                  voter.voted
                                    ? "Cannot remove a voter who has already cast a ballot"
                                    : "Remove voter from roster"
                                }
                                aria-label={`Remove ${voter.email} from roster`}
                                className="inline-flex items-center justify-center rounded-lg p-1.5 text-ink/40 hover:text-red-600 hover:bg-red-50 transition-colors disabled:opacity-30 disabled:cursor-not-allowed disabled:hover:text-ink/40 disabled:hover:bg-transparent"
                              >
                                <Trash2 size={15} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: BALLOT PREVIEW */}
      {activeTab === "preview" && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-bold text-navy">Voter Ballot Preview</h2>
              <p className="text-xs text-ink/70">
                This is the exact view authenticated voters will see when casting their vote.
              </p>
            </div>
            <Link href={`/vote/${election.id}`} target="_blank">
              <Button size="sm" variant="outline">
                Open in New Tab <ExternalLink size={13} />
              </Button>
            </Link>
          </div>

          <div className="max-w-3xl mx-auto space-y-6 bg-ice/40 p-4 sm:p-6 rounded-3xl border border-navy/10">
            <SecretBallotBanner />

            {positions.length === 0 ? (
              <div className="bg-white rounded-2xl p-8 text-center text-xs text-ink/60">
                Add positions and candidates to view the ballot preview.
              </div>
            ) : (
              positions.map((pos) => (
                <div key={pos.id} className="bg-white rounded-2xl p-5 sm:p-6 border border-navy/10 space-y-4">
                  <div>
                    <h3 className="font-display text-lg font-bold text-navy break-words">{pos.title}</h3>
                    <p className="text-xs text-ink/60">Select one candidate</p>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {pos.candidates.map((c, i) => (
                      <CandidateCard
                        key={c.id}
                        candidate={c}
                        isSelected={i === 0}
                        onSelect={() => {}}
                      />
                    ))}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 4: SETTINGS & PUBLISHING */}
      {activeTab === "settings" && (
        <div className="max-w-2xl bg-white rounded-3xl p-5 sm:p-8 border border-navy/10 shadow-2xs space-y-6">
          <div>
            <h2 className="font-display text-lg font-bold text-navy">Election Lifecycle & Results</h2>
            <p className="text-xs text-ink/70">
              Manage election status and control public access to voting results.
            </p>
          </div>

          {/* Results Publishing Toggle */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-2xl border border-navy/10 bg-ice">
            <div className="min-w-0">
              <p className="text-sm font-bold text-navy">Publish Results to Public & Voters</p>
              <p className="text-xs text-ink/70 mt-0.5 break-words">
                {election.results_published
                  ? "Results are currently live and visible at the public results link."
                  : "Results are currently restricted to organization administrators."}
              </p>
            </div>
            <Button
              size="sm"
              variant={election.results_published ? "outline" : "primary"}
              onClick={handleTogglePublishResults}
              className="shrink-0"
            >
              {election.results_published ? "Unpublish Results" : "Publish Results"}
            </Button>
          </div>

          {/* Status Controls */}
          <div className="space-y-3">
            <label className="block text-xs font-bold text-navy uppercase tracking-wider">
              Change Status
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(["draft", "scheduled", "active", "completed"] as ElectionStatus[]).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => handleUpdateStatus(st)}
                  className={`p-3 rounded-xl border text-xs font-bold capitalize transition-all ${
                    election.status === st
                      ? "bg-navy text-white border-navy"
                      : "bg-white text-navy border-navy/15 hover:bg-ice"
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          <div className="pt-4 border-t border-navy/10 flex items-center justify-between text-xs text-ink/60">
            <span>Ballot Secrecy Protocol</span>
            <span className="font-semibold text-teal-600">Active</span>
          </div>
        </div>
      )}

      {/* MODAL: ADD POSITION */}
      <Modal
        isOpen={isNewPositionOpen}
        onClose={() => setIsNewPositionOpen(false)}
        title="Add Election Position"
        description="Specify the office or role to be elected (e.g. President, Treasurer)."
      >
        <form onSubmit={handleAddPosition} className="space-y-4">
          <Input
            label="Position Title"
            placeholder="e.g. President"
            value={newPositionTitle}
            onChange={(e) => setNewPositionTitle(e.target.value)}
            required
          />
          <div className="flex justify-end gap-2 pt-3 border-t border-navy/10">
            <Button variant="outline" type="button" onClick={() => setIsNewPositionOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Create Position</Button>
          </div>
        </form>
      </Modal>

      {/* MODAL: ADD CANDIDATE */}
      {selectedPositionForCandidate && (
        <CandidateModal
          isOpen={isCandidateModalOpen}
          onClose={() => {
            setIsCandidateModalOpen(false);
            setSelectedPositionForCandidate(null);
          }}
          positionTitle={selectedPositionForCandidate.title}
          onSave={handleSaveCandidate}
        />
      )}

      {/* MODAL: IMPORT CSV VOTERS */}
      <VoterImportModal
        isOpen={isImportModalOpen}
        onClose={() => setIsImportModalOpen(false)}
        existingVoters={voters}
        onImport={async (list) => {
          const res = await store.importVoters(electionId, list);
          await refreshData();
          return res;
        }}
      />

      {/* MODAL: SEND VOTING LINK EMAILS */}
      <Modal
        isOpen={isInviteModalOpen}
        onClose={() => {
          if (!isSendingInvites) setIsInviteModalOpen(false);
        }}
        title="Send Voting Link to Voters"
        description="Email the secure election link to eligible, unblocked voters on your roster."
        maxWidth="lg"
      >
        <div className="space-y-4">
          {election.status === "draft" && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800 flex items-start gap-2">
              <AlertCircle size={15} className="shrink-0 mt-0.5" />
              <span>
                This election is still in <strong>Draft</strong> status. Voters will not be able to
                cast a ballot until you switch the status to <strong>Active</strong>.
              </span>
            </div>
          )}

          {/* Audience Selector */}
          <div className="space-y-2">
            <label className="block text-xs font-bold uppercase tracking-wider text-navy/70">
              Choose Recipients
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {[
                {
                  id: "all" as const,
                  label: "All eligible voters",
                  count: unblockedVoters.length,
                },
                {
                  id: "uninvited" as const,
                  label: "Uninvited voters only",
                  count: uninvitedVotersCount,
                },
                {
                  id: "unvoted" as const,
                  label: "Haven't voted yet (reminder)",
                  count: unvotedVotersCount,
                },
                ...(unblockedSelectedCount > 0
                  ? [
                      {
                        id: "selected" as const,
                        label: "Selected voters",
                        count: unblockedSelectedCount,
                      },
                    ]
                  : []),
              ].map((opt) => {
                const active = inviteMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setInviteMode(opt.id)}
                    className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-left text-xs transition-colors ${
                      active
                        ? "border-navy bg-navy/5 font-semibold text-navy"
                        : "border-navy/15 text-ink/75 hover:bg-ice/60"
                    }`}
                  >
                    <span>{opt.label}</span>
                    <span className="ml-2 rounded-full bg-white border border-navy/10 px-2 py-0.5 text-[11px] font-bold text-navy">
                      {opt.count}
                    </span>
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-ink/60">
              Blocked voters are automatically excluded from all email dispatches.
            </p>
          </div>

          {/* Email Preview */}
          <div className="rounded-2xl border border-navy/10 bg-ice/60 p-4 space-y-2 text-xs">
            <div className="text-[10px] font-bold uppercase tracking-wider text-navy/60">
              Email Preview
            </div>
            <div>
              <span className="font-semibold text-navy">Subject:</span>{" "}
              <span className="text-ink/80">You&apos;re invited to vote: {election.title}</span>
            </div>
            <div>
              <span className="font-semibold text-navy">Voting Window:</span>{" "}
              <span className="text-ink/80">
                {startDate} — {endDate}
              </span>
            </div>
            <div className="break-all">
              <span className="font-semibold text-navy">Link:</span>{" "}
              <span className="text-teal-700 font-mono text-[11px]">{getInviteLink()}</span>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-navy/10">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsInviteModalOpen(false)}
              disabled={isSendingInvites}
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={handleSendVoterInvites}
              disabled={isSendingInvites || inviteRecipientCount === 0}
            >
              <Send size={14} />
              {isSendingInvites
                ? "Sending..."
                : `Send to ${inviteRecipientCount} Voter${inviteRecipientCount === 1 ? "" : "s"}`}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
