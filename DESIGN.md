# Votely — Design System

## Color Tokens (`src/app/globals.css` & `tailwind.config.js`)
| Token | CSS Variable | Value | Role |
|---|---|---|---|
| Ground | `--color-ground` | `#FFFFFF` | Primary page background |
| Surface | `--color-surface` (`ice`) | `#EEF4F8` | Tonal section & card separation |
| Navy | `--color-navy` | `#0B2545` | Primary brand dark ground & primary actions |
| Navy 800 / 700 | `--color-navy-800` / `--color-navy-700` | `#13315C` / `#1D4577` | Hover/active dark surfaces |
| Teal | `--color-teal` | `#13A89E` | Interactive selection accent & focus ring |
| Teal 600 | `--color-teal-600` | `#0B7069` | WCAG AA accessible teal text & winner badge |
| Teal 100 | `--color-teal-100` | `#D5F2EF` | Soft teal badge & secondary surface |
| Amber | `--color-amber` | `#F2B134` | High-contrast primary CTA on dark navy |
| Ink | `--color-ink` | `#1B2A3A` | Primary body copy |
| Ink Muted | `--color-ink-muted` | `#4A5A6A` | Secondary captions & hints (7.09:1 on white) |

## Typography (`src/app/layout.tsx`)
- **Display:** `Fraunces` (`--font-display`)
- **Sans:** `Manrope` (`--font-sans`)

## Component & Layout Rules
- **Buttons:** Flat, single fill color, `rounded-full` pill shape, no resting shadows (`src/components/ui/button.tsx`).
- **Navigation:** Solid `bg-white` bar without backdrop blur (`src/components/navigation/navbar.tsx`).
- **Landing Page (`src/app/page.tsx`):** No eyebrow pills, no index numbers, no icon-topped card grids, no resting shadows; surface separation via background tone (`navy`, `ice`, `white`); interactive ballot preview marked `data-ui="true"` with native `<button role="radio">` controls.
- **Accessibility & Motion:** `:focus-visible` 3px teal outline, WCAG AA text contrast, and global `@media (prefers-reduced-motion: reduce)` fallback in `src/app/globals.css`.
