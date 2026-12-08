# CS425: Live Chat System & Real-Time Analytics Dashboard

- **Student Name:** Kerolos Adel Melad Yassa
- **Student ID:** 247981
- **Course:** CS425 — Service-Oriented Computing (MSA University)
- **Live Demo Video:** [Watch Demo on Google Drive](https://drive.google.com/file/d/1KIQmhNscTHfh5NogHODmTqf80HXjbpfb/view?usp=drive_link)

A production-grade full-stack real-time messaging and live analytics platform built for **CS425 (Service-Oriented Computing)** using a **NestJS Modular Monolith** serving **dual real-time protocols** (Socket.IO WebSockets + Server-Sent Events) on a single port, paired with a **Next.js App Router** frontend (TypeScript + Tailwind CSS) and **MongoDB** persistence.

---

## Architecture Overview

### 1. Single NestJS Server Serving Dual Protocols
`/backend` runs as a single NestJS process (default port `3001`) hosting:
- **REST API (`/api/auth/*`, `/api/friends/*`, `/api/health`)** secured with XSS-safe **`HttpOnly` JWT cookies**.
- **Socket.IO WebSocket Gateway (`ChatGateway`)** authenticated strictly via the `HttpOnly` cookie on handshake, powering private 1-to-1 DMs, private invite-only group chats, debounced typing indicators, friend-scoped presence, sequence-based state recovery, sliding-window rate limiting, and group admin moderation (Kick/Remove & Mute/Unmute).
- **Server-Sent Events Endpoint (`GET /stats/stream`)** in `StatsController` pushing live JSON metrics every 1 second via RxJS `interval(1000)` to the Next.js `/admin` dashboard.

### 2. Modular Monolith + 4-Layer Clean Architecture + Event-Driven Coupling
The backend is organized into four decoupled feature modules (`auth`, `friends`, `chat`, `stats`), each following 4-layer Clean Architecture (`domain/` → `application/` → `infrastructure/` → `presentation/`):
- **`domain/`**: Pure TypeScript entities, repository/store interfaces, and `Symbol` DI tokens (`USER_REPOSITORY`, `FRIENDSHIP_REPOSITORY`, `MESSAGE_REPOSITORY`, `ROOM_REPOSITORY`, `PRESENCE_STORE`, `STATS_STORE`). Zero `@nestjs/*` or `mongoose` imports.
- **`application/`**: Use-case services and `class-validator` DTOs depending only on `domain/` interfaces, `EventEmitter2`, and `ConfigService`.
- **`infrastructure/`**: Mongoose schemas (`users`, `friendships`, `rooms`, `messages`, `room_sequences`), MongoDB repositories, Passport JWT cookie strategy, and in-memory presence/stats stores.
- **`presentation/`**: Delivery adapters (`AuthController`, `FriendsController`, `ChatController`, `ChatGateway`, `StatsController`).
- **Event-Driven Loose Coupling (`EventEmitter2`)**: `StatsModule` never imports `ChatModule` or injects `ChatService`; it reacts exclusively to `chat.*` integration events via `@OnEvent(...)`. `FriendsModule` also emits `friends.*` events so `ChatGateway` pushes real-time friend requests and friend acceptances to online users.

---

## Project Structure

```text
ChatLive/
├── docker-compose.yml              # Local MongoDB 7 with persistent volume
├── .env.example                    # Root environment variable template
├── README.md                       # Setup, architecture, and grader testing guide
├── PROJECT_DOCUMENTATION.md        # Formal university submission documentation
├── backend/                        # NestJS Modular Monolith (Port 3001)
│   ├── .env.example
│   └── src/
│       ├── main.ts                 # cookie-parser, ValidationPipe, CORS, port 3001
│       ├── app.module.ts           # Root Config, EventEmitter2, Mongoose, 4 feature modules
│       ├── shared/events/
│       │   ├── chat-integration.events.ts
│       │   └── friend-integration.events.ts
│       └── modules/
│           ├── auth/               # JWT HttpOnly cookie auth, bcrypt, users collection
│           ├── friends/            # Global user search, friend requests, friendships collection
│           ├── chat/               # Private DMs, invite-only groups, sync, rate limit, moderation
│           └── stats/              # Event-driven SSE analytics stream (GET /stats/stream)
└── frontend/                       # Next.js App Router (Port 3000)
    ├── .env.example
    └── src/
        ├── app/
        │   ├── page.tsx            # Authenticated private chat workspace (redirects to /login)
        │   ├── chat/page.tsx       # Dedicated /chat route
        │   ├── login/page.tsx      # JWT HttpOnly cookie sign-in
        │   ├── register/page.tsx   # Account registration (with optional Admin Secret)
        │   └── admin/page.tsx      # Live SSE Statistics Dashboard (EventSource)
        ├── components/
        │   ├── ChatWorkspace.tsx   # Main workspace: Chats, Friends, Presence, Sync, Rate Limit
        │   ├── FindPeopleModal.tsx # Global user search & friend request actions
        │   ├── NewGroupModal.tsx   # Create private invite-only groups from accepted friends
        │   └── GroupMembersModal.tsx # View members, add friends, Kick/Remove & Mute/Unmute
        ├── lib/
        │   ├── auth.ts             # credentials: 'include' API wrapper & cross-tab logout
        │   ├── config.ts
        │   └── socket.ts           # Socket.IO client with withCredentials: true
        └── types/chat.ts
```

---

## Prerequisites

- **Node.js** v20+ & **npm**
- **Docker Desktop** (for local MongoDB 7)

---

## Setup & Run Instructions

### Step 0: Clone the Repository
```bash
git clone https://github.com/Kerolos247/ChatLive.git
cd ChatLive
```

### Step 1: Start MongoDB via Docker Compose
From the repository root (`ChatLive/`):
```bash
docker compose up -d
```
Verify MongoDB is healthy:
```bash
docker compose ps
```

### Step 2: Configure Environment Variables
Copy the `.env.example` files into `backend/.env` and `frontend/.env.local`:
```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env.local
```

### Step 3: Install & Start the NestJS Backend (Terminal 1)
```bash
cd backend
npm install
npm run start:dev
```
The server starts on `http://localhost:3001`:
- REST API: `http://localhost:3001/api/health`, `/api/auth/*`, `/api/friends/*`
- WebSocket Gateway: `ws://localhost:3001`
- SSE Live Stream: `http://localhost:3001/stats/stream`

### Step 4: Install & Start the Next.js Frontend (Terminal 2)
```bash
cd frontend
npm install
npm run dev
```
Open in your browser:
- **Chat Client**: `http://localhost:3000` (redirects unauthenticated users to `/login`)
- **SSE Live Statistics Dashboard**: `http://localhost:3000/admin`

---

## Multi-Client Testing Guide (Step-by-Step for Grading)

> **Important:** Because authentication uses `HttpOnly` cookies (shared across tabs in the same browser profile), use **separate browser profiles or an Incognito/Private window** for each distinct user account.

### Setup 3 Windows
1. **Window 1 (Regular Browser) — Admin User (`admin`)**:
   - Open `http://localhost:3000/register`.
   - Register with username `admin`, display name `Admin User`, password `password123` (using username `admin` OR entering `ADMIN_SECRET=supersecretadmin` grants platform `admin` role, badged `ADMIN` in the header).
2. **Window 2 (Incognito / Private Window) — Regular User (`alice`)**:
   - Open `http://localhost:3000/register`.
   - Register with username `alice`, display name `Alice`, password `password123`.
   - Notice every new user starts clean with **0 friends, 0 groups, and 0 DMs** (zero public rooms).
3. **Window 3 (Regular Browser Tab) — SSE Dashboard (`http://localhost:3000/admin`)**:
   - Confirm the pulsing green **Live Stream Active** badge and `Connected Users: 2`.

### Feature Verification Checklist

1. **Global User Search, Friend Requests & Real-Time Presence (Part 1 — Feature 5)**:
   - In Window 1 (`admin`), click **Find People**, search `alice` — notice the live green **Online** badge (powered by the global `userPresenceUpdate` broadcast) — and click **Add Friend**.
   - Window 2 (`alice`) receives a real-time toast (`New Friend Request`) and a red badge on the **Friends** tab.
   - In Window 2, open the **Friends** tab and click **Accept**.
   - Both users immediately see each other with a green **Online now** dot in their Friends sidebar (`friendPresenceUpdate` with `lastSeenAt`).
   - Sign out or close Window 2: Window 1 immediately updates `Alice` to **Offline** in **Find People** and **Last seen just now** in the **Friends** sidebar.

2. **Multi-Room Isolation — Private DMs & Invite-Only Groups (Part 1 — Feature 1)**:
   - In Window 1, click **Chat** next to `Alice` to start a private 1-to-1 DM (`dm:<id1>:<id2>`).
   - Click **+ Group** in the sidebar to create a private group (e.g., `Project Room`) and select `Alice`.
   - Create a second private group (e.g., `Solo Notes`) without `Alice`.
   - Confirm messages sent in `Project Room` reach `Alice`, while `Alice` cannot see or receive messages from `Solo Notes` (and non-members are strictly rejected server-side).

3. **Typing Indicator (Part 1 — Feature 2)**:
   - Open `Project Room` in both windows. Start typing in Window 2 (`alice`).
   - Window 1 displays an animated *"Alice is typing..."* indicator; stop typing for 2 seconds or send the message and it disappears automatically.

4. **State Recovery / Disconnection Sync (Part 1 — Feature 3)**:
   - While both users are in `Project Room`, click **Simulate Disconnect** in Window 2's top header (badge turns amber: `Simulated Offline`).
   - Send 2–3 messages from Window 1 (`admin`).
   - Click **Reconnect & Sync** in Window 2.
   - Window 2 reconnects, emits `syncMessages` with its persisted `lastSeq`, receives `missedMessages` from MongoDB, appends the missed messages in order without duplicates, and shows a green **State Recovery Complete** toast.

5. **Rate Limiting — 2 Messages / Second (Part 1 — Feature 4)**:
   - Rapidly send 3+ messages within 1 second in Window 2.
   - The 3rd message is rejected (not saved or broadcast) and a **Rate Limit (2 msg/sec)** toast + live cooldown pill appears.

6. **Message Persistence (Part 1 — Feature 6)**:
   - Stop the NestJS backend (`Ctrl+C`), restart it (`npm run start:dev`), and refresh the browser.
   - Re-open `Project Room` or the DM — all messages and sequence numbers (`seq #1`, `#2`, ...) reload cleanly from MongoDB.

7. **Admin Permissions — Mute & Kick / Remove (Part 1 — Feature 7)**:
   - **Admin Assignment**: Registering with username `admin` (or providing `ADMIN_SECRET`) grants platform `admin` role, and any user who creates a private group is automatically a **Group Admin** for that group. Both platform admins and group admins can moderate group members.
   - Open `Project Room` in Window 1 (`admin`) and click **Members** in the top-right header.
   - Click **Mute** next to `Alice`. A system message broadcasts to the group, and `Alice`'s input shows a muted banner (sending is blocked server-side). Click **Unmute** to restore.
   - Click **Kick / Remove** next to `Alice`. `Alice` is immediately removed from the group's Socket.IO room, notified via `removedFromRoom`, cannot rejoin unless re-added by an admin, and remaining members see the system audit message.

8. **Part 2 — Live SSE Statistics Dashboard (`/admin`)**:
   - Click **Live Stats** in the top header of `/chat` (or open `http://localhost:3000/admin` in Window 3) and watch it update every second without refreshing: **Messages / Minute**, **Largest Room** (showing human-readable group names or anonymized `Private DM #N` labels), **Most Active User**, **Connected Users**, the 30-second rolling throughput bar chart, and the **Live Room Activity Breakdown** table.

---

## Environment Variables Reference

| Variable | Location | Default | Description |
| :--- | :--- | :--- | :--- |
| `PORT` | `backend/.env` | `3001` | Port for the unified NestJS server (REST + WebSocket + SSE) |
| `MONGODB_URI` | `backend/.env` | `mongodb://localhost:27017/cs425_chat` | MongoDB connection URI |
| `ADMIN_SECRET` | `backend/.env` | `supersecretadmin` | Optional secret key granting platform `admin` role at registration |
| `CORS_ORIGIN` | `backend/.env` | `http://localhost:3000` | Allowed frontend origin(s) for credentialed HTTP/SSE/WebSocket CORS |
| `JWT_SECRET` | `backend/.env` | `cs425_super_secret_jwt_key_change_in_prod` | Signing secret for `HttpOnly` JWT authentication cookies |
| `JWT_EXPIRES_IN` | `backend/.env` | `7d` | JWT expiration duration |
| `NEXT_PUBLIC_API_URL` | `frontend/.env.local` | `http://localhost:3001` | Base URL for NestJS REST & SSE (`GET /stats/stream`) |
| `NEXT_PUBLIC_WS_URL` | `frontend/.env.local` | `http://localhost:3001` | Base URL for Socket.IO WebSocket connection |
