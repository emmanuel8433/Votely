# Votely

Online election platform built with **Next.js 16 (App Router)**, **React 18**, **Tailwind CSS**, **Supabase**, and **Nodemailer**.

## Features

- **Organization & Election Management:** Create elections with scheduling (`draft`, `scheduled`, `active`, `completed`, `cancelled`), positions, and candidates with manifestos/bios.
- **Eligible Voter Roster:**
  - Add individual voters (email, optional name, optional staff/student/member ID).
  - Bulk import via CSV upload or direct paste (supports Google Forms exports and ignores `Timestamp` columns).
  - **Optional Master List Cross-Check:** Upload an authoritative Master List (columns in any arrangement, with or without headers) to compare against Google Form responses before importing. Voters whose email matches on both files (or whose ID + name match when the Master List has no email) are pre-selected as **Verified**; duplicate IDs, Gmail/alias duplicates (`+tag` and dots), unmatched entries, and mismatches are flagged for admin review.
  - Temporarily block/unblock voters, bulk delete unvoted entries, and search by name, email, or ID.
- **Voting Link Invites:** Send election voting links via Gmail SMTP (`nodemailer`) to all eligible voters, uninvited voters, unvoted voters (reminders), or selected voters. Blocked voters are automatically excluded.
- **Authentication & Access Control:** Email/password and Google OAuth via Supabase Auth, role-based access (`org_admin` and `voter`), rate limiting, and Row Level Security (RLS).
- **Secret Ballot Flow & Results:** Participation and ballot choices are stored separately; `ballots` has no voter ID. Results can be kept private for admins or published to voters and the public.

> **Ballot secrecy note:** Participation and ballot choices are separate tables (`ballots` has no voter ID). However, timing correlation and DB-admin access can still link a voter to a ballot, so this is not cryptographic anonymity.

## Tech Stack

- **Framework:** Next.js `^16.5.0` (App Router, Turbopack)
- **UI:** React `18.3.1`, Tailwind CSS `3.4.12`, Lucide Icons
- **Database & Auth:** Supabase (`@supabase/supabase-js`, `@supabase/ssr`)
- **Email:** Nodemailer `^10.6.3` (Gmail SMTP)
- **Language:** TypeScript `5.6.2`

## Getting Started (Windows PowerShell)

### 1. Install dependencies

```powershell
npm install
```

### 2. Configure environment variables

Create a `.env` or `.env.local` file in the project root with the variables you need:

```env
# Supabase (required for persistent storage & auth)
NEXT_PUBLIC_SUPABASE_URL=your_supabase_project_url
NEXT_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key
SUPABASE_SERVICE_ROLE_KEY=your_supabase_service_role_key

# Optional: Google OAuth client ID
NEXT_PUBLIC_GOOGLE_CLIENT_ID=your_google_client_id

# Optional: App origin used in emailed voting links (recommended in production)
NEXT_PUBLIC_SITE_URL=http://localhost:3000

# Optional: Gmail SMTP for sending voting link emails
GMAIL_USER=your_gmail_address@gmail.com
GMAIL_APP_PASSWORD=your_gmail_app_password
EMAIL_FROM="Votely Elections <your_gmail_address@gmail.com>"
```

### 3. Run Supabase migrations

In your Supabase project's **SQL Editor**, run the migration files in order:

1. `supabase/migrations/0001_core.sql` — Core tables, RLS policies, and `cast_ballot` RPC.
2. `supabase/migrations/0002_fix_constraints.sql` — Ensures primary key constraint on `participation(election_id, voter_id)` to prevent double-voting race conditions.
3. `supabase/migrations/0003_voter_blocking.sql` — Adds `is_blocked` to `eligible_voters`.
4. `supabase/migrations/0004_voter_invites.sql` — Adds `last_invited_at` and `invite_count` tracking to `eligible_voters`.
5. `supabase/migrations/0005_voter_external_id.sql` — Adds `external_id` and `normalized_email` columns with per-election unique indexes on `eligible_voters`.

### 4. Start the development server

```powershell
npm run dev
```

Open `http://localhost:3000` in your browser.

## Available Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Start the Next.js development server |
| `npm run build` | Build the production bundle |
| `npm run start` | Start the production server |
| `npm run lint` | Run ESLint on `src/` |
| `npm run typecheck` | Run TypeScript type checking (`tsc --noEmit`) |

## Project Structure

```text
src/
├── app/
│   ├── admin/                # Admin dashboard, election creation, management & results
│   ├── api/                  # Route handlers (auth sync, elections, voters, invites, vote, results)
│   ├── auth/callback/        # OAuth callback handler
│   ├── login/, register/     # Auth & voter registration pages
│   ├── results/[id]/         # Public results page
│   └── vote/                 # Voter portal, join link, ballot & receipt pages
├── components/
│   ├── admin/                # CandidateModal, VoterImportModal (Master List reconciliation)
│   ├── navigation/           # Navbar and profile menu
│   ├── ui/                   # Reusable buttons, inputs, modals, badges, alerts
│   └── voter/                # CandidateCard, SecretBallotBanner, registration form
└── lib/
    ├── auth/                 # Server auth & org-admin checks
    ├── email/                # Gmail SMTP voting link sender
    ├── security/             # Rate limiting, email/ID/name normalization & validation
    ├── supabase/             # Browser, server, and admin Supabase clients
    ├── voters/               # Flexible CSV parser & Master List reconciliation engine
    ├── store.ts              # Client data store
    └── types.ts              # Shared TypeScript interfaces
supabase/
└── migrations/               # Sequential SQL migrations (0001–0005)
```
