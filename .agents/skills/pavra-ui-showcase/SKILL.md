---
name: pavra-ui-showcase
description: >-
  Maintain and visually verify the Pavra/Paseo dual-theme UI showcase (/ui-showcase)
  whenever UI components or themes change under packages/app/src/. Use this skill
  after any UI edit to update recent-change entries, keep functional modules non-duplicate,
  and run live Light/Dark Chromium verification.
---

# Pavra Dual-Theme UI Showcase Workflow

Keep `/ui-showcase` (`packages/app/src/pavra/ui-showcase/`) accurate whenever UI changes land, so every change can be inspected side by side in Light (`pavraLightTheme`) and Dark (`pavraDarkTheme`).

## Architecture Constraints

- **Real components only**: Render real production components from `packages/app/src/pavra/ui/` and `packages/app/src/{components,composer,agent-stream,provider-settings,review}/`. Extract reusable inner bodies (like `CustomProviderFormFields`) instead of copying JSX.
- **One entry per functional module**: Never duplicate modules across sections. `registry.test.ts` enforces unique IDs and titles.
- **Zero daemon side effects**: Embedded Light/Dark iframes (`/ui-showcase?embed=1&theme=light|dark`) boot via `UiShowcaseEmbedRoot` with deterministic offline fixtures in `fixtures.ts` — never open daemon WebSockets or mutate persisted user theme settings.
- **Code & lint hygiene**:
  - Never call `useUnistyles()` (use `StyleSheet.create((theme) => ...)` and `withUnistyles(...)`).
  - Use `PressHighlight`, `Button`, or `ToolbarButton` — never raw `Pressable` in showcase chrome.
  - Avoid inline closures/objects/arrays in JSX (`react-perf` lint rules); use module-level constants (`SHOWCASE_NOOP`, fixture objects) or `useCallback`/`useMemo`.
  - Keep JSX nesting depth `<= 6`.

## Step-by-Step Procedure

### 1. Register the UI Change

1. Open `packages/app/src/pavra/ui-showcase/registry.ts`.
2. Update `recentChange` (`tag`, `date`, `summary`, `files`) on every module affected by the current UI edit. Clear stale `recentChange` flags from older unrelated cycles if the user starts a fresh UI round.
3. Only add a new `ShowcaseModuleId` when introducing a genuinely new functional module not already represented; wire it into `canvas.tsx` and the appropriate `sections-*.tsx` file with deterministic fixtures in `fixtures.ts`.

### 2. Static & Unit Verification

Run targeted checks from the repo root:

```bash
npm run format:files -- packages/app/src/pavra/ui-showcase <touched-ui-files>
npm run lint -- packages/app/src/pavra/ui-showcase <touched-ui-files>
npm run typecheck --workspace=@getpaseo/app
cd packages/app && npx vitest run src/pavra/ui-showcase/registry.test.ts --bail=1
```

_(Note: Do not run Vitest's browser project on Pavra UI modules — `test-stubs/lucide-react-native.ts` omits Pavra's icon set. Use real Expo + Playwright below instead.)_

### 3. Live Dual-Theme Browser Verification

1. Ensure isolated Pavra web dev server is running on port `8181` (never touch or restart the official Paseo daemon on port `6767`):
   ```bash
   npm run pavra:app
   ```
2. Verify `http://localhost:8181/ui-showcase` in headless Chromium (Playwright) across both iframes:
   - Light iframe (`iframe[title="UI Showcase Light Theme"]`): background `rgb(255, 255, 255)`, all `SHOWCASE_MODULES` present, zero `渲染异常` error boundaries.
   - Dark iframe (`iframe[title="UI Showcase Dark Theme"]`): background `rgb(24, 24, 26)`, all `SHOWCASE_MODULES` present, zero `渲染异常` error boundaries.
   - Zero `pageerror` and zero `console.error`.
3. Capture screenshots of the changed module(s) in Light | Dark split view (e.g., via the `最近变动` filter) and visually inspect them with `read_file` before reporting back.

### 4. Report Back to the User

Include in the final reply:

- Direct link: `http://localhost:8181/ui-showcase` (and mention the `最近变动` filter).
- Summary of what UI changed and which modules were updated.
- Any real contrast, alignment, or theme issues observed across Light and Dark modes.
