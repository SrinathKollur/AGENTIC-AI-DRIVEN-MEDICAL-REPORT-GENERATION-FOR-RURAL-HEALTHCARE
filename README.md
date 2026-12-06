# CareNote Rural Lab Explainer — Agentic AI Medical Report Assistant

An educational MERN + deterministic multi-agent prototype for **Agentic AI-Driven Medical Report Generation for Rural Healthcare** (B.Tech CSE TDP Project, Vivekananda Global University, Jaipur).

> **Educational Summary Only:** Not a diagnosis or prescription. No clinical accuracy or deployment is claimed. See [MVP_SPEC.md](./MVP_SPEC.md) for the honest gap analysis vs. the project paper/report/PPT.

## Project Structure
- `/client` — React + Vite + Tailwind CSS + `pdfjs-dist` + `jsPDF` (embedded `NotoSansDevanagari` font) + EN/HI i18n
- `/server` — Node.js + Express + `zod` + `multer` (4 MB memory storage) + `@google/genai` + `mongoose` (7-day TTL) + deterministic 6-agent pipeline
- `/samples` — Watermarked `"SYNTHETIC – NOT A REAL PATIENT"` test reports (CBC PDF, Sugar+Lipid PNG, Missing-Range Liver/Kidney PDF, Adversarial TXT)

## Quick Local Run
1. **Backend (`/server`):**
   ```bash
   cd server
   cp .env.example .env   # optional: add GEMINI_API_KEY and MONGODB_URI
   npm install
   npm test               # run Vitest unit tests
   npm run dev            # starts http://localhost:5000
   ```
   *Note:* If `GEMINI_API_KEY` or `MONGODB_URI` are empty, the server automatically runs in **degraded rule-based / stateless mode**.

2. **Frontend (`/client`):**
   ```bash
   cd client
   cp .env.example .env   # leave VITE_API_URL empty in dev to use Vite proxy, or set http://localhost:5000
   npm install
   npm run dev            # starts http://localhost:5173
   ```

## Production Build Verification
```bash
cd server && npm run build
cd ../client && npm run build
```

## Vercel Deployment (2 Projects from 1 GitHub Repo)
- **Backend Vercel Project:** Root directory `server`, Build command `npm run build` (or default), Env vars: `GEMINI_API_KEY`, `GEMINI_MODEL=gemini-2.5-flash-lite`, `MONGODB_URI`, `CLIENT_ORIGINS=https://<your-client>.vercel.app`.
- **Frontend Vercel Project:** Root directory `client`, Framework `Vite`, Build command `npm run build`, Output directory `dist`, Env var: `VITE_API_URL=https://<your-server>.vercel.app`.
