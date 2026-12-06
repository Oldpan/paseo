# Pavra Fork Local Rules

Workspace-specific guardrails for the Pavra fork (`bigbang/isolation`), kept separate from upstream `AGENTS.md` to stay within rule size limits and avoid upstream merge conflicts.

## UI Changes & Dual-Theme Showcase

- **Always showcase UI changes**: Whenever you add or modify user-facing UI under `packages/app/src/`, you MUST update the dual-theme UI showcase (`/ui-showcase`, `packages/app/src/pavra/ui-showcase/`) before finishing:
  1. Update `recentChange` on the affected module(s) in `packages/app/src/pavra/ui-showcase/registry.ts` (tag, date, concise summary, and touched file paths).
  2. If the change introduces a brand-new functional module not covered by existing entries, add one non-duplicate module entry and render the real production component(s) with deterministic offline fixtures — never duplicate an existing module or hand-mock CSS.
  3. Verify both Light (`#FFFFFF`) and Dark (`#18181A`) renders live with zero runtime/console errors, and present the UI changes, showcase link (`http://localhost:8181/ui-showcase`), and any visual/contrast findings to the user.
- **Follow the `pavra-ui-showcase` skill** (`.agents/skills/pavra-ui-showcase/SKILL.md`) for the exact update and Playwright verification runbook.

## Theme Fidelity & Design Review

- **Match active Light & Dark themes**: Strictly follow `docs/design.md`, `docs/unistyles.md` (`useUnistyles()` is forbidden), `packages/app/src/styles/theme.ts`, and `packages/app/src/pavra/ui/theme.ts`. Check surface elevation order, border/input contrast, hover/active states, and alignment rails in both Light and Dark modes.
- **Design reviewer model preference**: During `/swarm` or multi-agent UI work that includes visual/theme review, pin the design-review worker to `claude-opus-5-5-high` when available.
