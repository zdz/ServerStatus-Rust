# ServerStatus-Rust UI

ServerStatus-Rust official web dashboard and admin panel built with **Solid 2**, **@ui-sdk/solid**, **Tailwind CSS v4**, **Leaflet**, and **Vite 8**.

## Routes

- `#/` — Public real-time server status dashboard
- `#/admin` — Admin panel (password & Passkey login, 技术参数 / 地图 / Passkey management)

## Requirements

- Node.js `>= 22.12.0`

## Available Scripts

### `npm run dev:mock` (standalone mock mode)

Starts the Vite dev server with `SSR_MOCK=1` (default admin credentials `admin` / `admin`), mocking `/json/stats.json`, `/api/admin/stats.json`, `/api/admin/authorize`, and all Passkey endpoints without a live backend.

### Hybrid mock + real auth/Passkey mode

Set both `SSR_MOCK=1` and `SSR_API`:

```bash
SSR_MOCK=1 SSR_API=http://127.0.0.1:8080 npm run dev
```

In hybrid mode, `/json/stats.json` and `/api/admin/stats.json` are served by the dev mock, while `/api/admin/authorize` and all Passkey endpoints are proxied to `SSR_API`.

Set `SSR_MOCK_PASSKEY=0` alongside `SSR_MOCK=1` (without `SSR_API`) to test the disabled Passkey state.

### `npm run dev` (or `npm start`)

Starts the Vite development server at `http://localhost:3000` with `/json` and `/api` proxied to `SSR_API` (defaults to `http://127.0.0.1:8080`).

### `npm test`

Runs Vitest unit tests (`vitest run`).

### `npm run typecheck`

Runs TypeScript type checking (`tsc --noEmit`).

### `npm run build`

Runs type checking and builds the production bundle into `dist/` (dev mock is never included).

### `npm run preview`

Locally previews the production build.
