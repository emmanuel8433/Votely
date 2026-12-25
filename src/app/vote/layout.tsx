"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { store } from "@/lib/store";
import { ShieldCheck, Vote } from "lucide-react";
import { UserProfileMenu } from "@/components/navigation/user-profile-menu";

export default function VoterLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [user, setUser] = useState(store.getCurrentUser());
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);

  useEffect(() => {
    async function initVoter() {
      const currentUser = await store.initAuth();
      // Guard: Require authenticated voter
      if (!currentUser.email) {
        router.replace("/login?role=voter");
        return;
      }
      await store.syncUserSession();
      setUser(store.getCurrentUser());
      setIsCheckingAuth(false);
    }
    initVoter();
  }, [router]);

  const handleSignOut = () => {
    store.signOut();
    setUser(store.getCurrentUser());
    router.replace("/login?role=voter");
  };

  if (isCheckingAuth) {
    return (
      <div className="min-h-screen bg-ice flex flex-col items-center justify-center p-6 text-center">
        <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-100 text-teal-600 mb-4 animate-pulse">
          <Vote size={26} />
        </div>
        <h2 className="text-lg font-bold text-navy">Verifying Voter Access...</h2>
        <p className="text-xs text-ink/60 mt-1">Authenticating voter credentials</p>
      </div>
    );
  }


  return (
    <div className="min-h-screen bg-ice flex flex-col text-ink print:min-h-0 print:bg-white print:block">
      {/* Voter Portal Top Navigation */}
      <header className="sticky top-0 z-40 border-b border-navy/10 bg-white shadow-2xs print:hidden">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3 sm:px-6">
          <Link
            href="/vote"
            className="flex items-center gap-1.5 font-display text-2xl font-bold text-navy tracking-tight shrink-0"
          >
            Votely<span className="text-teal">.</span>
          </Link>

          <UserProfileMenu
            user={user}
            onSignOut={handleSignOut}
            historyHref="/vote#history"
          />
        </div>
      </header>

      {/* Main Ballot Surface */}
      <main className="flex-1 mx-auto w-full max-w-5xl px-4 py-6 sm:py-8 sm:px-6 print:max-w-none print:p-0">
        {children}
      </main>

      <footer className="border-t border-navy/10 bg-white py-6 text-center text-xs text-ink-muted print:hidden">
        <div className="flex items-center justify-center gap-1.5 px-4">
          <ShieldCheck size={14} className="text-teal-600 shrink-0" />
          <span className="break-words">
            Votely Ballot Secrecy Architecture • Cryptographically Isolated Ballots
          </span>
        </div>
      </footer>
    </div>
  );
}
