import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { getAuthenticatedUser, verifyOrgAdmin } from "@/lib/auth/server-auth";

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
      return NextResponse.json({ success: true, positions: [] });
    }

    const { data: election, error: elErr } = await admin
      .from("elections")
      .select("org_id, results_published")
      .eq("id", electionId)
      .single();

    if (elErr || !election) {
      return NextResponse.json({ error: "Election not found" }, { status: 404 });
    }

    if (!election.results_published) {
      const { user, error: authError } = await getAuthenticatedUser(req);
      if (!user || authError) {
        return NextResponse.json(
          { error: authError || "Authentication required" },
          { status: 401 }
        );
      }

      const { data: adminMem } = await admin
        .from("memberships")
        .select("role")
        .eq("user_id", user.id)
        .eq("org_id", election.org_id)
        .eq("role", "org_admin")
        .limit(1)
        .maybeSingle();

      if (!adminMem) {
        const userEmail = (user.email || "").toLowerCase().trim();
        const { data: voterRow } = await admin
          .from("eligible_voters")
          .select("id")
          .eq("election_id", electionId)
          .eq("email", userEmail)
          .limit(1)
          .maybeSingle();

        if (!voterRow) {
          return NextResponse.json(
            { error: "Forbidden: You do not have access to this election." },
            { status: 403 }
          );
        }
      }
    }

    const { data: posData, error } = await admin
      .from("positions")
      .select("*")
      .eq("election_id", electionId);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const positions = posData || [];
    if (positions.length > 0) {
      const posIds = positions.map((p) => p.id);
      const { data: cands } = await admin
        .from("candidates")
        .select("*")
        .in("position_id", posIds);

      positions.forEach((p) => {
        p.candidates = (cands || []).filter((c) => c.position_id === p.id);
      });
    }

    return NextResponse.json({ success: true, positions });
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
    const { id: electionId } = await params;
    const { title } = await req.json();

    const admin = supabaseAdmin();
    if (!admin || !isValidUUID(electionId)) {
      return NextResponse.json({
        success: true,
        position: { id: `pos-${Date.now()}`, election_id: electionId, title, candidates: [] },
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
        { error: adminErr || "Forbidden: Only organisation administrators can add positions." },
        { status: 403 }
      );
    }

    const { data: newPos, error } = await admin
      .from("positions")
      .insert({ election_id: electionId, title })
      .select()
      .single();

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      position: { ...newPos, candidates: [] },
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
    const { id: electionId } = await params;
    const { searchParams } = new URL(req.url);
    const posId = searchParams.get("posId");

    const admin = supabaseAdmin();
    if (!admin || !posId || !isValidUUID(posId)) {
      return NextResponse.json({ success: true });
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
        { error: adminErr || "Forbidden: Only organisation administrators can delete positions." },
        { status: 403 }
      );
    }

    const { data: deletedRows, error } = await admin
      .from("positions")
      .delete()
      .eq("id", posId)
      .eq("election_id", electionId)
      .select("id");
    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }
    if (!deletedRows || deletedRows.length === 0) {
      return NextResponse.json({ error: "Position not found in this election." }, { status: 404 });
    }

    return NextResponse.json({ success: true });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Internal Server Error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
