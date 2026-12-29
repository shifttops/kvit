# Kvit Web — Next.js + shadcn/ui (FSD)

Extends root `../../AGENTS.md`. Stack: Next.js 16 (App Router), TypeScript strict, Tailwind CSS 4, shadcn/ui, TanStack Query, React Hook Form + Zod.

## Feature-Sliced Design (FSD)
```
src/
  app/        # App Router layouts & pages (compose widgets/features only)
  widgets/    # Self-contained UI sections (Header, GroupOverview, ExpenseHistory)
  features/   # User actions (auth forms, create-group, add-expense, record-settlement, invite-link)
  entities/   # Domain models & display components (group, expense, settlement, session)
  shared/     # UI kit (shadcn in shared/ui/), api client, kopeck formatters, utils
```
- Imports strictly top-down: `app -> widgets -> features -> entities -> shared`.
- Zero cross-slice imports inside the same layer; import slices through `index.ts`.
- Component files use `PascalCase.tsx`; all other files use `kebab-case.ts`. Path alias `~/`.

## UI & Code Rules
- **shadcn/ui first:** query `shadcn` MCP before adding or building dialogs, selects, tabs, dropdowns, or inputs. Never hand-roll `role="dialog"` or native `<select>` for primary UI controls.
- Conditional rendering: prefer ternary (`cond ? <A /> : null`), avoid `&&` with numeric values.
- Forms: `react-hook-form` + `zod` with clear Russian validation messages.
- Money display: always format integer kopecks via `formatRub(kopecks)` with `tabular-nums`.
- Server Components by default; push `"use client"` to interactive leaves.
- Visual verification (`verify-visually`): test desktop (1440px) and mobile (375px) in a live browser, inspect screenshots, check console for zero errors.
