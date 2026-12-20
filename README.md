# ProjectFlow

ProjectFlow is a collaborative workspace for planning work, communicating with a team, and shipping software. It brings project boards, real-time chat, meetings, and a browser-based coding workspace into one application.

**[Open the live app](https://projectflow-d9dk.onrender.com)** · **[Download desktop releases](https://github.com/ShashwatEv/projectflow/releases/tag/Projectflow)**

## What you can do

- **Plan and track work:** Create projects, manage Kanban boards, prioritize and triage tasks, plan sprints, and review team velocity.
- **Coordinate with your team:** Use public or private channels, direct messages, presence, replies, file attachments, and voice notes.
- **Meet and share:** Join project meetings with audio, video, screen sharing, and invite links.
- **Build together:** Use the Code Studio editor, inspect changes, work with GitHub pull requests, and request AI-assisted code edits.
- **Manage access:** Use email authentication, two-factor verification, and desktop QR sign-in through the mobile Authenticator.
- **Choose your workspace look:** Switch between Sky Light and Aqua Dark themes, with accessibility and motion preferences.

## Technology

| Area | Stack |
| --- | --- |
| Web application | React 18, TypeScript, Vite, Tailwind CSS |
| Backend | Supabase Auth, PostgreSQL, Row Level Security, Realtime, Storage, Edge Functions |
| Editor and visuals | Monaco Editor, React DnD, Recharts, Three.js |
| Desktop | Electron for Windows, macOS, and Linux |
| Mobile | Expo / React Native app in [`mobile/`](./mobile/README.md) |
| Hosting | Render |

## Requirements

- Node.js **22.12 or newer** and npm for the web and desktop project.
- A Supabase project for authentication and backend features.
- Git to clone the repository.

## Run the web app locally

1. Clone the repository and install dependencies:

   ```bash
   git clone https://github.com/ShashwatEv/projectflow.git
   cd projectflow
   npm install
   ```

2. Copy the environment template and configure the required Supabase values:

   ```powershell
   Copy-Item .env.example .env
   ```

   | Variable | Required | Purpose |
   | --- | --- | --- |
   | `VITE_SUPABASE_URL` | Yes | Supabase project URL |
   | `VITE_SUPABASE_ANON_KEY` | Yes | Public Supabase anon/publishable key |
   | `VITE_SUPER_ADMIN_EMAIL` | No | Email used to enable the app's admin UI |
   | `VITE_APP_URL` | No | Public site origin used in meeting invite links |
   | `VITE_DESKTOP_AUTH_REDIRECT_URL` | No | Desktop OAuth callback; defaults to `projectflow://auth/callback` |
   | `VITE_MEETING_ICE_SERVERS` | No | JSON array of custom WebRTC STUN/TURN servers |

   Never put a Supabase service-role key, database password, or other private credential in a `VITE_*` variable: Vite embeds these values in the client bundle. Configure private service credentials in the appropriate server-side environment. AI features can use a user's OpenRouter key stored in the app; do not build a private provider key into the web client.

3. Start the development server:

   ```bash
   npm run dev
   ```

   Vite prints the local URL, usually `http://localhost:5173`.

## Supabase setup

1. Create a Supabase project and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in `.env`.
2. Review and apply the timestamped SQL files in [`supabase/migrations/`](./supabase/migrations/) in filename order using the Supabase SQL Editor. Apply and verify migrations in a development project before production.
3. For desktop QR sign-in, also review and apply [`qr_login_sessions.sql`](./supabase/migrations/qr_login_sessions.sql).
4. Deploy and configure the Edge Functions in [`supabase/functions/`](./supabase/functions/) required by the features you enable. Store function secrets in Supabase; do not expose them in client-side environment variables.

For desktop OAuth, add `projectflow://auth/callback` (or your configured redirect URL) to **Supabase → Authentication → URL Configuration → Redirect URLs**.

If you provide custom meeting ICE servers, `VITE_MEETING_ICE_SERVERS` must be a non-empty JSON array. For example:

```env
VITE_MEETING_ICE_SERVERS=[{"urls":"stun:stun.example.net:3478"},{"urls":"turn:turn.example.net:3478","username":"short-lived-user","credential":"short-lived-password"}]
```

The app has default public STUN servers; restrictive networks may require a TURN provider. Use short-lived TURN credentials where supported.

## Desktop app

For local development, start Vite in one terminal and Electron in another:

```powershell
# Terminal 1
npm run dev -- --host 127.0.0.1

# Terminal 2
npm run desktop:dev
```

To build a desktop installer for the current platform:

```bash
npm run desktop:package
```

Build output is written to `release/`.

## Android app

The Expo mobile client is a separate project under [`mobile/`](./mobile/README.md). Configure its `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY` values from `mobile/.env.example`, then follow its README to start Expo or create an Android build.

## Checks and scripts

Run these commands from the repository root:

| Command | Description |
| --- | --- |
| `npm run typecheck` | TypeScript type check |
| `npm run lint` | ESLint |
| `npm run test:run` | Run the Vitest suite |
| `npm run build` | Build the web application |
| `npm run preview` | Preview the production build locally |
| `npm run desktop:dev` | Launch Electron against the local Vite server |
| `npm run desktop:package` | Build the web bundle and package Electron |

When adding or changing dependencies, run `npm install` and commit the updated `package-lock.json`. This keeps clean CI installs with `npm ci` reproducible.

## Repository map

| Path | Contents |
| --- | --- |
| `src/app/` | Application shell, pages, and UI components |
| `src/context/` | Authentication, workspace, and theme state |
| `src/styles/` | Shared styles and theme definitions |
| `supabase/migrations/` | Database schema and policy changes |
| `supabase/functions/` | Supabase Edge Functions |
| `electron/` | Electron main process and preload |
| `mobile/` | Separate Expo / React Native application |

## License

ProjectFlow is licensed under the [GNU General Public License v3.0](./LICENSE). For commercial licensing inquiries, contact [Shashwat Singh on LinkedIn](https://www.linkedin.com/in/shashwat-singh-ji).
