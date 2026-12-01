# CoreRaster

CoreRaster is an academic full-stack CPU and GPU hardware e-commerce storefront and diagnostic suite built for CS101 (Introduction to IT) at VNUHCM University of Science. The application operates as a non-commercial demonstration platform with simulated checkout and payment flows.

## Core Capabilities

| Area | Implemented Functionality |
| :--- | :--- |
| Storefront & Catalog | Hero showcase with 5 featured CPUs and 5 featured GPUs, `/cpu` (`88` retail models) and `/gpu` (`21` retail series, `232` AIB variants including `45` Limited Edition) catalogs with multi-facet filtering, instant `/search`, and zoomable `/products/[id]` detail pages |
| Verified Buyer Comments | Delivered-order buyers can post comments and threaded 1-level replies on product detail pages with Verified Buyer and Admin badges |
| Hardware Diagnostics | Side-by-side spec and PassMark comparator (`/compare`, prioritizing in-cart items at the top of dropdowns), Hardware Awards ranking (`/tools/perf-per-price`), PSU estimator (`/tools/psu` covering retail + `37` legacy CPUs and `76` legacy GPU series), Budget Combo Advisor (`/tools/combo`), and Upgrade Advisor (`/tools/upgrade`) |
| Cart, Checkout & Orders | Server-priced cart (`/cart`) with live price/availability sync and technical advisories, authenticated simulated checkout (`/checkout`, COD / VietQR / simulated card), and a 5-stage order tracker (`/orders/[orderId]`) with stage-0 cancellation |
| Accounts & Authentication | Username/password login, Email OTP registration and password recovery via Resend, Google PKCE OAuth2, Facebook OAuth2 with supplemental Email OTP, and `/profile` account management |
| Admin Workspace | Monthly revenue dashboard (`/admin`) with daily revenue bar chart and top 5 best-sellers, full catalog/series/legacy CRUD with Supabase image upload, order stage progression, unmasked customer phone visibility, and one-click sample data reset |
| Adaptive Chrome & Media | Dark ("Crimson Night") and Light ("Urban Daylight") dual theme with View Transitions ripple, Web Audio UI SFX, `9`-track background music bar (`/api/music`), WebGL2 navigation bar, and `360px` mobile drawers |

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| Framework & Language | Next.js `16.4.6` (App Router, Turbopack), React `19.3.1`, TypeScript `6.0.3` |
| Styling & UI Motion | Tailwind CSS `4.3.5`, `@base-ui/react` `1.9.0`, `motion` `14.14.0`, `lucide-react` `1.77.0`, `react-hot-toast` `2.6.1`, Web Audio API, WebGL2 & HTML5 Canvas |
| Client State & Forms | TanStack Query `5.107.1`, Zustand `5.1.0`, React Hook Form `7.92.0`, Zod `4.6.7`, `qrcode` `1.5.4` |
| Backend & Security | `50` Node.js Route Handlers under `src/app/api/`, `jose` `6.2.17` HTTP-only JWT sessions, scrypt password hashing, Resend HTTP API, Google/Facebook OAuth2 |
| Database & Storage | PostgreSQL (Supabase + Supavisor `:6543`) with `postgres` `4.1.1`, Drizzle ORM `0.45.4`, Row-Level Security across all tables, Supabase Storage (`product-images`) via `@supabase/supabase-js` `2.119.0` |
| Testing & Tooling | Vitest `5.1.0` & `@vitest/coverage-v8` (`100%` coverage enforced on `src/server/domain/`), Playwright `1.65.1` (Edge `desktop` `1280x800` & `mobile-360`), ESLint `10.15.0`, Drizzle Kit `0.31.11` |

## Repository Layout

| Path | Responsibility |
| :--- | :--- |
| `src/app/` | `26` App Router pages (`page.tsx`) and `50` API Route Handlers (`route.ts`) |
| `src/features/` | Business modules (`home`, `catalog`, `search`, `product-detail`, `compare`, `perf-per-price`, `psu`, `combo`, `upgrade`, `cart`, `checkout`, `orders`, `profile`, `auth`, `admin`, `layout`) pairing controller hooks with presentational views |
| `src/components/ui/` | Shared Neo-Brutalist UI primitives (`Button`, `ButtonLink`, `SearchableSelect`, `Modal`, `AlertDialog`, `Toast`, `ProductImage`, `UserAvatar`) |
| `src/server/` | Server-only modules (`domain/`, `services/`, `db/`, `auth/`, `security/`, `storage/`, `email/`, `address/`, `payments/`, `http/`) |
| `src/shared/` | Shared constants, Zod schemas, TypeScript DTOs, centralized Vietnamese copy (`messages/vi.ts`), and `testids.ts` |
| `drizzle/` | SQL migrations (`0000` through `0010`) including views, immutability triggers, and RLS |
| `data/seed/` | Source Excel workbooks and `320` product `.webp`/`.png`/`.jpg` assets |
| `scripts/` | Database seed, catalog sync, image upload, admin password hashing, and administrative unit vendoring scripts |
| `tests/` | `36` Vitest unit and Postgres 16 service integration suites (`166` tests) plus `9` Playwright E2E specs (`23` tests) |

## Local Setup

Install dependencies, configure environment variables from [`.env.example`](.env.example), apply migrations, upload sample images if using Supabase Storage, seed the database, and start the development server:

```bash
npm install
cp .env.example .env
npm run db:migrate
npm run storage:seed
npm run db:seed
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) once the server starts.

## Available Scripts

| Command | Purpose |
| :--- | :--- |
| `npm run dev` | Start Next.js development server |
| `npm run build` / `npm run start` | Build and serve production bundle |
| `npm run typecheck` | Run `tsc --noEmit` across the repository |
| `npm run lint` | Run ESLint layer-boundary and copy guardrail checks |
| `npm run test:coverage` | Run `36` Vitest suites (`166` tests, requires local Docker PostgreSQL 16 on port `5433`) with `100%` domain coverage enforcement |
| `npm run e2e` / `npm run e2e:smoke` | Run `23` Playwright tests across desktop and `360px` mobile viewports |
| `npm run db:migrate` / `npm run db:seed` / `npm run db:sync` | Apply Drizzle migrations, seed initial hardware data, or sync workbook updates |
| `npm run admin:hash` | Generate a scrypt `ADMIN_PASSWORD` hash formatted for `.env` |
