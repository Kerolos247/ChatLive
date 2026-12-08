# CS425 — Real-Time Live Chat & Live Statistics System

---

## Cover Page

| Field | Value |
| :--- | :--- |
| **University** | MSA University |
| **Course** | CS425 — Service-Oriented Computing |
| **Project Title** | CS425 — Real-Time Live Chat & Live Statistics System |
| **Student Name** | Kerolos Adel Melad Yassa |
| **Student ID** | 247981 |
| **Architecture** | NestJS Modular Monolith (4-Layer Clean Architecture + EventEmitter2) • Next.js App Router • MongoDB 7 |
| **GitHub Repository** | https://github.com/Kerolos247/ChatLive |
| **Live Demo Video** | https://drive.google.com/file/d/1KIQmhNscTHfh5NogHODmTqf80HXjbpfb/view?usp=drive_link |

---

## Table of Contents

1. [Project Overview & Architecture](#1-project-overview--architecture)
2. [System & Data-Flow Diagrams](#2-system--data-flow-diagrams)
3. [Setup, Local Run Steps & Environment Variables](#3-setup-local-run-steps--environment-variables)
4. [MongoDB Schema & Collections Specification](#4-mongodb-schema--collections-specification)
5. [Complete API Reference (REST, WebSocket & SSE)](#5-complete-api-reference-rest-websocket--sse)
6. [Feature Implementation Walkthrough & Live Screenshots](#6-feature-implementation-walkthrough--live-screenshots)

---

## 1. Project Overview & Architecture

This project implements a full-stack real-time messaging and live analytics platform built for **CS425: Service-Oriented Computing**. The central architectural requirement is that **one NestJS server** (running on port `3001`) simultaneously serves **two distinct real-time protocols** alongside REST endpoints:

1. **Socket.IO WebSockets (`ChatModule`)**: Full-duplex real-time communication authenticated via XSS-safe **`HttpOnly` JWT cookies**, supporting private 1-to-1 Direct Messages (between accepted friends), private invite-only group chats, debounced typing indicators, sequence-based state recovery (`seq` + `syncMessages`), sliding-window rate limiting (`2 msg/sec`), real-time Online/Offline presence tracking (`userPresenceUpdate` + friend-scoped `friendPresenceUpdate`), MongoDB persistence via the Repository Pattern, and admin moderation (**Mute / Unmute** and **Kick / Remove**).
2. **Server-Sent Events (`StatsModule`)**: Unidirectional HTTP streaming (`GET /stats/stream`) powered by RxJS observables (`interval(1000)` + `startWith(0)`) pushing real-time rolling metrics every second to a Next.js Admin Dashboard (`/admin`) via native browser `EventSource`.
3. **Authentication & Social Graph (`AuthModule` & `FriendsModule`)**: Production-grade account registration/login (`bcryptjs` password hashing + `HttpOnly` JWT cookies), global user search (`Find People`), and friend request workflows (`pending`, `accepted`, `rejected`).

### Architectural Pillars
- **Modular Monolith with Zero Cross-Module Coupling (`EventEmitter2`)**: `StatsModule` never imports `ChatModule` or injects `ChatService`; it reacts strictly to `chat.*` integration events via `@OnEvent(...)`. Similarly, `FriendsModule` emits `friends.*` events consumed by `ChatGateway` for instant real-time friend notifications.
- **4-Layer Clean Architecture with Dependency Inversion**: Inside every feature module (`auth`, `friends`, `chat`, `stats`):
  - `domain/`: Pure TypeScript entities, repository/store interfaces, and `Symbol` DI tokens (`USER_REPOSITORY`, `FRIENDSHIP_REPOSITORY`, `ROOM_REPOSITORY`, `MESSAGE_REPOSITORY`, `PRESENCE_STORE`, `STATS_STORE`) with **zero `@nestjs/*` or `mongoose` imports**.
  - `application/`: Use-case services and `class-validator` DTOs depending only on `domain/` interfaces, `EventEmitter2`, and `ConfigService`.
  - `infrastructure/`: Mongoose schemas, MongoDB repositories, Passport JWT cookie strategy, and in-memory state stores.
  - `presentation/`: Delivery controllers, guards, and the Socket.IO WebSocket gateway.

---

## 2. System & Data-Flow Diagrams

![Figure 1: System Architecture and Dual-Protocol Event-Driven Flow](docs/diagrams/system-architecture.png)
*Figure 1: End-to-end System Architecture showing the Next.js App Router frontend communicating with the single NestJS Modular Monolith over REST + HttpOnly cookies, Socket.IO WebSockets, and Server-Sent Events (SSE), backed by MongoDB 7 and decoupled internally via EventEmitter2.*

![Figure 2: 4-Layer Clean Architecture and MongoDB Entity-Relationship Diagram](docs/diagrams/clean-architecture-er.png)
*Figure 2: Four-layer Clean Architecture with Dependency Inversion (left) and the 5-collection MongoDB relational model with unique and compound indexes (right).*

---

## 3. Setup, Local Run Steps & Environment Variables

### Prerequisites
- **Node.js** v20+ and **npm**
- **Docker Desktop** (for local MongoDB 7)

### Step-by-Step Local Run Instructions
0. **Clone the Repository** ([https://github.com/Kerolos247/ChatLive](https://github.com/Kerolos247/ChatLive)):
   ```bash
   git clone https://github.com/Kerolos247/ChatLive.git
   cd ChatLive
   ```
1. **Start MongoDB (`mongo:7`) via Docker Compose**:
   ```bash
   docker compose up -d
   docker compose ps
   ```
2. **Configure Environment Files**:
   ```bash
   cp backend/.env.example backend/.env
   cp frontend/.env.example frontend/.env.local
   ```
3. **Install & Start the NestJS Backend (Port `3001`)**:
   ```bash
   cd backend
   npm install
   npm run start:dev
   ```
4. **Install & Start the Next.js Frontend (Port `3000`)**:
   ```bash
   cd frontend
   npm install
   npm run dev
   ```
5. **Open Application**:
   - **Live Chat Client**: `http://localhost:3000` (`/login`, `/register`, `/chat`)
   - **SSE Live Statistics Dashboard**: `http://localhost:3000/admin` (or click **Live Stats** in the `/chat` header)

### Environment Variables Reference (`.env.example`)

| Variable | Location | Example Value | Purpose |
| :--- | :--- | :--- | :--- |
| `PORT` | `backend/.env` | `3001` | Unified NestJS server port (REST + WebSocket + SSE) |
| `MONGODB_URI` | `backend/.env` | `mongodb://localhost:27017/cs425_chat` | Local MongoDB connection URI |
| `ADMIN_SECRET` | `backend/.env` | `supersecretadmin` | Optional secret key granting platform `admin` role at registration |
| `CORS_ORIGIN` | `backend/.env` | `http://localhost:3000` | Allowed frontend origin(s) for credentialed HTTP/SSE/WebSocket CORS |
| `JWT_SECRET` | `backend/.env` | `cs425_super_secret_jwt_key_change_in_prod` | Signing secret for `HttpOnly` JWT authentication cookies |
| `JWT_EXPIRES_IN` | `backend/.env` | `7d` | JWT expiration duration |
| `NEXT_PUBLIC_API_URL` | `frontend/.env.local` | `http://localhost:3001` | Backend REST & SSE base URL |
| `NEXT_PUBLIC_WS_URL` | `frontend/.env.local` | `http://localhost:3001` | Backend Socket.IO WebSocket URL |

---

## 4. MongoDB Schema & Collections Specification

Database Name: `cs425_chat` (`mongo:7` with persistent volume `mongodb_data`).

### 4.1 `users` Collection (`UserSchema`)
| Field | Type | Constraints / Index | Description |
| :--- | :--- | :--- | :--- |
| `_id` | `ObjectId` | Primary Key | Unique user identifier (`userId`) |
| `username` | `String` | Unique, Required, Lowercase, Indexed | Login handle (`3–24` chars, `[a-zA-Z0-9_]`) |
| `displayName` | `String` | Required, Indexed | Public display name (`2–40` chars) |
| `passwordHash` | `String` | Required | `bcryptjs` password hash (never returned to client) |
| `role` | `String` | Enum `['user', 'admin']`, Default `'user'` | Platform role |
| `lastSeenAt` | `Date \| null` | Default `null` | Persisted when the user's last active socket disconnects |
| `createdAt` | `Date` | Auto-generated | Account creation timestamp |

### 4.2 `friendships` Collection (`FriendshipSchema`)
| Field | Type | Constraints / Index | Description |
| :--- | :--- | :--- | :--- |
| `_id` | `ObjectId` | Primary Key | Unique friendship/request ID |
| `requesterId` | `String` | Required, Indexed | User ID who initiated the friend request |
| `recipientId` | `String` | Required, Indexed | User ID who received the request |
| `pairKey` | `String` | Unique, Required, Indexed | Deterministic sorted pair `[idA, idB].sort().join(':')` |
| `status` | `String` | Enum `['pending', 'accepted', 'rejected']`, Indexed | Current relationship state |
| `createdAt` / `updatedAt` | `Date` | Auto-generated | Audit timestamps |

### 4.3 `rooms` Collection (`RoomSchema`)
| Field | Type | Constraints / Index | Description |
| :--- | :--- | :--- | :--- |
| `_id` | `ObjectId` | Primary Key | MongoDB document ID |
| `roomId` | `String` | Unique, Required, Indexed | `dm:<sortedId1>:<sortedId2>` or `grp_<12hex>` |
| `type` | `String` | Enum `['dm', 'group']`, Indexed | Private 1-to-1 DM vs. invite-only private group |
| `name` | `String` | Default `""` | Group name (`""` for DMs) |
| `createdBy` | `String` | Required | Creator `userId` |
| `members` | `String[]` | Indexed | Authorized member `userId`s (strict server-side enforcement) |
| `admins` | `String[]` | Default `[]` | Group admin `userId`s |
| `createdAt` | `Date` | Auto-generated | Creation timestamp |

### 4.4 `messages` Collection (`MessageSchema`)
| Field | Type | Constraints / Index | Description |
| :--- | :--- | :--- | :--- |
| `_id` | `ObjectId` | Primary Key | Unique message ID |
| `seq` | `Number` | Required, Indexed | Strictly monotonic integer per room (`1, 2, 3, ...`) |
| `roomId` | `String` | Required, Indexed | References `rooms.roomId` |
| `sender` | `String` | Required | Sender `username` (or `'System'`) |
| `content` | `String` | Required | Message text body |
| `type` | `String` | Enum `['text', 'system']` | Regular user message vs. moderation/group audit pill |
| `isAdmin` | `Boolean` | Default `false` | Whether sender held admin privileges in the room |
| `createdAt` | `Date` | Auto-generated | UTC timestamp |

**Compound Index**: `{ roomId: 1, seq: 1 }` (`unique: true`) — guarantees ordered, O(log N) range queries for `findAfterSeq(roomId, lastSeq)`.

### 4.5 `room_sequences` Collection (`RoomSequenceSchema`)
| Field | Type | Constraints / Index | Description |
| :--- | :--- | :--- | :--- |
| `roomId` | `String` | Unique, Required, Indexed | 1-to-1 counter keyed by `rooms.roomId` |
| `seq` | `Number` | Required, Default `0` | Atomically incremented via `$inc: { seq: 1 }` on each message write |

---

## 5. Complete API Reference (REST, WebSocket & SSE)

### 5.1 REST Endpoints (`http://localhost:3001`)
Protected routes authenticate via the `HttpOnly` cookie `cs425_access_token` (`fetch(..., { credentials: 'include' })`).

| Method | Path | Auth | Request Body / Query | Response |
| :--- | :--- | :---: | :--- | :--- |
| `GET` | `/api/health` | Public | — | `{ "status": "ok", "service": "cs425-live-chat-backend", "timestamp": "..." }` |
| `POST` | `/api/auth/register` | Public | `{ "username", "displayName", "password", "adminSecret"?: "..." }` | Sets `HttpOnly` cookie; returns `{ "user": PublicUserProfile }` |
| `POST` | `/api/auth/login` | Public | `{ "username", "password" }` | Sets `HttpOnly` cookie; returns `{ "user": PublicUserProfile }` |
| `POST` | `/api/auth/logout` | Public | — | Clears `HttpOnly` cookie; returns `{ "success": true }` |
| `GET` | `/api/auth/me` | JWT Cookie | — | `{ "user": PublicUserProfile }` |
| `GET` | `/api/friends/search?q=` | JWT Cookie | Query `q` | `{ "users": UserSearchResult[] }` |
| `GET` | `/api/friends` | JWT Cookie | — | `{ "friends": [...], "incomingRequests": [...], "outgoingRequests": [...] }` |
| `POST` | `/api/friends/requests` | JWT Cookie | `{ "recipientId": "..." }` | `{ "friendship": FriendshipEntity }` |
| `PATCH` | `/api/friends/requests/:id` | JWT Cookie | `{ "action": "accept" \| "reject" }` | `{ "friendship": FriendshipEntity }` |
| `DELETE` | `/api/friends/:id` | JWT Cookie | — | `{ "success": true }` |
| `GET` | `/stats/snapshot` | Public | — | Point-in-time `StatsSnapshotEntity` JSON |

### 5.2 Server-Sent Events (SSE) Endpoint
- **URL**: `GET /stats/stream` (`text/event-stream`, pushed immediately via `startWith(0)` and every `1000ms` via RxJS `interval(1000)`)
- **Sample JSON Frame**:
```json
{
  "messagesPerMinute": 14,
  "largestRoom": { "name": "Project1", "userCount": 2, "messageCount": 11 },
  "mostActiveUser": { "username": "ahmed", "messageCount": 5 },
  "connectedUsersCount": 2,
  "totalMessagesRecorded": 11,
  "roomBreakdown": [
    { "roomId": "Project1", "onlineUsers": 2, "totalMessages": 11 },
    { "roomId": "Private DM #1", "onlineUsers": 1, "totalMessages": 3 }
  ],
  "timestamp": "2026-12-08T15:25:33.000Z"
}
```

### 5.3 WebSocket Client-to-Server Events (`ws://localhost:3001`, `withCredentials: true`)
| Event | Payload | Behavior |
| :--- | :--- | :--- |
| `startDirectMessage` | `{ "friendUserId": "..." }` | Verifies accepted friendship, creates/loads `dm:<id1>:<id2>`, notifies both users, joins caller |
| `createGroup` | `{ "name": "Project1", "memberIds": ["..."] }` | Verifies all members are accepted friends, creates `grp_*`, notifies all members |
| `addGroupMembers` | `{ "roomId": "grp_...", "memberIds": ["..."] }` | Group admin adds accepted friends, persists system message, emits `roomUpdated` |
| `removeGroupMember` | `{ "roomId": "grp_...", "targetUserId": "..." }` | Group/platform admin (or self) kicks/removes member, forces socket leave, broadcasts system message |
| `leaveGroup` | `{ "roomId": "grp_..." }` | Caller leaves the group |
| `joinRoom` | `{ "roomId": "..." }` | Verifies membership, switches Socket.IO room, returns `roomHistory` |
| `leaveRoom` | `{ "roomId": "..." }` | Leaves Socket.IO room and clears typing state |
| `sendMessage` | `{ "roomId": "...", "content": "..." }` | Checks membership, mute status, and 2 msg/sec rate limit; persists with `seq++`; broadcasts `newMessage` strictly to `roomId` |
| `typingStart` / `typingStop` | `{ "roomId": "..." }` | Verifies membership; relays `userTyping` to other sockets in `roomId` |
| `syncMessages` | `{ "roomId": "...", "lastSeq": 7 }` | Verifies membership; returns `missedMessages` where `seq > lastSeq` |
| `adminMute` / `adminUnmute` | `{ "roomId": "grp_...", "targetUserId": "..." }` | Group/platform admin mutes/unmutes member; broadcasts system message & `moderationStateUpdate` |

### 5.4 WebSocket Server-to-Client Events
| Event | Scope | Payload Summary |
| :--- | :--- | :--- |
| `authenticated` | Sender | `{ user, rooms, friendsOverview, onlineUserIds }` |
| `userPresenceUpdate` | Global | `{ userId, isOnline }` (updates Find People badges in real time) |
| `friendPresenceUpdate` | Accepted Friends | `{ userId, isOnline, lastSeenAt }` |
| `friendRequestReceived` / `friendRequestAccepted` / `friendRemoved` | Affected Users | Real-time friend graph updates |
| `roomUpserted` / `roomUpdated` / `removedFromRoom` | Room Members | Real-time DM/group lifecycle & kick notifications |
| `roomHistory` / `newMessage` / `missedMessages` | Sender / Room | Persisted messages with monotonic `seq` numbers |
| `userTyping` | Room (excl. sender) | `{ roomId, userId, username, displayName, isTyping }` |
| `rateLimitExceeded` | Sender | `{ roomId, message, retryAfterMs, limit: 2, windowMs: 1000 }` |
| `userMutedError` / `userMutedStatus` / `moderationStateUpdate` | Target / Room | Mute enforcement and moderation state sync |

---

## 6. Feature Implementation Walkthrough & Live Screenshots

### 6.1 XSS-Safe JWT `HttpOnly` Cookie Authentication (`/login`, `/register`)
Users register and sign in through `AuthController` (`/api/auth/register`, `/api/auth/login`), which hashes passwords with `bcryptjs`, signs a JWT, and delivers it exclusively via an `HttpOnly`, `SameSite=Lax` cookie (`cs425_access_token`). No token is ever stored in `localStorage` or accessible via `document.cookie`.

![Figure 3: Sign In Screen with HttpOnly Cookie Authentication](docs/screenshots/Screenshot%202026-12-08%20072909.png)
*Figure 3: The `/login` page authenticating users via `HttpOnly` JWT cookies (`credentials: 'include'`), with direct navigation to account registration and the `/admin` SSE statistics dashboard.*

### 6.2 Global User Search, Friend Requests & Real-Time Presence (Part 1 — Feature 5)
`InMemoryPresenceStore` tracks multi-tab sockets per `userId`. When a user connects or disconnects, `ChatGateway` persists `lastSeenAt` to MongoDB, emits `friendPresenceUpdate` to accepted friends, and broadcasts a lightweight `userPresenceUpdate` event (`{ userId, isOnline }`) to all connected clients so the **Find People** directory displays live **Online** / **Offline** badges across the entire platform.

![Figure 4: Global User Search and Real-Time Presence in Find People](docs/screenshots/Screenshot%202026-12-08%20072854.png)
*Figure 4: The Find People modal (`GET /api/friends/search`) showing live Online/Offline badges updated via `userPresenceUpdate` (`ahmed` Online with Friends + Message actions; `bebo`, `kero`, and `mina` Offline with Add Friend actions).*

### 6.3 Multi-Room Isolation, Private DMs & Invite-Only Groups (Part 1 — Feature 1)
Every new user starts with zero public rooms. Accepted friends can open deterministic 1-to-1 Direct Messages (`dm:<id1>:<id2>`) or create invite-only private groups (`grp_*`). Every room operation enforces `ChatService.verifyRoomMembership()`, and messages are broadcast strictly to `this.server.to(roomId).emit('newMessage', message)`.

![Figure 5: Authenticated Private Chat Workspace](docs/screenshots/Screenshot%202026-12-08%20072831.png)
*Figure 5: The authenticated `/chat` workspace for `hana (@hana)` showing green WebSocket `Connected` status, Simulate Disconnect toggle, Live Stats (`/admin`) link, Direct Messages (`ahmed` online), Private Groups (`Project1`), Friends tab, sequence counter (`Seq: #0`), and rate limit indicator (`2 msg/s`).*

### 6.4 Persistence, Monotonic State Recovery, Typing Indicator, Rate Limiting & Admin Moderation (Part 1 — Features 2, 3, 4, 6 & 7)
- **Message Persistence (Feature 6)** & **State Recovery (Feature 3)**: Every message is persisted to MongoDB with an atomic per-room monotonic `seq` number (`seq #2`, `#3`, ..., `#11`). Clients persist `lastSeq` per room in `localStorage` and emit `syncMessages({ roomId, lastSeq })` on reconnect (testable via the header **Simulate Disconnect / Reconnect & Sync** button) to receive `missedMessages` without duplicates or loss.
- **Typing Indicator (Feature 2)**: `ChatWorkspace` emits `typingStart` on input and debounces `typingStop` after `2000ms` or immediately on submit; `ChatGateway` relays `userTyping` to all other members in the same room.
- **Rate Limiting (Feature 4)**: `RateLimiterService` enforces a sliding window of `2 messages / 1000ms` per user, rejecting bursts before persistence/broadcast and notifying the sender with a cooldown countdown.
- **Admin Permissions — Mute & Kick / Remove (Feature 7)**: Platform admins (`role: 'admin'`) and group creators (`room.admins`) can mute/unmute members (`AdminModerationService`) and kick/remove members (`ChatService.removeGroupMember`), broadcasting persistent `system` audit pills visible to all room members.

![Figure 6: Private Group Chat with Persistence, Monotonic Sequence Numbers, and Admin Moderation](docs/screenshots/Screenshot%202026-12-08%20072841.png)
*Figure 6: Active private group `Project1` showing persisted messages with monotonic sequence numbers (`seq #2`–`#11`), `ADMIN` badge on `@hana`, live moderation system pills (`ahmed was muted by hana. #3`, `ahmed was unmuted by hana. #4`, `ahmed was kicked/removed from the group by hana. #6`, `hana added ahmed to the group. #7`), and `Members (2)` management button.*

### 6.5 Part 2 — Live SSE Statistics Dashboard (`/admin`)
Served by the **same NestJS application on port `3001`**, `StatsController` exposes `@Sse('stats/stream')`. `StatsAggregatorService` listens to `chat.*` events via `@OnEvent(...)` (zero coupling to `ChatModule`) and streams real-time JSON metrics (`messagesPerMinute`, `largestRoom` with human-readable group names & anonymized `Private DM #N` labels, `mostActiveUser`, `connectedUsersCount`, and `roomBreakdown`) every second to `frontend/src/app/admin/page.tsx` via native browser `EventSource`. A complete live walkthrough of both Part 1 and the Part 2 `/admin` SSE dashboard is demonstrated in the [Live Demo Video](https://drive.google.com/file/d/1KIQmhNscTHfh5NogHODmTqf80HXjbpfb/view?usp=drive_link).
