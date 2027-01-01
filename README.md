# Crean

Crean is a Windows desktop app for running creative software on rented cloud GPUs and accessing cloud files from a local drive.

The repository contains:

- `apps/new-ui/` - the current red-and-black Crean desktop UI, built with React, TypeScript, Vite, and Electron
- `apps/desktop/` - the older desktop shell and control-plane client retained for Electron services
- `services/control/` - FastAPI control plane for wallet, launch, meter, reconciler, providers, auth, storage credentials, and payments
- `agent/` - standard-library Python node agent for GPU machines
- `images/` - node image setup and service files
- `brand/` - current Crean brand metadata and images
- `docs/` - MVP and production plans

## Run the current app on Windows

The current app is `apps/new-ui`.

```powershell
cd "A:\crean app\apps\new-ui"
npm install
npm run app:dev
```

`npm run app:dev` starts Vite on port 5173 and opens the Electron desktop window with live reload.

For the developer convenience launcher used in this checkout:

```powershell
cd "A:\crean app\apps\new-ui"
.\run-crean.cmd
```

The launcher uses port 5174 and expects the Node toolchain at `B:\js`.

## Build the current app

```powershell
cd "A:\crean app\apps\new-ui"
npm run build
```

The production build is written to `apps/new-ui/dist`.

## Run the control plane

```powershell
cd "A:\crean app"
uv run --directory services/control --env-file dev.env --env-file .env python -m uvicorn control.app:create_app --factory --port 8787
```

The control plane expects the environment files described by `services/control/dev.env` and `.env`.

## Tests

```powershell
cd "A:\crean app"
uv run --directory services/control pytest -q
uv run --directory agent --with pytest pytest -q
```

## Notes

- The current UI uses mock data for payments, session billing, sharing, and other backend-dependent behavior.
- The older `apps/desktop` UI remains in the repository for its Electron services until those services move into the current app.
- Money is handled as integer paise in the control plane.
- Secrets belong in `.env` files, which are gitignored.
