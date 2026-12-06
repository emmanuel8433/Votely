import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { verifyOrgAdmin, getAuthenticatedUser } from "@/lib/auth/server-auth";
import { checkRateLimit, rateLimitExceededResponse } from "@/lib/security/rate-limit";
import { sendVotingLinks } from "@/lib/email/send-voting-links";

type InviteMode = "all" | "uninvited" | "unvoted" | "selected";

function isValidUUID(val: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(val);
}

function resolveInviteUrl(req: NextRequest, electionId: string): string {
  const envOrigin = process.env.NEXT_PUBLIC_SITE_URL?.trim().replace(/\/+$/, "");
  if (envOrigin) {
    const parsed = new URL(envOrigin);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      throw new Error("NEXT_PUBLIC_SITE_URL must use http or https protocol.");
    }
    return `${parsed.origin}/vote/join?election=${encodeURIComponent(electionId)}`;
  }

  const vercelHost = (
    process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL
  )?.trim();
  if (vercelHost) {
    return `https://${vercelHost.replace(/^https?:\/\//, "").replace(/\/+$/, "")}/vote/join?election=${encodeURIComponent(electionId)}`;
  }

  const isLocalHost =
    req.nextUrl.hostname === "localhost" || req.nextUrl.hostname === "127.0.0.1";
  if (process.env.NODE_ENV !== "production" || isLocalHost) {
    return `${req.nextUrl.origin}/vote/join?election=${encodeURIComponent(electionId)}`;
  }

  throw new Error("Server origin is not configured. Set NEXT_PUBLIC_SITE_URL.");
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // Strict rate limit for bulk email dispatch (max 5 sends per 5 minutes per IP)
    const rateLimit = checkRateLimit(req, {
      limit: 5,
      windowMs: 300000,
      keyPrefix: "voter-invite",
    });
    if (!rateLimit.success) {
      return rateLimitExceededResponse(rateLimit);
    }

    const { id: electionId } = await params;
    const body = await req.json().catch(() => ({}));
    const mode: InviteMode =
      body.mode === "uninvited" || body.mode === "unvoted" || body.mode === "selected"
        ? body.mode
        : "all";

    const selectedIds: string[] = Array.isArray(body.voterIds)
      ? body.voterIds.filter((id: unknown): id is string => typeof id === "string" && id.length > 0)
      : [];

    if (mode === "selected" && selectedIds.length === 0) {
      return NextResponse.json(
        { error: "Select at least one voter before sending." },
        { status: 400 }
      );
    }

    const admin = supabaseAdmin();
    if (!admin) {
      const { user, error: authErr } = await getAuthenticatedUser(req);
      if (!user || authErr) {
        return NextResponse.json(
          { error: "Unauthorized: Sign-in required." },
          { status: 401 }
        );
      }
      return NextResponse.json({
        success: true,
        sent: mode === "selected" ? selectedIds.length : 0,
        skipped: 0,
        failed: 0,
        demo: true,
      });
    }

    if (!isValidUUID(electionId)) {
      const { user, error: authErr } = await getAuthenticatedUser(req);
      if (!user || authErr) {
        return NextResponse.json(
          { error: "Unauthorized: Sign-in required." },
          { status: 401 }
        );
      }
      return NextResponse.json(
        { error: "Invalid election ID." },
        { status: 400 }
      );
    }

    // 1. Fetch election + organization name
    const { data: election, error: elErr } = await admin
      .from("elections")
      .select("id, org_id, title, starts_at, ends_at, status, organizations(name)")
      .eq("id", electionId)
      .single();

    if (elErr || !election) {
      return NextResponse.json({ error: "Election not found" }, { status: 404 });
    }

    // 2. Strict authorization: Caller must be org_admin
    const { user, error: adminErr } = await verifyOrgAdmin(req, election.org_id);
    if (!user || adminErr) {
      return NextResponse.json(
        { error: adminErr || "Forbidden: Only organisation administrators can send voting links." },
        { status: 403 }
      );
    }

    const userRateLimit = checkRateLimit(req, {
      limit: 5,
      windowMs: 300000,
      keyPrefix: "voter-invite",
      identifier: user.id,
    });
    if (!userRateLimit.success) {
      return rateLimitExceededResponse(userRateLimit);
    }

    if (election.status === "completed" || election.status === "cancelled") {
      return NextResponse.json(
        { error: `Cannot send voting links for a ${election.status} election.` },
        { status: 400 }
      );
    }

    // 3. Load eligible voters for this election
    const { data: allVoters, error: vErr } = await admin
      .from("eligible_voters")
      .select("id, email, full_name, is_blocked, last_invited_at, invite_count")
      .eq("election_id", electionId);

    if (vErr) {
      console.error("[voter-invite] Failed to load eligible voters:", vErr);
      return NextResponse.json(
        { error: "Failed to load eligible voters." },
        { status: 500 }
      );
    }

    const votersList = allVoters || [];
    if (votersList.length === 0) {
      return NextResponse.json(
        { error: "There are no eligible voters on the roster yet." },
        { status: 400 }
      );
    }

    // 4. Load participation records if needed for "unvoted" mode
    const votedSet = new Set<string>();
    if (mode === "unvoted") {
      const { data: pList } = await admin
        .from("participation")
        .select("voter_id")
        .eq("election_id", electionId);
      (pList || []).forEach((p) => votedSet.add(p.voter_id));
    }

    const selectedSet = new Set(selectedIds);
    const recipients = votersList.filter((v) => {
      if (v.is_blocked) return false;
      if (mode === "selected") return selectedSet.has(v.id);
      if (mode === "uninvited") return !v.last_invited_at;
      if (mode === "unvoted") return !votedSet.has(v.id);
      return true;
    });

    const skipped = votersList.length - recipients.length;

    if (recipients.length === 0) {
      return NextResponse.json(
        {
          error:
            "No eligible, unblocked voters matched your selected filter.",
        },
        { status: 400 }
      );
    }

    // 5. Dispatch emails via Nodemailer (Gmail SMTP)
    const orgRecord = Array.isArray(election.organizations)
      ? election.organizations[0]
      : election.organizations;
    const organizationName =
      orgRecord && typeof orgRecord === "object" && "name" in orgRecord
        ? String((orgRecord as { name?: string }).name || "")
        : undefined;

    const inviteUrl = resolveInviteUrl(req, electionId);
    const result = await sendVotingLinks({
      electionTitle: election.title,
      organizationName,
      startsAt: election.starts_at,
      endsAt: election.ends_at,
      inviteUrl,
      recipients,
    });

    // 6. Update invite tracking for successfully sent voters
    if (result.sentIds.length > 0) {
      const nowIso = new Date().toISOString();
      const countById = new Map<string, number>();
      recipients.forEach((r) => {
        countById.set(r.id, typeof r.invite_count === "number" ? r.invite_count : 0);
      });

      // Group updates by current invite_count so we can increment accurately in bulk
      const idsByNextCount = new Map<number, string[]>();
      result.sentIds.forEach((id) => {
        const nextCount = (countById.get(id) ?? 0) + 1;
        const group = idsByNextCount.get(nextCount) || [];
        group.push(id);
        idsByNextCount.set(nextCount, group);
      });

      await Promise.all(
        Array.from(idsByNextCount.entries()).map(([nextCount, ids]) =>
          admin
            .from("eligible_voters")
            .update({ last_invited_at: nowIso, invite_count: nextCount })
            .eq("election_id", electionId)
            .in("id", ids)
        )
      );
    }

    const totalSkipped = skipped + result.skippedIds.length;

    if (result.sentIds.length === 0 && (result.failedIds.length > 0 || result.skippedIds.length > 0)) {
      return NextResponse.json(
        {
          error:
            result.failedIds.length > 0
              ? "Failed to send voting link emails."
              : result.errors[0] || "No deliverable voter email addresses found.",
          sent: 0,
          skipped: totalSkipped,
          failed: result.failedIds.length,
        },
        { status: result.failedIds.length > 0 ? 502 : 400, headers: rateLimit.headers }
      );
    }

    return NextResponse.json(
      {
        success: true,
        sent: result.sentIds.length,
        skipped: totalSkipped,
        failed: result.failedIds.length,
        errors: result.errors.length > 0 ? result.errors : undefined,
      },
      { headers: rateLimit.headers }
    );
  } catch (err: unknown) {
    console.error("[voter-invite] Unexpected error:", err);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
