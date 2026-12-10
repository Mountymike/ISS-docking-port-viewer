# Soyuz — ISS Manual Docking Simulator

A lightweight, browser-based 3D 6-DOF spacecraft rendezvous and docking simulator viewed through the Soyuz `Vzor` periscope. Built with **Vite**, **TypeScript**, and **Three.js**, and packaged as a static SPA served by **Nginx**.

## Features

- **6-DOF Flight Dynamics (`deltaTime`-based):**
  - **Translation (Momentum-Conserving / Newtonian):** RCS thrusters apply linear acceleration in the spacecraft's local frame with zero artificial drag or damping.
  - **Rotation (Inertial Rate-Command / Attitude Hold):** Thruster torque smoothly spins up local-axis pitch, yaw, and slower roll against spacecraft inertia; releasing keys engages finite-torque attitude-hold arrest back to zero.
  - **Precision Mode:** Hold `Shift` to scale thrust and angular rate to `25%` for final meter alignment.
- **Procedural 3D International Space Station:**
  - Open-frame Integrated Truss Structure, SARJ joints, thermal radiators, and 8 main solar array wings.
  - US Orbital Segment (Unity, Destiny, Harmony, Columbus, Kibo, Quest, Tranquility/Cupola) and Russian Orbital Segment (Zarya, Zvezda, Poisk, Nauka).
  - Target docking port featuring an alignment ring, 12 o'clock orange roll index bar, orientation beacons, and a 3D parallax standoff cross target.
- **Vzor Periscope Viewport & Soyuz KDS / IRS-MFD:**
  - Circular optical periscope reticle (`V` / `PORT` toggles ISS docking ports `1`–`8`).
  - Authentic `4:3` black-screen MFD hardware bezel with 6+6 dynamic softkeys, `SEL` / `MNU` bezel buttons, Section 5.3 preflight KDS screens (`PGS`, `KDU`, `DPO`, `SKD` with thruster gating), plus `IDS`, `DOCK`, `MENU`, and `KEYS` displays.

## Controls 

| Mode | Keys | Action |
| :--- | :--- | :--- |
| **Translation (RCS)** | `W` / `S` | Translate Up / Down (`+Y` / `-Y`) |
| | `A` / `D` | Translate Left / Right (`-X` / `+X`) |
| | `E` / `Q` | Accelerate Forward / Backward (`-Z` / `+Z`) |
| **Rotation (Inertial Hold)** | `O` / `L` | Pitch Up / Down |
| | `K` / `Ö` | Yaw Left / Right |
| | `I` / `P` | Roll Counter-Clockwise / Clockwise |
| **Utility** | `Shift` | Precision mode (25% thrust & rate) |
| | `V` | Toggle ISS docking port labels (`1`–`8`) |
| | `R` | Reset position (`100 m` approach, zero velocity) |
| | `H` | Toggle keybind legend |

## Architecture

- `src/config/simulationConfig.ts` — Physical constants, camera settings, and alignment thresholds.
- `src/physics/` — Pure, Three.js-math-based 6-DOF kinematics (`SpacecraftPhysics.ts`, `types.ts`, `SpacecraftPhysics.test.ts`) and Soyuz KDS propulsion/preflight gating (`PropulsionSystem.ts`, `PropulsionSystem.test.ts`).
- `src/input/` — Layout-independent keyboard listener with blur-safe key tracking (`InputController.ts`).
- `src/scene/` — Procedural starfield & lighting (`SpaceEnvironment.ts`), NASA ISS glTF loader & docking alignment overlay (`ISSBuilder.ts`, serving `public/models/iss.glb`), and renderer/camera lifecycle (`SceneManager.ts`).
- `src/ui/` — Vzor optical reticle (`VzorOverlay.ts`) and telemetry/legend HUD (`HudController.ts`).
- `src/main.ts` — Application composition root and `requestAnimationFrame` loop.

---

## Deployment Guide

This app compiles into pure static files (`HTML`, `JS`, `CSS`) with no backend database or runtime environment variables required.

### Prerequisites

Choose one of the following based on how you plan to deploy:

- **Docker deployments (Recommended):** Docker Engine + Docker Compose v2 (e.g., **Docker Desktop** on macOS/Windows or `docker` + `docker-compose-plugin` on Linux). No local Node.js installation is required.
- **Static hosting / local dev without Docker:** **Node.js 22+** and `npm`.

---

### Option 1: Quick Local or Single-Server Deployment (Docker Compose)

1. **Start Docker:** Ensure Docker Desktop (macOS/Windows) or the Docker daemon (Linux) is running.
2. **Enter the project directory:**
   ```bash
   cd ISS-docking-port-viewer
   ```
3. **Build and start the container:**
   ```bash
   docker compose up --build -d
   ```
   By default, the app is exposed on port `8080`. To use a different host port:
   ```bash
   PORT=3000 docker compose up --build -d
   ```
4. **Verify it is running:**
   ```bash
   curl http://localhost:8080/health
   # Expected output: ok
   ```
   Open [http://localhost:8080](http://localhost:8080) in a WebGL-capable browser.
5. **Operate / Update / Stop:**
   ```bash
   # View Nginx access and error logs
   docker compose logs -f

   # Rebuild and redeploy after code changes
   docker compose up --build -d

   # Stop and remove the container
   docker compose down
   ```

---

### Option 2: Standalone Docker Image (Cloud Platforms & Registries)

The multi-stage [`Dockerfile`](Dockerfile) builds the production bundle inside `node:22-alpine` (including `npm run typecheck` and `npm run build`) and serves `/app/dist` via `nginx:1.27-alpine` on port `80` with gzip compression, long-term immutable caching for `/assets/*`, and a `/health` endpoint.

1. **Build the production image:**
   ```bash
   docker build -t iss-docking-sim:latest .
   ```
2. **Run it directly on a server:**
   ```bash
   docker run -d \
     --name iss-docking-sim \
     -p 8080:80 \
     --restart unless-stopped \
     iss-docking-sim:latest
   ```
3. **Push to a container registry (Docker Hub, GHCR, Google Artifact Registry, etc.):**
   ```bash
   # Example using GitHub Container Registry (GHCR)
   docker tag iss-docking-sim:latest ghcr.io/<your-org>/iss-docking-sim:latest
   docker push ghcr.io/<your-org>/iss-docking-sim:latest
   ```
4. **Deploy to a container host (VPS, Cloud Run, Fly.io, Render, Railway, Kubernetes):**
   - Set the container listening port to **`80`**.
   - Configure the HTTP health check / readiness probe path to **`/health`** (returns HTTP `200` with body `ok`).
   - **HTTPS / TLS for public deployments:** The container serves plain HTTP on port `80`. On a public server, place it behind a TLS-terminating reverse proxy (such as Caddy, Traefik, Nginx, or your cloud platform's managed load balancer/ingress).

---

### Option 3: Static Site Hosting (No Docker Required)

Because the simulator runs 100% client-side in the browser, you can deploy the compiled `dist/` directory to any static host (Netlify, Vercel, Cloudflare Pages, GitHub Pages, AWS S3 + CloudFront, etc.):

1. **Install dependencies, typecheck, test, and build:**
   ```bash
   npm install
   npm run typecheck
   npm test
   npm run build
   ```
2. **Deploy the `dist/` directory:**
   - Upload `dist/` to your static hosting provider, or configure your provider's build command as `npm run build` and publish directory as `dist`.
   - Note: If deploying under a subpath (such as `https://<user>.github.io/<repo>/`), set `base: '/<repo>/'` in `vite.config.ts` before building.

---

### Pre-Deployment Verification & Troubleshooting

- **Run TypeScript typechecking and physics unit tests without installing Node locally:**
  ```bash
  docker run --rm -v "$PWD:/app" -w /app node:22-alpine sh -c "npm install && npm run typecheck && npm test"
  ```
- **Deterministic builds with `package-lock.json`:**
  The `Dockerfile` uses `npm ci` automatically when `package-lock.json` is present and falls back to `npm install` when it is absent. Running `npm install` (locally or via the `node:22-alpine` command above) and committing `package-lock.json` ensures reproducible dependency versions across deployments.
- **Common Issues:**
  - `Cannot connect to the Docker daemon` / `docker.sock: no such file or directory`: Start **Docker Desktop** (or run `sudo systemctl start docker` on Linux) before running `docker compose` or `docker build`.
  - `Bind for 0.0.0.0:8080 failed: port is already allocated`: Run with another port, e.g. `PORT=8081 docker compose up -d`.
  - Blank 3D viewport in the browser: Ensure hardware acceleration / WebGL is enabled in the browser.
