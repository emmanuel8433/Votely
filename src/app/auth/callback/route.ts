import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabase/admin";

function sanitizeRedirect(target: string | null): string {
  if (!target) return "/vote";
  const trimmed = target.trim();
  // Must begin with a single '/' and not '//' (protocol-relative URL)
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) {
    return "/vote";
  }
  // Disallow schemes (http:, https:, javascript:, data:) or backslashes
  if (trimmed.includes("://") || trimmed.includes("\\")) {
    return "/vote";
  }
  // Security enforcement: Google OAuth is strictly for voters!
  // Never allow an OAuth callback to redirect to administrator surfaces.
  if (trimmed === "/admin" || trimmed.startsWith("/admin/")) {
    return "/vote";
  }
  return trimmed;
}

export async function GET(req: NextRequest) {
  const { searchParams, origin } = new URL(req.url);
  const code = searchParams.get("code");
  const type = searchParams.get("type");
  const authError = searchParams.get("error_description") || searchParams.get("error");
  const rawNext = searchParams.get("next");
  const isPasswordRecovery = type === "recovery" || rawNext === "/reset-password";
  const next = isPasswordRecovery ? "/reset-password" : sanitizeRedirect(rawNext);

  if (authError) {
    if (isPasswordRecovery) {
      return NextResponse.redirect(
        `${origin}/forgot-password?error=${encodeURIComponent(authError)}`
      );
    }
    return NextResponse.redirect(
      `${origin}/login?role=voter&error=${encodeURIComponent(authError)}`
    );
  }

  if (code) {
    const cookieStore = await cookies();
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

    if (supabaseUrl && supabaseAnonKey) {
      const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
        cookies: {
          getAll: () => cookieStore.getAll(),
          setAll: (cookiesToSet) => {
            try {
              cookiesToSet.forEach(({ name, value, options }) =>
                cookieStore.set(name, value, options)
              );
            } catch {
              // Read-only in some execution contexts
            }
          },
        },
      });

      const { data, error } = await supabase.auth.exchangeCodeForSession(code);

      if (error) {
        if (isPasswordRecovery) {
          return NextResponse.redirect(
            `${origin}/forgot-password?error=${encodeURIComponent(error.message)}`
          );
        }
        return NextResponse.redirect(
          `${origin}/login?role=voter&error=${encodeURIComponent(error.message)}`
        );
      }

      // If this is password recovery, redirect directly to reset password page without altering role
      if (isPasswordRecovery) {
        return NextResponse.redirect(`${origin}/reset-password`);
      }

      if (data?.user) {
        // Enforce voter role for all Google/OAuth authenticated accounts
        const admin = supabaseAdmin();
        if (admin) {
          const authName =
            data.user.user_metadata?.full_name ||
            data.user.user_metadata?.name ||
            (data.user.email ? data.user.email.split("@")[0] : "Voter");

          // 1. Authoritatively set role in auth user metadata
          await admin.auth.admin.updateUserById(data.user.id, {
            user_metadata: {
              ...data.user.user_metadata,
              role: "voter",
            },
          });

          // 2. Ensure profile exists in profiles table with voter status
          await admin.from("profiles").upsert(
            {
              id: data.user.id,
              full_name: authName,
              is_super_admin: false,
            },
            { onConflict: "id" }
          );
        }
      }
    }
  }

  if (isPasswordRecovery) {
    return NextResponse.redirect(`${origin}/reset-password`);
  }

  // Redirect to the login page first with oauth_success flag so the user
  // returns to the login page, which then smoothly moves them to their dashboard
  return NextResponse.redirect(
    `${origin}/login?role=voter&auth=oauth_success&redirect=${encodeURIComponent(next)}`
  );
}
