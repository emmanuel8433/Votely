"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Navbar } from "@/components/navigation/navbar";
import { ArrowRight, Lock } from "lucide-react";

const capabilities = [
  {
    title: "Build elections in minutes",
    description:
      "Configure multiple positions, candidate manifestos, and voting windows with automatic open and close.",
  },
  {
    title: "Enforce voter eligibility",
    description:
      "Enroll voters individually or import rosters via CSV. Each verified email is guaranteed one ballot.",
  },
  {
    title: "Guaranteed ballot secrecy",
    description:
      "Participation and ballot choices live in disconnected database tables. Admins see turnout, never voter choices.",
  },
  {
    title: "Duplicate ballot rejection",
    description:
      "Database-level constraints instantly reject multiple submissions and votes outside the election window.",
  },
  {
    title: "Certified, instant results",
    description:
      "Real-time turnout tracking, vote distributions, winner determination, and tie handling ready to publish.",
  },
  {
    title: "Strict tenant isolation",
    description:
      "Row-level security ensures each organisation's voters, candidates, and ballots remain strictly confidential.",
  },
];

const steps = [
  {
    title: "Register your organisation",
    description:
      "Create an isolated tenant workspace and configure administrators and governance defaults.",
  },
  {
    title: "Add positions and candidates",
    description:
      "Specify offices, register candidates with photos and manifestos, and set voting dates.",
  },
  {
    title: "Enroll voters and open the ballot",
    description:
      "Import your eligible voter roster via CSV so verified voters can cast confidential ballots.",
  },
  {
    title: "Audit turnout and publish results",
    description:
      "Review participation metrics, verify zero duplicate ballots, and publish certified tallies.",
  },
];

const previewCandidates = [
  {
    name: "Amara Okafor",
    initial: "A",
    manifesto: "24/7 campus library access & student emergency welfare fund",
  },
  {
    name: "Tunde Bello",
    initial: "T",
    manifesto: "Subsidized transit passes & student sustainability grants",
  },
  {
    name: "Grace Eze",
    initial: "G",
    manifesto: "Affordable dining plans & STEM mentorship network",
  },
];

export default function Home() {
  const [selectedCandidate, setSelectedCandidate] = useState<string>("Amara Okafor");

  useEffect(() => {
    const targets = Array.from(document.querySelectorAll<HTMLElement>("[data-reveal]"));
    if (targets.length === 0) return;

    if (typeof IntersectionObserver === "undefined") {
      targets.forEach((el) => el.classList.add("is-visible"));
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12, rootMargin: "0px 0px -40px 0px" }
    );

    targets.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, []);

  return (
    <div className="min-h-screen bg-white text-ink flex flex-col">
      <Navbar />

      <main className="flex-1">
        {/* Hero Section */}
        <section className="bg-navy text-white overflow-hidden w-full">
          <div className="mx-auto grid max-w-7xl items-center gap-10 lg:gap-14 px-4 py-14 sm:px-6 sm:py-20 md:grid-cols-2 md:py-28">
            <div className="space-y-6 w-full min-w-0">
              <h1 className="reveal-up font-display text-4xl sm:text-5xl md:text-6xl lg:text-7xl font-bold leading-[0.98] tracking-[-0.03em] break-words">
                Modern elections. Trusted results.
              </h1>

              <p className="reveal-up reveal-delay-1 max-w-lg text-base sm:text-lg text-white/90 leading-relaxed break-words">
                Votely gives universities, associations, and organisations a secure, transparent, and
                verifiable way to run online elections and publish certified outcomes.
              </p>

              <div className="reveal-up reveal-delay-2 flex flex-col sm:flex-row gap-3 pt-2 w-full">
                <Link
                  href="/register"
                  className="rounded-full bg-amber px-7 py-3.5 font-bold text-navy hover:brightness-95 transition-colors flex items-center justify-center gap-2 w-full sm:w-auto text-base text-center"
                >
                  <span>Register organisation</span>
                  <ArrowRight size={17} className="shrink-0" />
                </Link>
                <Link
                  href="/vote"
                  className="rounded-full border border-white/25 px-7 py-3.5 font-semibold text-white hover:bg-white/10 transition-colors text-center w-full sm:w-auto text-base"
                >
                  Explore Voter Experience
                </Link>
              </div>
            </div>

            {/* Interactive Ballot UI Fragment */}
            <div
              data-ui="true"
              className="reveal-up reveal-delay-3 rounded-3xl bg-white p-5 sm:p-7 text-ink w-full min-w-0 max-w-full"
              aria-label="Sample interactive ballot"
            >
              <div className="flex items-center justify-between pb-3.5 border-b border-navy/10 gap-2">
                <div className="min-w-0 flex-1">
                  <p className="font-display text-lg sm:text-xl font-bold text-navy truncate">
                    Student Union Election 2027
                  </p>
                  <p className="text-xs text-ink-muted truncate">
                    Position: President • Select one candidate
                  </p>
                </div>
                <span className="shrink-0 rounded-full bg-teal-100 text-teal-600 px-3 py-1 text-xs font-bold">
                  Active Demo
                </span>
              </div>

              <div className="mt-4 space-y-2.5" role="radiogroup" aria-label="Presidential candidates">
                {previewCandidates.map((cand) => {
                  const isSelected = selectedCandidate === cand.name;
                  return (
                    <button
                      key={cand.name}
                      type="button"
                      role="radio"
                      aria-checked={isSelected}
                      onClick={() => setSelectedCandidate(cand.name)}
                      className={`w-full text-left flex items-start gap-3 rounded-2xl border-2 p-3.5 transition-colors ${
                        isSelected
                          ? "border-teal bg-teal-100/35"
                          : "border-ice bg-white hover:bg-ice/60 hover:border-navy/15"
                      }`}
                    >
                      <span
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-bold transition-colors ${
                          isSelected ? "bg-teal-600 text-white" : "bg-ice text-navy"
                        }`}
                      >
                        {cand.initial}
                      </span>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-navy text-sm truncate">{cand.name}</span>
                          {isSelected && (
                            <span className="text-xs font-bold text-teal-600 shrink-0">
                              Selected
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-ink-muted mt-0.5 leading-snug break-words">
                          {cand.manifesto}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="mt-4 pt-3.5 border-t border-navy/10 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                <span className="text-xs text-ink-muted flex items-center gap-1.5 justify-center sm:justify-start">
                  <Lock size={14} className="text-teal-600 shrink-0" />
                  <span>Choices are 100% private &amp; sealed</span>
                </span>
                <Link
                  href="/vote"
                  className="rounded-full bg-navy px-5 py-2.5 text-xs font-bold text-white hover:bg-navy-800 transition-colors w-full sm:w-auto text-center"
                >
                  Cast Real Ballot <ArrowRight size={13} className="inline ml-1" />
                </Link>
              </div>
            </div>
          </div>
        </section>

        {/* Capabilities — Editorial Asymmetric Layout */}
        <section id="features" className="bg-ice py-24 sm:py-32">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 grid gap-12 lg:grid-cols-12 lg:gap-16 items-start">
            <div data-reveal className="lg:col-span-5 lg:sticky lg:top-24 space-y-4">
              <h2 className="font-display text-3xl sm:text-4xl md:text-5xl font-bold text-navy leading-[1.02] tracking-[-0.02em]">
                Built for ballot integrity.
              </h2>
              <p className="text-base sm:text-lg text-ink leading-relaxed max-w-md">
                Everything required to run trustworthy elections without operational complexity.
              </p>
            </div>

            <div className="lg:col-span-7 grid gap-6 sm:grid-cols-2">
              {capabilities.map((item, idx) => (
                <div
                  key={item.title}
                  data-reveal
                  style={{ animationDelay: `${(idx % 4) * 70}ms` }}
                  className="bg-white rounded-2xl p-6 sm:p-7 space-y-3"
                >
                  <h3 className="font-display text-xl font-bold text-navy leading-snug">
                    {item.title}
                  </h3>
                  <p className="text-base leading-relaxed text-ink">{item.description}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* How It Works — Horizontal Editorial Rows */}
        <section id="how" className="py-24 sm:py-32 bg-white">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 space-y-14">
            <div data-reveal className="max-w-2xl space-y-3">
              <h2 className="font-display text-3xl sm:text-4xl md:text-5xl font-bold text-navy leading-[1.02] tracking-[-0.02em]">
                How Votely works.
              </h2>
              <p className="text-base sm:text-lg text-ink leading-relaxed">
                Four deliberate steps from registration to certified outcome.
              </p>
            </div>

            <ol className="space-y-4 list-none p-0 m-0">
              {steps.map((step, i) => (
                <li
                  key={step.title}
                  data-reveal
                  style={{ animationDelay: `${i * 70}ms` }}
                  className={`grid gap-4 md:grid-cols-12 items-baseline rounded-2xl px-6 py-7 sm:px-8 ${
                    i % 2 === 0 ? "bg-ice" : "bg-white"
                  }`}
                >
                  <h3 className="md:col-span-5 font-display text-xl sm:text-2xl font-bold text-navy leading-snug">
                    {step.title}
                  </h3>
                  <p className="md:col-span-7 text-base sm:text-lg text-ink leading-relaxed">
                    {step.description}
                  </p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* Ready to Start CTA */}
        <section className="bg-navy py-24 sm:py-32 text-white overflow-hidden w-full">
          <div data-reveal className="mx-auto max-w-4xl px-4 sm:px-6 text-center space-y-6">
            <h2 className="font-display text-3xl sm:text-4xl md:text-5xl font-bold leading-[1.02] tracking-[-0.02em] break-words">
              Ready to modernize your elections?
            </h2>
            <p className="max-w-xl mx-auto text-base sm:text-lg text-white/90 leading-relaxed break-words">
              Start building your first election now. Free setup, no credit card required.
            </p>
            <div className="flex flex-col sm:flex-row justify-center gap-3 pt-2 w-full">
              <Link
                href="/register"
                className="rounded-full bg-amber px-7 py-3.5 font-bold text-navy hover:brightness-95 transition-colors text-center w-full sm:w-auto text-base"
              >
                Get Started with Votely
              </Link>
              <Link
                href="/login"
                className="rounded-full border border-white/25 px-7 py-3.5 font-semibold text-white hover:bg-white/10 transition-colors text-center w-full sm:w-auto text-base"
              >
                Sign In
              </Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="bg-white py-12 sm:py-16 px-4 sm:px-6">
        <div className="mx-auto max-w-7xl flex flex-col sm:flex-row items-start sm:items-end justify-between gap-6">
          <p className="font-display text-4xl sm:text-5xl font-bold text-navy tracking-tight">
            Votely<span className="text-teal">.</span>
          </p>
          <p className="text-sm text-ink-muted">
            Secure, verifiable online elections for organisations and universities.
          </p>
        </div>
      </footer>
    </div>
  );
}
