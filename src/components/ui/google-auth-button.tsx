"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import { isSupabaseConfigured, supabaseClient } from "@/lib/supabase/client";
import { store } from "@/lib/store";

declare global {
  interface Window {
    google?: any;
  }
}

interface GoogleAuthButtonProps {
  text?: string;
  redirectTo?: string;
  onError?: (error: string) => void;
  className?: string;
  disabled?: boolean;
  role?: "voter" | "org_admin";
}

export function GoogleAuthButton({
  text = "Continue with Google",
  redirectTo,
  onError,
  className = "",
  disabled = false,
  role = "voter",
}: GoogleAuthButtonProps) {
  const router = useRouter();
  const [isLoading, setIsLoading] = useState(false);

  // Ref to hold the OAuth2 token client (popup flow)
  const tokenClientRef = useRef<any>(null);

  // Helper to determine target redirect path
  const getTargetPath = useCallback((): string => {
    let target = redirectTo;
    if (!target && typeof window !== "undefined") {
      try {
        const pending = localStorage.getItem("votely_pending_election");
        if (pending) target = `/vote/${pending}`;
      } catch {
        // ignore
      }
    }
    return target || "/vote";
  }, [redirectTo]);

  // Core sign-in handler: accepts a Google ID token and signs in via Supabase
  const signInWithIdToken = useCallback(
    async (idToken: string) => {
      setIsLoading(true);
      try {
        const client = supabaseClient();
        if (!client) throw new Error("Supabase client unavailable.");

        const { data, error } = await client.auth.signInWithIdToken({
          provider: "google",
          token: idToken,
        });

        if (error) throw new Error(error.message);
        if (!data?.user) throw new Error("No user returned from Google authentication.");

        const user = data.user;
        const authName =
          user.user_metadata?.full_name ||
          user.user_metadata?.name ||
          (user.email ? user.email.split("@")[0] : "Voter");
        const authEmail = user.email || "";

        const syncHeaders: Record<string, string> = { "Content-Type": "application/json" };
        if (data.session?.access_token) {
          syncHeaders.Authorization = `Bearer ${data.session.access_token}`;
        }
        await fetch("/api/auth/sync", {
          method: "POST",
          headers: syncHeaders,
          body: JSON.stringify({}),
        });

        store.registerAccount({ email: authEmail, role: "voter", full_name: authName });
        store.setCurrentUser({ id: user.id, email: authEmail, full_name: authName, role: "voter" });
        store.setOrganization({ id: "", name: "Organisation Workspace", type: "General", status: "active" });

        const target = getTargetPath();
        router.push(`/login?role=voter&auth=oauth_success&redirect=${encodeURIComponent(target)}`);
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "Failed to sign in with Google.";
        if (onError) onError(msg);
        setIsLoading(false);
      }
    },
    [getTargetPath, onError, router]
  );

  // Handle Google One Tap credential response (ID token)
  const handleCredentialResponse = useCallback(
    async (response: { credential?: string }) => {
      if (!response?.credential) return;
      await signInWithIdToken(response.credential);
    },
    [signInWithIdToken]
  );

  // Handle OAuth2 token client response (popup flow — shows votelysystem.vercel.app)
  const handleTokenResponse = useCallback(
    async (tokenResponse: any) => {
      if (tokenResponse?.error) {
        const msg = tokenResponse.error_description || tokenResponse.error || "Google sign-in cancelled.";
        if (onError) onError(msg);
        setIsLoading(false);
        return;
      }

      // The OAuth2 implicit flow returns an id_token when openid scope is requested
      const idToken: string | undefined = tokenResponse?.id_token;

      if (idToken) {
        await signInWithIdToken(idToken);
        return;
      }

      // Fallback: if no id_token returned (some browsers), use Supabase OAuth redirect
      try {
        const client = supabaseClient();
        if (client) {
          const origin =
            typeof window !== "undefined" && window.location.origin
              ? window.location.origin.replace(/\/+$/, "")
              : "https://votelysystem.vercel.app";

          const callbackUrl = `${origin}/auth/callback?role=voter&next=${encodeURIComponent(getTargetPath())}`;
          const { error } = await client.auth.signInWithOAuth({
            provider: "google",
            options: {
              redirectTo: callbackUrl,
              queryParams: { access_type: "offline", prompt: "select_account" },
            },
          });
          if (error) throw new Error(error.message);
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "Failed to authenticate with Google.";
        if (onError) onError(msg);
        setIsLoading(false);
      }
    },
    [signInWithIdToken, onError, getTargetPath]
  );

  // Load GIS script and initialize both the ID token flow (One Tap) and the OAuth2 token client (popup)
  useEffect(() => {
    const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID?.trim();
    if (!clientId || typeof window === "undefined") return;

    let isMounted = true;

    const initGIS = () => {
      if (!window.google?.accounts || !isMounted) return;

      try {
        // 1. Initialize One Tap ID token flow (for returning users)
        if (window.google.accounts.id) {
          window.google.accounts.id.initialize({
            client_id: clientId,
            callback: handleCredentialResponse,
            auto_select: false,
            cancel_on_tap_outside: true,
          });
          window.google.accounts.id.prompt();
        }

        // 2. Initialize OAuth2 token client for POPUP flow
        //    - Opens a popup directly on votelysystem.vercel.app
        //    - Google account chooser shows "continue to votelysystem.vercel.app"
        //    - Returns id_token (via openid scope) to our domain — Supabase domain never shown
        if (window.google.accounts.oauth2) {
          tokenClientRef.current = window.google.accounts.oauth2.initTokenClient({
            client_id: clientId,
            scope: "openid profile email",
            callback: handleTokenResponse,
            prompt: "select_account",
          });
        }
      } catch (err) {
        console.warn("GIS init warning:", err);
      }
    };

    if (window.google?.accounts) {
      initGIS();
    } else {
      const scriptId = "google-gsi-client";
      let script = document.getElementById(scriptId) as HTMLScriptElement | null;
      if (!script) {
        script = document.createElement("script");
        script.id = scriptId;
        script.src = "https://accounts.google.com/gsi/client";
        script.async = true;
        script.defer = true;
        document.head.appendChild(script);
      }
      script.addEventListener("load", () => {
        if (isMounted) initGIS();
      });
    }

    return () => {
      isMounted = false;
    };
  }, [handleCredentialResponse, handleTokenResponse]);

  // Button click: open the Google account chooser popup on votelysystem.vercel.app
  const handleGoogleAuth = useCallback(async () => {
    if (disabled || isLoading) return;

    // Primary: OAuth2 popup — shows "continue to votelysystem.vercel.app"
    if (tokenClientRef.current) {
      setIsLoading(true);
      try {
        tokenClientRef.current.requestAccessToken({ prompt: "select_account" });
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "Failed to open Google sign-in.";
        if (onError) onError(msg);
        setIsLoading(false);
      }
      return;
    }

    // Fallback: Supabase OAuth redirect (used only when GIS script not loaded)
    setIsLoading(true);
    try {
      const targetPath = getTargetPath();

      if (isSupabaseConfigured()) {
        const client = supabaseClient();
        if (client) {
          const origin =
            typeof window !== "undefined" && window.location.origin
              ? window.location.origin.replace(/\/+$/, "")
              : "https://votelysystem.vercel.app";

          const callbackUrl = `${origin}/auth/callback?role=voter&next=${encodeURIComponent(targetPath)}`;
          const { error } = await client.auth.signInWithOAuth({
            provider: "google",
            options: {
              redirectTo: callbackUrl,
              queryParams: { access_type: "offline", prompt: "select_account" },
            },
          });
          if (error) throw new Error(error.message);
          return;
        }
      }

      // Offline demo fallback
      const demoEmail = "voter.google@example.edu";
      const demoName = "Google Verified Voter";
      store.registerAccount({ email: demoEmail, role: "voter", full_name: demoName });
      store.setCurrentUser({ id: `voter-google-${Date.now()}`, email: demoEmail, full_name: demoName, role: "voter" });
      router.push(`/login?role=voter&auth=oauth_success&redirect=${encodeURIComponent(targetPath)}`);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to authenticate with Google.";
      if (onError) onError(msg);
      setIsLoading(false);
    }
  }, [disabled, isLoading, getTargetPath, onError, router]);

  return (
    <button
      type="button"
      onClick={handleGoogleAuth}
      disabled={disabled || isLoading}
      className={[
        "w-full flex items-center justify-center gap-3",
        "py-2.5 px-4 rounded-full",
        "bg-white border border-navy/15",
        "text-navy font-semibold text-sm",
        "hover:bg-slate-50 active:bg-slate-100",
        "transition-all duration-150 shadow-sm hover:shadow",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal focus-visible:ring-offset-2",
        "disabled:opacity-60 disabled:cursor-not-allowed",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      aria-label="Continue with Google"
    >
      {isLoading ? (
        <div className="h-4 w-4 rounded-full border-2 border-teal border-t-transparent animate-spin shrink-0" />
      ) : (
        <svg className="h-5 w-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
          <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
          <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
          <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
          <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
        </svg>
      )}
      <span className="truncate">{isLoading ? "Connecting..." : text}</span>
    </button>
  );
}
