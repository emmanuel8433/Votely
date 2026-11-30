"use client";

import React, { useState, useRef, useEffect } from "react";
import Link from "next/link";
import { useRouter, usePathname } from "next/navigation";
import { Clock, LogOut } from "lucide-react";

interface UserProfileMenuProps {
  user: {
    full_name?: string | null;
    email?: string | null;
    role?: string | null;
  };
  onSignOut: () => void;
  historyHref?: string;
  avatarClassName?: string;
  align?: "right" | "left";
}

function formatDisplayName(name?: string | null, email?: string | null): string {
  if (name && name.trim()) {
    const trimmed = name.trim();
    // If name is ALL CAPS and longer than 1 character, convert to Title Case (e.g., CHURCHILL -> Churchill)
    if (trimmed === trimmed.toUpperCase() && trimmed.length > 1) {
      return trimmed
        .toLowerCase()
        .split(" ")
        .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
        .join(" ");
    }
    return trimmed;
  }
  if (email && email.trim()) {
    const prefix = email.split("@")[0];
    return prefix.charAt(0).toUpperCase() + prefix.slice(1);
  }
  return "User";
}

export function UserProfileMenu({
  user,
  onSignOut,
  historyHref,
  avatarClassName = "bg-teal-100 text-teal-600 font-bold",
  align = "right",
}: UserProfileMenuProps) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const pathname = usePathname();

  const displayName = formatDisplayName(user.full_name, user.email);
  const userInitial = displayName ? displayName.charAt(0).toUpperCase() : "U";
  const userEmail = user.email || "";

  // Close when clicking outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setIsOpen(false);
      }
    }

    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
      document.addEventListener("keydown", handleKeyDown);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  // Determine history destination
  const effectiveHistoryHref =
    historyHref || (user.role === "org_admin" ? "/admin" : "/vote#history");

  const handleHistoryClick = (e: React.MouseEvent) => {
    setIsOpen(false);
    if (effectiveHistoryHref.includes("#")) {
      const [path, hash] = effectiveHistoryHref.split("#");
      if (pathname === path || (path === "/vote" && pathname.startsWith("/vote"))) {
        const el = document.getElementById(hash);
        if (el) {
          e.preventDefault();
          el.scrollIntoView({ behavior: "smooth" });
          window.location.hash = hash;
          return;
        }
      }
    }
    router.push(effectiveHistoryHref);
  };

  const handleSignOutClick = () => {
    setIsOpen(false);
    onSignOut();
  };

  return (
    <div className="relative inline-block text-left shrink-0" ref={containerRef}>
      {/* Trigger: User avatar circle icon */}
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className="flex items-center justify-center rounded-full transition-all focus:outline-none focus:ring-2 focus:ring-teal/50 hover:ring-2 hover:ring-teal/30 cursor-pointer shadow-2xs select-none"
        aria-expanded={isOpen}
        aria-haspopup="menu"
        aria-label={`User menu for ${displayName}`}
        title={displayName}
      >
        <span
          className={`flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-full text-xs sm:text-sm shrink-0 transition-transform active:scale-95 ${avatarClassName}`}
        >
          {userInitial}
        </span>
      </button>

      {/* Profile Card Dropdown */}
      {isOpen && (
        <div
          role="menu"
          aria-orientation="vertical"
          className={`absolute ${
            align === "right" ? "right-0" : "left-0"
          } top-full mt-2 w-64 rounded-2xl bg-white border border-navy/10 shadow-xl shadow-navy/10 overflow-hidden z-50 animate-in fade-in-0 zoom-in-95 duration-150`}
        >
          {/* Header with Name & Email */}
          <div className="px-5 pt-4 pb-3.5">
            <h3 className="font-bold text-navy text-[17px] leading-snug truncate" title={displayName}>
              {displayName}
            </h3>
            {userEmail ? (
              <p className="text-sm text-ink/65 truncate mt-0.5" title={userEmail}>
                {userEmail}
              </p>
            ) : null}
          </div>

          {/* Divider */}
          <div className="border-t border-navy/10" />

          {/* Menu Options */}
          <div className="p-2 space-y-1">
            {/* My History Option */}
            <button
              type="button"
              role="menuitem"
              onClick={handleHistoryClick}
              className="w-full flex items-center gap-3.5 px-3 py-2.5 text-[15px] font-normal text-slate-700 hover:text-navy hover:bg-ice/70 rounded-xl transition-colors text-left group cursor-pointer"
            >
              <Clock
                size={18}
                className="text-slate-600 group-hover:text-navy transition-colors shrink-0"
                strokeWidth={2}
              />
              <span>My History</span>
            </button>

            {/* Sign Out Option */}
            <button
              type="button"
              role="menuitem"
              onClick={handleSignOutClick}
              className="w-full flex items-center gap-3.5 px-3 py-2.5 text-[15px] font-normal text-[#8a2b2b] hover:text-[#722121] hover:bg-red-50/70 rounded-xl transition-colors text-left group cursor-pointer"
            >
              <LogOut
                size={18}
                className="text-[#8a2b2b] group-hover:text-[#722121] transition-colors shrink-0"
                strokeWidth={2}
              />
              <span>Sign Out</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
