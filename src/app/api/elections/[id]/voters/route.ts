import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { getAuthenticatedUser, verifyOrgAdmin } from "@/lib/auth/server-auth";
import { isValidEmail, normalizeEmail, normalizeExternalId } from "@/lib/security/validation";
import { checkRateLimit, rateLimitExceededResponse } from "@/lib/security/rate-limit";

function isValidUUID(val: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(val);
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: electionId } = await params;
    const admin = supabaseAdmin();
    if (!admin || !isValidUUID(electionId)) {
      return NextResponse.json({ success: true, voters: [] });
    }

    // 1. Authenticate caller
    const { user, error: authError } = await getAuthenticatedUser(req);
    if (!user || authError) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }

    // 2. Fetch election to check org
    const { data: election, error: elErr } = await admin
      .from("elections")
      .select("org_id")
      .eq("id", electionId)
      .single();

    if (elErr || !election) {
      return NextResponse.json({ error: "Election not found" }, { status: 404 });
    }

    // 3. Determine if caller is an org admin for this election
    const { data: adminMem } = await admin
      .from("memberships")
      .select("role")
      .eq("user_id", user.id)
      .eq("org_id", election.org_id)
      .eq("role", "org_admin")
      .limit(1)
      .maybeSingle();

    const isOrgAdmin = Boolean(adminMem);

    // If org admin -> return full roster; if voter -> return ONLY their own record
    let query = admin.from("eligible_voters").select("*").eq("election_id", electionId);
    if (!isOrgAdmin) {
      const userEmail = (user.email || "").toLowerCase().trim();
      query = query.eq("email", userEmail);
    }

    const { data: vList, error: vErr } = await query;
    if (vErr) {
      return NextResponse.json({ error: vErr.message }, { status: 500 });
    }

    const { data: pList } = await admin
      .from("participation")
      .select("*")
      .eq("election_id", electionId);

    const participated = new Map<string, string>();
    (pList || []).forEach((p) => {
      participated.set(p.voter_id, p.voted_at);
    });

    const voters = (vList || []).map((v) => ({
      ...v,
      voted: participated.has(v.id),
      voted_at: participated.get(v.id) || undefined,
    }));

    return NextResponse.json({ success: true, voters });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Internal Server Error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    // Rate limiting for voter management
    const rateLimit = checkRateLimit(req, { limit: 30, windowMs: 60000, keyPrefix: "voters" });
    if (!rateLimit.success) {
      return rateLimitExceededResponse(rateLimit);
    }

    const { id: electionId } = await params;
    const body = await req.json();

    const admin = supabaseAdmin();
    if (!admin || !isValidUUID(electionId)) {
      if (body.voters && Array.isArray(body.voters)) {
        return NextResponse.json({ success: true, added: body.voters.length, skipped: 0 });
      }
      return NextResponse.json({
        success: true,
        voter: {
          id: `v-${Date.now()}`,
          election_id: electionId,
          email: body.email,
          full_name: body.full_name,
          voted: false,
        },
      });
    }

    // 1. Fetch election
    const { data: election, error: elErr } = await admin
      .from("elections")
      .select("org_id")
      .eq("id", electionId)
      .single();

    if (elErr || !election) {
      return NextResponse.json({ error: "Election not found" }, { status: 404 });
    }

    // 2. Strict authorization: Caller must be org_admin of this election's organization
    const { user, error: adminErr } = await verifyOrgAdmin(req, election.org_id);
    if (!user || adminErr) {
      return NextResponse.json(
        { error: adminErr || "Forbidden: Only organisation administrators can add or import voters." },
        { status: 403 }
      );
    }

    // Bulk import
    if (body.voters && Array.isArray(body.voters)) {
      let added = 0;
      let skipped = 0;
      let emailDuplicates = 0;
      let idDuplicates = 0;

      // Load existing voters to detect normalized email & external_id conflicts before insert
      const { data: existingRows } = await admin
        .from("eligible_voters")
        .select("email, normalized_email, external_id")
        .eq("election_id", electionId);

      const existingEmails = new Set<string>();
      const existingIds = new Set<string>();
      (existingRows || []).forEach((row) => {
        existingEmails.add(row.normalized_email || normalizeEmail(row.email));
        const normId = normalizeExternalId(row.external_id);
        if (normId) existingIds.add(normId);
      });

      for (const item of body.voters) {
        if (!item.email || !isValidEmail(item.email)) {
          skipped++;
          continue;
        }
        const cleanEmail = item.email.toLowerCase().trim();
        const normEmail = normalizeEmail(cleanEmail);
        const rawExternalId =
          typeof item.external_id === "string" ? item.external_id.trim() : "";
        const normExternalId = normalizeExternalId(rawExternalId);

        if (existingEmails.has(normEmail)) {
          skipped++;
          emailDuplicates++;
          continue;
        }
        if (normExternalId && existingIds.has(normExternalId)) {
          skipped++;
          idDuplicates++;
          continue;
        }

        const { error: insErr } = await admin.from("eligible_voters").insert({
          election_id: electionId,
          email: cleanEmail,
          normalized_email: normEmail,
          external_id: rawExternalId || null,
          full_name: item.full_name || null,
        });

        if (insErr) {
          skipped++;
          if (insErr.code === "23505") {
            if (String(insErr.message || "").includes("external_id")) {
              idDuplicates++;
            } else {
              emailDuplicates++;
            }
          }
        } else {
          added++;
          existingEmails.add(normEmail);
          if (normExternalId) existingIds.add(normExternalId);
        }
      }

      return NextResponse.json(
        {
          success: true,
          added,
          skipped,
          duplicates: { email: emailDuplicates, external_id: idDuplicates },
        },
        { headers: rateLimit.headers }
      );
    }

    // Single voter
    const cleanEmail = (body.email || "").toLowerCase().trim();
    if (!isValidEmail(cleanEmail)) {
      return NextResponse.json({ error: "A valid, well-formed email address is required (e.g. name@domain.com)." }, { status: 400 });
    }
    const normEmail = normalizeEmail(cleanEmail);
    const rawExternalId =
      typeof body.external_id === "string" ? body.external_id.trim() : "";
    const normExternalId = normalizeExternalId(rawExternalId);

    // Explicit pre-check for normalized email / external_id duplicates
    const { data: existingRows } = await admin
      .from("eligible_voters")
      .select("email, normalized_email, external_id")
      .eq("election_id", electionId);

    const dupEmail = (existingRows || []).find(
      (r) => (r.normalized_email || normalizeEmail(r.email)) === normEmail
    );
    if (dupEmail) {
      return NextResponse.json(
        { error: "A voter with this email (or alias) already exists in this election" },
        { status: 409 }
      );
    }

    if (normExternalId) {
      const dupId = (existingRows || []).find(
        (r) => normalizeExternalId(r.external_id) === normExternalId
      );
      if (dupId) {
        return NextResponse.json(
          {
            error: `ID "${rawExternalId}" is already enrolled in this election under ${dupId.email}`,
          },
          { status: 409 }
        );
      }
    }

    const { data: newVoter, error: insErr } = await admin
      .from("eligible_voters")
      .insert({
        election_id: electionId,
        email: cleanEmail,
        normalized_email: normEmail,
        external_id: rawExternalId || null,
        full_name: body.full_name || null,
      })
      .select()
      .single();

    if (insErr) {
      if (insErr.code === "23505") {
        return NextResponse.json(
          {
            error: String(insErr.message || "").includes("external_id")
              ? "A voter with this ID already exists in this election"
              : "A voter with this email already exists in this election",
          },
          { status: 409 }
        );
      }
      return NextResponse.json({ error: insErr.message }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      voter: {
        ...newVoter,
        voted: false,
      },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Internal Server Error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const rateLimit = checkRateLimit(req, { limit: 30, windowMs: 60000, keyPrefix: "voters" });
    if (!rateLimit.success) {
      return rateLimitExceededResponse(rateLimit);
    }

    const { id: electionId } = await params;
    const { searchParams } = new URL(req.url);
    const voterId = searchParams.get("voterId");

    let voterIds: string[] = [];
    if (voterId) {
      voterIds = [voterId];
    } else {
      const body = await req.json().catch(() => null);
      if (body && Array.isArray(body.voterIds)) {
        voterIds = body.voterIds.filter((id: unknown): id is string => typeof id === "string" && id.length > 0);
      }
    }

    if (voterIds.length === 0) {
      return NextResponse.json(
        { error: "voterId query parameter or non-empty voterIds array is required" },
        { status: 400 }
      );
    }

    const admin = supabaseAdmin();
    if (!admin || !isValidUUID(electionId) || !voterIds.some(isValidUUID)) {
      return NextResponse.json({ success: true, deleted: voterIds.length, skipped: 0 });
    }

    // 1. Fetch election org_id
    const { data: election, error: elErr } = await admin
      .from("elections")
      .select("org_id")
      .eq("id", electionId)
      .single();

    if (elErr || !election) {
      return NextResponse.json({ error: "Election not found" }, { status: 404 });
    }

    // 2. Strict authorization: Caller must be org_admin of this election's organization
    const { user, error: adminErr } = await verifyOrgAdmin(req, election.org_id);
    if (!user || adminErr) {
      return NextResponse.json(
        { error: adminErr || "Forbidden: Only organisation administrators can remove voters." },
        { status: 403 }
      );
    }

    const validIds = Array.from(new Set(voterIds.filter(isValidUUID)));

    // 3. Verify voters belong to this election
    const { data: existingVoters, error: voterErr } = await admin
      .from("eligible_voters")
      .select("id")
      .eq("election_id", electionId)
      .in("id", validIds);

    if (voterErr) {
      return NextResponse.json({ error: voterErr.message }, { status: 500 });
    }

    const existingIds = (existingVoters || []).map((v) => v.id);
    if (existingIds.length === 0) {
      return NextResponse.json({ error: "No matching voters found on this election roster" }, { status: 404 });
    }

    // 4. Prevent deleting voters who have already cast a ballot (preserves participation & turnout integrity)
    const { data: participatedList, error: partErr } = await admin
      .from("participation")
      .select("voter_id")
      .eq("election_id", electionId)
      .in("voter_id", existingIds);

    if (partErr) {
      return NextResponse.json({ error: partErr.message }, { status: 500 });
    }

    const votedSet = new Set((participatedList || []).map((p) => p.voter_id));
    const deletableIds = existingIds.filter((id) => !votedSet.has(id));

    if (deletableIds.length === 0) {
      return NextResponse.json(
        {
          error:
            existingIds.length === 1
              ? "Cannot remove a voter who has already cast a ballot."
              : "Cannot remove selected voters because they have already cast ballots.",
        },
        { status: 409 }
      );
    }

    // 5. Delete eligible voters from roster
    const { data: deletedRows, error: delErr } = await admin
      .from("eligible_voters")
      .delete()
      .eq("election_id", electionId)
      .in("id", deletableIds)
      .select("id");

    if (delErr) {
      return NextResponse.json({ error: delErr.message }, { status: 500 });
    }

    const deleted = deletedRows?.length || 0;
    const skipped = voterIds.length - deleted;

    return NextResponse.json({ success: true, deleted, skipped }, { headers: rateLimit.headers });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Internal Server Error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const rateLimit = checkRateLimit(req, { limit: 30, windowMs: 60000, keyPrefix: "voters" });
    if (!rateLimit.success) {
      return rateLimitExceededResponse(rateLimit);
    }

    const { id: electionId } = await params;
    const body = await req.json().catch(() => null);

    if (!body || typeof body.is_blocked !== "boolean") {
      return NextResponse.json(
        { error: "A boolean is_blocked field is required" },
        { status: 400 }
      );
    }

    const rawIds: string[] = Array.isArray(body.voterIds)
      ? body.voterIds.filter((id: unknown): id is string => typeof id === "string" && id.length > 0)
      : typeof body.voterId === "string" && body.voterId.length > 0
      ? [body.voterId]
      : [];

    if (rawIds.length === 0) {
      return NextResponse.json(
        { error: "voterId or non-empty voterIds array is required" },
        { status: 400 }
      );
    }

    const isBlocked: boolean = body.is_blocked;
    const admin = supabaseAdmin();
    if (!admin || !isValidUUID(electionId) || !rawIds.some(isValidUUID)) {
      return NextResponse.json({
        success: true,
        updated: rawIds.length,
        is_blocked: isBlocked,
      });
    }

    // 1. Fetch election org_id
    const { data: election, error: elErr } = await admin
      .from("elections")
      .select("org_id")
      .eq("id", electionId)
      .single();

    if (elErr || !election) {
      return NextResponse.json({ error: "Election not found" }, { status: 404 });
    }

    // 2. Strict authorization: Caller must be org_admin of this election's organization
    const { user, error: adminErr } = await verifyOrgAdmin(req, election.org_id);
    if (!user || adminErr) {
      return NextResponse.json(
        { error: adminErr || "Forbidden: Only organisation administrators can update voter access." },
        { status: 403 }
      );
    }

    const validIds = Array.from(new Set(rawIds.filter(isValidUUID)));

    // 3. Update is_blocked on matching voters in this election
    const { data: updatedRows, error: updErr } = await admin
      .from("eligible_voters")
      .update({ is_blocked: isBlocked })
      .eq("election_id", electionId)
      .in("id", validIds)
      .select("id");

    if (updErr) {
      return NextResponse.json({ error: updErr.message }, { status: 500 });
    }

    return NextResponse.json(
      {
        success: true,
        updated: updatedRows?.length || 0,
        is_blocked: isBlocked,
      },
      { headers: rateLimit.headers }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Internal Server Error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
