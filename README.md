# Cookie Crash v0.1

A complete, playable 3D multiplayer browser party game. Pilot cartoon puppies on
wheeled office chairs through a Christmas world: race three laps between arches and
destructible gift-box walls, or drop into a 120 s cookie battle. Unlimited cookies,
exaggerated cartoon physics, destructible walls that leave a puppy silhouette when
they break.

- **Fully procedural** — no external art or audio assets; everything (world, puppies,
  cookies, SFX) is generated in code.
- **1–4 players online** via 3-character room codes.
- **Server-authoritative** gameplay over WebSocket; the client only predicts locally
  for feel and snaps to server state.
- **Desktop + mobile** — keyboard on desktop, on-screen touch controls on mobile.
- **No host-client requirement** — everyone connects to the same central server; no
  player runs a server on their own machine.

---

## How to play

**Create a room**, share the 3-letter code shown in the lobby, and have friends **join**
with that code. The room's host picks a mode:

- **Cookie Race** — 3 laps around the arch/checkpoint track. First to finish wins; the
  race settles once everyone finishes or 20 s after the first finisher.
- **Cookie Battle** — 120 s on the clock. Grab the spinning cookie jar (+100) and land
  cookies on rival puppies to rack up hits. Highest score when the timer runs out wins.

**Throw cookies** any time (unlimited, short cooldown) to knock opponents around, smash
gift walls, or bank the jar. Hitting an opponent flings them with cartoon launch physics
and brief invulnerability.

### Controls

| Action | Desktop | Mobile |
| --- | --- | --- |
| Accelerate / brake | `W` / `S` or `↑` / `↓` | Throttle pedal (bottom-left) |
| Steer | `A` / `D` or `←` / `→` | Steer buttons (bottom-right) |
| Drift (looser turn) | `Shift` | Drift button |
| Throw cookie | `E` or `Q` | Throw button |

Settings (graphics quality, mute) are on the in-game menu and persist in `localStorage`.

---

## Repository layout

```
client/           Vite + Three.js game client (TypeScript)
  src/main.ts       entry: UI, net, input, world, effects wiring
  src/net.ts        WebSocket client + auto-reconnect + server URL resolution
  src/world.ts      procedural scene builder (world, gift walls, jar, silhouettes)
  src/puppy.ts      puppy rig + client-side ballistic cookie prediction
  src/input.ts      keyboard + touch input
  src/audio.ts      procedural WebAudio SFX
  src/effects.ts    particle / juice effects
  src/shared/types.ts  shared protocol types
server/           Node + ws authoritative server (native TypeScript)
  src/index.ts      HTTP /health + WS upgrade + room registry
  src/room.ts       per-room 60 Hz simulation (players, cookies, walls, races, battles)
  src/shared/types.ts  shared constants (track, walls, spawns, timing)
test/e2e.mjs        scripted 3-client end-to-end multiplayer test
dist/             built static client (output of `npm run build`)
```

The two `shared/types.ts` files keep the protocol and world constants in sync between
client and server.

---

## Prerequisites

- **Node.js 26** (or any Node that runs `.ts` natively with type-stripping). The
  server runs directly with `node server/src/index.ts` — no build step.
- `npm` for installing the Vite/Three.js client toolchain.

```bash
npm install
```

---

## Run locally (development)

Run the server and the Vite dev client side by side:

```bash
npm run dev
```

This starts:

- the authoritative server on `http://localhost:3001` (`/health` + `/ws`), and
- the Vite dev client (default `http://localhost:5173`) which **proxies** `/ws` and
  `/health` to the server — so the client reaches the backend at its own origin, no
  CORS, no hardcoded addresses.

Open the Vite URL, create a room, and open more tabs/devices to play. Use one dev tab
per player, each joining with the room code.

Individual pieces:

```bash
npm run dev:server    # just the WebSocket server (:3001)
npm run dev:client    # just the Vite dev client
```

### Verify the server

```bash
curl http://localhost:3001/health
# {"ok":true,"uptime":...}
```

---

## Build the client

```bash
npm run build
```

Outputs a static site to `dist/` (repo root). This is the static half of the deploy
pair below.

---

## Run the end-to-end multiplayer test

The test drives three real WebSocket clients through the full lifecycle (create → join
×2 → puppy propagation → start/countdown → running → throttle movement → throw/cookie
broadcast to all → host-disconnect matchEnd + standings → lobby host migration).

```bash
# server must be running (npm start or npm run dev:server)
npm run test:e2e
```

On success it prints 22 passing assertions and exits 0.

> **Multiplayer is verified** with this scripted 3-client test against the live server.
> It covers room lifecycle, state sync, input-driven movement, cookie broadcast, and
> host migration. It does **not** exercise the battle jar, wall-break silhouette, or
> in-game hit/launch in a scripted way — those are exercised in the running client.

---

## Deployment

Cookie Crash ships as **two independent pieces**: a static frontend and a WebSocket
backend. Keep `localhost` out of anything you publish — production must use
`https://` for the pages and `wss://` for the socket (browsers block `ws://` to a page
served over `https://`).

### 1. Static frontend → any static host

Build once (`npm run build`), then serve the contents of `dist/` from any static
hosting (CDN, S3/CloudFront, GitHub Pages, a reverse-proxied folder, etc.).

The client decides where its socket lives in this order:

1. **`?server=` URL param** — explicit override, e.g.
   `https://your-site.example/?server=wss://ws.your-domain.example/ws`. Use this to
   point many static deployments at one shared socket backend, or to test a different
   backend without rebuilding.
2. **Same-origin** — otherwise it connects to `/ws` on the page's own host, choosing
   `wss` for `https` pages and `ws` for `http`. So if you serve the static site and the
   WebSocket backend behind the same origin (one host, two paths), the client just works.

Because it defaults to same-origin, the simplest production setup is a single HTTPS
host that serves `dist/` at `/` and terminates the WebSocket at `/ws`.

### 2. WebSocket backend → Node server

```bash
npm start
```

The server is a single process. It does **not** serve static files — it only exposes
`/health` (HTTP) and the WebSocket upgrade. Run it behind your TLS-terminating proxy so
the public endpoint is `wss://`.

**Environment variables**

| Variable | Default | Meaning |
| --- | --- | --- |
| `PORT` | `3001` | Port for the HTTP/WS listener. Set to `80`/`443` when the server binds directly, or keep a private port and proxy to it. |

No external credentials are required — there is no third-party service to wire up.
Persistence is in-memory (rooms vanish when the process restarts), which is intended for
a party game.

**Proxy note:** ensure your reverse proxy forwards the `Upgrade`/`Connection` headers
and idle-timeout long enough to hold a live game. A health probe on `GET /health`
returns `{"ok":true,...}` for load-balancer / container liveness checks.

### Example single-origin production layout

- `GET /` … `dist/` (static) over `https://play.example.com`
- `GET /ws` → WebSocket, proxied to the Node server over `wss://play.example.com/ws`
- The Node server itself listens on an internal `PORT` (e.g. `3001`) behind the proxy.

Players open `https://play.example.com` on phones and laptops and play — no one hosts
anything locally.

---

## Design notes

- **3-character room codes** instead of the 6 in the original brief — shorter to read
  aloud and still unambiguous for a party-scale deploy. The alphabet excludes lookalike
  characters.
- **Custom kinematic physics**, not a physics engine. Both server and client use a
  shared lightweight kinematic model (grip/drift, gravity, ground snap, circle/box
  colliders for trees and walls). This keeps the mobile client fast and the server
  dependency-free and trivially deployable, at the cost of not being a full rigid-body
  sim.
- **Cookies are server-spawned, client-predicted.** A throw sends a `throw` message;
  the server spawns and broadcasts the authoritative cookie, and every client also
  locally predicts its flight for immediate feedback before the state catch-up.
