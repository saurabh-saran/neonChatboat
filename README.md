# NEON AI

NEON AI is an existing React/Vite frontend and Express/Mongoose backend workspace.

## Local development

Requirements: Node.js 20.19 or newer, npm, MongoDB, and a Gemini API key.

1. Copy the root `.env.example` to `.env` and fill in the local MongoDB URI and Gemini API key.
2. Run `npm install`.
3. Run `npm run dev` from the repository root. Vite serves the frontend at `http://localhost:5173` and proxies `/api` to the backend on port 5000.

## Free deployment layout

Keep the repository root as the Vercel project root so Vercel can use the root npm workspace and lockfile. Set the Vercel output directory to `client/dist`.

### Render backend

- Root directory: `server`
- Build command: `npm install`
- Start command: `npm start`
- Plan: Free Web Service
- Set `NODE_ENV=production` and the variables listed below in Render's Environment settings. Render supplies `PORT` automatically.

### Vercel frontend

- Root directory: repository root (`.`)
- Build command: `npm run build -w client`
- Output directory: `client/dist`
- Plan: Hobby
- Set `VITE_API_URL` to `https://<your-render-service>.onrender.com/api`.

`VITE_API_URL` is a public URL, not a secret. Gemini and MongoDB credentials belong only in Render's backend environment.

### Render environment variables

| Variable | Value |
| --- | --- |
| `NODE_ENV` | `production` |
| `MONGODB_URI` | MongoDB Atlas connection string for the NEON database |
| `GEMINI_API_KEY` | Gemini API key, backend only |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` |
| `GEMINI_FALLBACK_MODEL` | `gemini-3.8-flash` |
| `GEMINI_TIMEOUT_MS` | `30000` |
| `CLIENT_URLS` | Comma-separated exact Vercel origin(s), for example `https://your-project.vercel.app` |
| `PORT` | Supplied by Render; do not set a fixed value in production |

Both configured Gemini model IDs are restricted in the backend to the Free Tier model allowlist. MongoDB Atlas must have a database user and network access that permits the Render service to connect. Percent-encode reserved characters in Atlas usernames/passwords before putting them in the URI.

The backend stores uploaded image data in MongoDB. Multer uses memory storage; uploads do not depend on Render's temporary filesystem.

## Environment templates

- Root `.env.example`: local workspace development.
- `server/.env.example`: backend variables for Render; use Render Environment settings in production.
- `client/.env.example`: public Vite API URL template; use Vercel Environment Variables for production.

Do not commit `.env`, `.env.local`, or any deployment secrets.
