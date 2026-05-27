# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with this repository.

## Project Overview

**Bili-Transcript** — A Bilibili video subtitle extractor. Provides three interfaces:
1. **React Web App** (`artifacts/bilibili-transcript/`) — paste a Bilibili URL/BV/AV number to view and download subtitles
2. **Express API Server** (`artifacts/api-server/`) — wraps Bilibili's public API, handles authenticated subtitle fetching (AI-generated subtitles require login cookies)
3. **Chrome Extension** (`artifacts/bilibili-transcript-ext/`) — Manifest V3 extension that injects a floating button on Bilibili video pages, auto-includes session cookies via `chrome.cookies` API

## Workspace Structure

pnpm workspace monorepo. Shared TypeScript config in `tsconfig.base.json`.

```
artifacts/
  bilibili-transcript/   React 19 + Vite 7 + Tailwind 4 + shadcn/ui web app
  api-server/            Express 5 API server (esbuild bundler)
  bilibili-transcript-ext/  Chrome extension (static files, not an npm package)
  mockup-sandbox/        Component preview sandbox
lib/
  api-spec/              OpenAPI 3.1 spec + Orval codegen config
  api-zod/               Generated Zod schemas (from api-spec)
  api-client-react/      Generated React Query hooks (from api-spec)
  db/                    Drizzle ORM + PostgreSQL (placeholder, empty schema)
scripts/                 Utility scripts
```

## Key Commands

### Root level
```bash
pnpm run build          # Typecheck + build all packages
pnpm run typecheck      # Full TypeScript typecheck across all packages
pnpm run typecheck:libs # Typecheck library packages only
```

### Per-package
```bash
# Web app
pnpm --filter @workspace/bilibili-transcript run dev   # Vite dev server (needs PORT, BASE_PATH)
pnpm --filter @workspace/bilibili-transcript run build # Production build
pnpm --filter @workspace/bilibili-transcript run typecheck

# API server (runs on port 5000 by default)
pnpm --filter @workspace/api-server run dev    # Build + start
pnpm --filter @workspace/api-server run build  # esbuild bundle
pnpm --filter @workspace/api-server start      # Run compiled dist/index.mjs

# Code generation (OpenAPI -> Zod schemas + React Query hooks)
pnpm --filter @workspace/api-spec run codegen

# Chrome extension
cd artifacts/bilibili-transcript-ext && ./build.sh   # Build ZIP for Chrome
```

### Database
```bash
pnpm --filter @workspace/db run push      # Drizzle Kit push (needs DATABASE_URL)
pnpm --filter @workspace/db run push-force
```

## Environment Variables

| Variable | Used by | Description |
|----------|---------|-------------|
| `PORT` | Web app, API server | Server listen port |
| `BASE_PATH` | Web app | Vite base path |
| `DATABASE_URL` | lib/db | PostgreSQL connection string |
| `NODE_ENV` | Web app, API server | Environment mode |
| `REPL_ID` | Web app | Replit-specific, conditionally loads Replit Vite plugin |

## Architecture

### API Contract & Code Generation
The API is defined centrally in `lib/api-spec/openapi.yaml` (OpenAPI 3.1). Running `pnpm --filter @workspace/api-spec run codegen` uses **Orval** to generate:
- Zod validation schemas -> `lib/api-zod/`
- React Query hooks -> `lib/api-client-react/`

Always regenerate via codegen after modifying the OpenAPI spec.

### Web App (`artifacts/bilibili-transcript/`)
- **Entry**: `src/main.tsx` -> `src/App.tsx`
- **Routing**: `wouter` (single page at `src/pages/home.tsx`)
- **UI**: shadcn/ui components in `src/components/ui/`, Tailwind CSS 4
- **State**: `@tanstack/react-query` for API data fetching
- **Subtitle formatting**: `src/lib/format.ts` — duration parsing, SRT/TXT generation

### API Server (`artifacts/api-server/`)
- **Entry**: `src/index.ts` -> `src/app.ts`
- **Routes** (all under `/api` prefix):
  - `GET /api/healthz` — health check
  - `GET /api/bilibili/video-info?input=...` — video metadata (title, cover, author, duration, etc.)
  - `GET /api/bilibili/subtitles?bvid=...&cid=...&sessdata=...` — subtitle tracks + full content
- **Logging**: Pino via `src/lib/logger.ts`
- **Build**: esbuild ESM bundle via `build.mjs`

### Chrome Extension (`artifacts/bilibili-transcript-ext/`)
- **Not an npm package** — plain static files directory
- `manifest.json` — Manifest V3
- `background.js` — Service worker that proxies Bilibili API requests with correct Referer/Origin headers; uses `chrome.cookies` to auto-include Bilibili session cookies
- `content.js` — Injects floating pink button + Shadow DOM subtitle panel; handles SPA navigation changes; supports multi-language subtitle tracks, copy, TXT/SRT download
- Build: `build.sh` (Node.js script that generates PNG icon + creates ZIP)

### Authentication
AI-generated Bilibili subtitles require user login:
- **Web app**: User configures `SESSDATA` cookie in settings dialog (stored in `localStorage`)
- **Chrome extension**: Automatically reads Bilibili cookies via `chrome.cookies` API — no manual configuration needed

## Testing

No test infrastructure exists. There are no `*.test.*` or `*.spec.*` files and no test scripts defined in any `package.json`.

## Notes

- `lib/db` has an empty Drizzle schema (placeholder)
- No `README.md` exists at the repo root
- The extension directory is self-contained and doesn't participate in the pnpm workspace
