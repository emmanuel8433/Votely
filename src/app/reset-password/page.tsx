"use client";

import React, { useState, useEffect, Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Navbar } from "@/components/navigation/navbar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Alert } from "@/components/ui/notification";
import { isSupabaseConfigured, supabaseClient } from "@/lib/supabase/client";
import { Lock, CheckCircle2, ArrowRight, ShieldCheck, ArrowLeft } from "lucide-react";

function ResetPasswordContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const codeParam = searchParams.get("code");
  const errorParam = searchParams.get("error");
  const emailParam = searchParams.get("email");

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(errorParam ? decodeURIComponent(errorParam) : null);
  const [isSuccess, setIsSuccess] = useState(false);
  const [isSessionReady, setIsSessionReady] = useState(!isSupabaseConfigured());

  useEffect(() => {
    if (!isSupabaseConfigured()) {
      setIsSessionReady(true);
      return;
    }

    const client = supabaseClient();
    if (!client) return;

    // Handle PKCE code if directly sent to this page
    if (codeParam) {
      client.auth
        .exchangeCodeForSession(codeParam)
        .then(({ error: exchangeErr }) => {
          if (exchangeErr) {
            setError(exchangeErr.message);
          } else {
            setIsSessionReady(true);
          }
        })
        .catch((err) => {
          setError(err?.message || "Failed to establish password recovery session.");
        });
    } else {
      // Check existing session or listen to recovery event
      client.auth.getSession().then(({ data }) => {
        if (data?.session) {
          setIsSessionReady(true);
        }
      });
    }

    const {
      data: { subscription },
    } = client.auth.onAuthStateChange((event, session) => {
      if (event === "PASSWORD_RECOVERY" || session) {
        setIsSessionReady(true);
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  }, [codeParam]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password || password.length < 6) {
      setError("Password must be at least 6 characters long.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match. Please ensure both fields are identical.");
      return;
    }

    setIsLoading(true);
    setError(null);

    try {
      if (isSupabaseConfigured()) {
        const client = supabaseClient();
        if (client) {
          const { error: updateError } = await client.auth.updateUser({
            password,
          });
          if (updateError) throw new Error(updateError.message);
        }
      }

      setIsSuccess(true);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to update password. Please try again or request a new reset link.";
      setError(msg);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="w-full max-w-md bg-white rounded-3xl p-6 sm:p-9 shadow-xl border border-navy/10">
      {isSuccess ? (
        <div className="text-center space-y-5 animate-in fade-in-0 duration-200">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-teal-100 text-teal-600 shadow-xs">
            <CheckCircle2 size={32} />
          </div>

          <div>
            <h1 className="font-display text-2xl font-bold text-navy">Password Updated!</h1>
            <p className="mt-2 text-xs sm:text-sm text-ink/70 leading-relaxed">
              Your password has been changed successfully. You can now use your new password to sign in.
            </p>
          </div>

          <div className="pt-3">
            <Link href="/login" className="block w-full">
              <Button size="lg" className="w-full">
                Proceed to Sign In <ArrowRight size={16} />
              </Button>
            </Link>
          </div>
        </div>
      ) : (
        <div>
          <div className="text-center mb-6">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-100 text-teal-600 mb-3 shadow-xs">
              <Lock size={22} />
            </div>
            <span className="font-display text-2xl font-bold text-navy">
              Votely<span className="text-teal">.</span>
            </span>
            <h1 className="mt-2 text-xl font-bold text-navy">Set New Password</h1>
            <p className="mt-1 text-xs sm:text-sm text-ink/65 leading-relaxed">
              {emailParam ? (
                <>For account: <strong className="text-navy">{emailParam}</strong></>
              ) : (
                "Please enter and confirm your new secure password."
              )}
            </p>
          </div>

          {error && (
            <div className="mb-4">
              <Alert type="error" message={error} onDismiss={() => setError(null)} />
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <Input
              label="New password"
              type="password"
              placeholder="••••••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={6}
              hint="Must be at least 6 characters"
              autoFocus
            />

            <Input
              label="Confirm new password"
              type="password"
              placeholder="••••••••••••"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
              minLength={6}
            />

            <Button
              type="submit"
              isLoading={isLoading}
              className="w-full mt-2"
            >
              Update Password <ArrowRight size={16} />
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

export default function ResetPasswordPage() {
  return (
    <div className="min-h-screen bg-ice flex flex-col">
      <Navbar />
      <main className="flex-1 flex items-center justify-center p-4 sm:p-8">
        <Suspense fallback={<div className="text-center p-12 text-sm font-semibold text-navy">Loading...</div>}>
          <ResetPasswordContent />
        </Suspense>
      </main>
    </div>
  );
}
