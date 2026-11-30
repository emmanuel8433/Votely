"use client";

import React, { useState, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Navbar } from "@/components/navigation/navbar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Alert } from "@/components/ui/notification";
import { isSupabaseConfigured, supabaseClient } from "@/lib/supabase/client";
import { KeyRound, ArrowLeft, MailCheck, ArrowRight, ShieldCheck } from "lucide-react";

function ForgotPasswordContent() {
  const searchParams = useSearchParams();
  const initialEmail = searchParams.get("email") || "";
  const errorParam = searchParams.get("error");

  const [email, setEmail] = useState(initialEmail);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(errorParam ? decodeURIComponent(errorParam) : null);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [devResetLink, setDevResetLink] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !email.includes("@")) {
      setError("Please provide a valid email address.");
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      if (isSupabaseConfigured()) {
        const client = supabaseClient();
        if (client) {
          const redirectTo = `${window.location.origin}/auth/callback?next=/reset-password`;
          const { error: resetError } = await client.auth.resetPasswordForEmail(email.trim(), {
            redirectTo,
          });
          if (resetError) throw new Error(resetError.message);
        }
      } else {
        // Local / demo mode fallback when Supabase is not connected
        setDevResetLink(`/reset-password?email=${encodeURIComponent(email.trim())}`);
      }

      setIsSubmitted(true);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to send reset email. Please try again.";
      setError(msg);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="w-full max-w-md bg-white rounded-3xl p-6 sm:p-9 shadow-xl border border-navy/10">
      {isSubmitted ? (
        <div className="text-center space-y-5 animate-in fade-in-0 duration-200">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-teal-100 text-teal-600 shadow-xs">
            <MailCheck size={28} />
          </div>

          <div>
            <h1 className="font-display text-2xl font-bold text-navy">Check your email</h1>
            <p className="mt-2 text-xs sm:text-sm text-ink/70 leading-relaxed">
              We&apos;ve sent a password reset link to:
              <br />
              <strong className="text-navy font-semibold">{email}</strong>
            </p>
          </div>

          <p className="text-xs text-ink/60 bg-ice p-3.5 rounded-2xl border border-navy/5 leading-relaxed text-left">
            Click the link in the email to set a new password. If you don&apos;t see it within a few minutes, check your spam or junk folder.
          </p>

          {devResetLink && (
            <div className="p-3.5 rounded-2xl bg-amber/15 border border-amber/30 text-left text-xs text-navy space-y-1.5">
              <p className="font-bold">Development Mode Notice:</p>
              <p className="text-[11px] text-ink/80">
                Supabase email delivery is not configured in this local environment. You can test the password reset flow directly using the link below:
              </p>
              <Link
                href={devResetLink}
                className="inline-flex items-center gap-1 font-bold text-teal-600 hover:text-teal underline pt-1"
              >
                <span>Continue to Set New Password</span>
                <ArrowRight size={13} />
              </Link>
            </div>
          )}

          <div className="pt-2 flex flex-col gap-2.5">
            <Button
              variant="outline"
              onClick={() => {
                setIsSubmitted(false);
                setDevResetLink(null);
              }}
              className="w-full"
            >
              Re-enter email address
            </Button>

            <Link
              href="/login"
              className="inline-flex items-center justify-center gap-1.5 w-full py-2 text-xs font-semibold text-ink/70 hover:text-navy transition-colors"
            >
              <ArrowLeft size={14} /> Back to Sign In
            </Link>
          </div>
        </div>
      ) : (
        <div>
          <div className="text-center mb-6">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-100 text-teal-600 mb-3 shadow-xs">
              <KeyRound size={22} />
            </div>
            <span className="font-display text-2xl font-bold text-navy">
              Votely<span className="text-teal">.</span>
            </span>
            <h1 className="mt-2 text-xl font-bold text-navy">Recover Your Account</h1>
            <p className="mt-1 text-xs sm:text-sm text-ink/65 leading-relaxed max-w-sm mx-auto">
              Enter your registered email address and we&apos;ll send you instructions to reset your password.
            </p>
          </div>

          {error && (
            <div className="mb-4">
              <Alert type="error" message={error} onDismiss={() => setError(null)} />
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <Input
              label="Email address"
              type="email"
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoFocus
            />

            <Button
              type="submit"
              isLoading={isLoading}
              className="w-full mt-2"
            >
              Send Reset Link <ArrowRight size={16} />
            </Button>
          </form>

          <div className="mt-6 pt-5 border-t border-navy/10 text-center">
            <Link
              href="/login"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink/70 hover:text-navy transition-colors"
            >
              <ArrowLeft size={14} /> Back to Sign In
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}

export default function ForgotPasswordPage() {
  return (
    <div className="min-h-screen bg-ice flex flex-col">
      <Navbar />
      <main className="flex-1 flex items-center justify-center p-4 sm:p-8">
        <Suspense fallback={<div className="text-center p-12 text-sm font-semibold text-navy">Loading...</div>}>
          <ForgotPasswordContent />
        </Suspense>
      </main>
    </div>
  );
}
