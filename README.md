<div align="center">

# Munshi ji.

### *"Bolo. Ho gaya."*

**Hands-Free Hinglish Voice *Udhaar* Ledger for Indian Micro-Merchants**

<br />

[![License: MIT](https://img.shields.io/badge/License-MIT-D8F54A?style=for-the-badge&labelColor=14171F&logo=opensourceinitiative&logoColor=D8F54A)](./LICENSE)
[![React + Vite](https://img.shields.io/badge/React_19_+_Vite_8-2140E8?style=for-the-badge&labelColor=14171F&logo=react&logoColor=D8F54A)](https://vite.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript_5.8-2140E8?style=for-the-badge&labelColor=14171F&logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Express](https://img.shields.io/badge/Express_5-14171F?style=for-the-badge&labelColor=2140E8&logo=express&logoColor=white)](https://expressjs.com/)
[![Docker](https://img.shields.io/badge/Docker_Ready-2140E8?style=for-the-badge&labelColor=14171F&logo=docker&logoColor=D8F54A)](./Dockerfile)
[![Vercel](https://img.shields.io/badge/Vercel_Ready-14171F?style=for-the-badge&labelColor=14171F&logo=vercel&logoColor=D8F54A)](./vercel.json)
[![Gemini AI](https://img.shields.io/badge/Gemini_AI-Optional-D8F54A?style=for-the-badge&labelColor=14171F&logo=googlegemini&logoColor=2140E8)](./.env.example)

<br />

[Features](#features) &bull; [Architecture](#architecture) &bull; [Quick Start](#quick-start) &bull; [Voice Commands](#voice-commands) &bull; [Deploy](#deploy)

<br />

<!-- Drop your thumbnail or dashboard screenshot at docs/preview.png -->
<img src="docs/preview.png" alt="Munshi ji — Hands-Free Hinglish Voice Udhaar Ledger Dashboard" width="100%" />

</div>

---

## Why Munshi ji?

At a busy Indian *kirana*, medical, or hardware counter, shopkeepers juggle customers while tracking credit (*udhaar*) and partial repayments. Flipping through a paper *khata* or tapping mobile forms mid-sale slows billing, creates missed entries, and makes collection follow-ups awkward.

**Munshi ji** acts as a calm, voice-first counter assistant built on **confirmation-gated safety**:

- **Natural counter speech:** Understands Romanized Hinglish, Devanagari script, and Indian number idioms without forcing scripted phrasing.
- **Draft-before-persist:** Every spoken or typed command opens an inspectable draft card (*"Sahi hai?"*) and saves to `localStorage` **only after explicit confirmation** (*"Haan"* or tap **Confirm**).
- **Zero-key out of the box:** Runs 100% locally in the browser on first boot, and automatically upgrades to **Gemini multimodal audio** whenever `GEMINI_API_KEY` is present.

---

<a id="features"></a>

## Key Features

| Capability | What It Does at the Counter |
| :--- | :--- |
| **Hinglish & Devanagari Parser** | Transliterates Devanagari (`०-९` numerals, names, verbs) and normalizes Indian idioms (`dedh sau` = ₹150, `paune do sau` = ₹175, `dhai sau` = ₹250, `hazaar` = ₹1,000), including bare implied credit. |
| **Disambiguation & Mid-Entry Edits** | Resolves duplicate names (*"Sharma ji"* &rarr; **Ramesh Sharma** vs. **Suresh Sharma**) and supports inline spoken corrections (*"Nahi, 500 tha"*) before committing. |
| **New Customer Carry-Over** | Detects unknown customer names (with or without honorifics) and carries the spoken amount and due date straight into a credit draft once adding the customer is confirmed. |
| **Balance & Pending Lookups** | Answers single-customer checks (*"Gupta ji ka total kitna hua"*) and shop-wide queries (*"Kis-kis ka paisa baaki hai?"*), filtering the ledger and reading totals aloud. |
| **Partial Repayments & UPI Reminders** | Logs partial repayments against pending balances and previews ready-to-send WhatsApp messages with `upi://pay` deep links (safely simulated, never auto-sent). |
| **EOD Cashbook & Indian TTS** | Summarizes today's credit issued, collections received, and total outstanding *udhaar*; speaks back in clean Romanized Hinglish using prioritized Indian neural voices. |

---

<a id="architecture"></a>

## Dual-Engine Architecture

```mermaid
graph LR
    Input["Counter Mic / Demo Chip / Keyboard"] --> Check{"GEMINI_API_KEY set & Auto mode?"}
    Check -- "No / Force Local" --> Local["Web Speech API + hinglishParser.ts"]
    Check -- "Yes (AI Active)" --> Rec["MediaRecorder (6s / silence stop)"]
    Rec -->|"POST /api/parse-voice"| Api["Express / Vercel Serverless API"]
    Api -->|"Structured JSON"| Gate["Draft & Disambiguation Gate"]
    Api -->|"No Key or Error: fallbackToLocal"| Local
    Local --> Gate
    Gate -->|"Explicit Confirm (Haan / Tap)"| Store["Versioned Local Ledger (localStorage)"]
    Gate --> TTS["Indian TTS Read-Back (use-voice.ts)"]
```

- **Local Mode (Zero API Keys):** Runs purely client-side using Web Speech API, `src/lib/hinglishParser.ts`, and browser `speechSynthesis`.
- **Gemini Multimodal Upgrade (Optional):** Sends counter audio clips to `/api/parse-voice` for noise-resilient transcription and structured JSON parsing, falling back seamlessly to Local Mode if the key is missing or unreachable.

---

<a id="quick-start"></a>

## Quick Start

### 1. One-Command Docker *(Zero API Keys Required)*

```bash
git clone https://github.com/yojit2016/Munshi-Ji.git && cd Munshi-Ji && docker compose up --build
```

Open **`http://localhost:3000`** — works immediately in Local Mode with no `.env` file.

### 2. Local Development

```bash
npm install && npm run dev
```

Optionally run the Express API server in a second terminal to serve `/api/*` on port `3000` (proxied automatically by Vite):

```bash
npm start
```

Verify types, tests, and production bundle:

```bash
npx tsc --noEmit && npm test && npm run build
```

<a id="deploy"></a>

### 3. Deploy to Vercel

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fyojit2016%2FMunshi-Ji)

1. Import **`https://github.com/yojit2016/Munshi-Ji`** in Vercel.
2. Vercel reads [`vercel.json`](./vercel.json), builds Vite to `dist/`, mounts [`api/index.mjs`](./api/index.mjs) for `/api/*`, and routes all SPA paths to `/index.html`.
3. *(Optional)* Add `GEMINI_API_KEY` in **Project Settings &rarr; Environment Variables** to enable Gemini multimodal audio.

---

<a id="voice-commands"></a>

## Sample Voice Commands

| Flow | Sample Command *(Hinglish / Devanagari)* | Outcome |
| :--- | :--- | :--- |
| **Live Sale (Credit)** | `Sharma ji ne 450 ka saman liya, kal denge` | Prompts disambiguation between Ramesh Sharma & Suresh Sharma, then opens ₹450 draft |
| **Mid-Entry Edit** | `Nahi, 500 tha` | Updates the active draft amount in place to ₹500 and re-prompts *Sahi hai?* |
| **New Customer Carry-Over** | `Sonu ke 500, kal lautaega` / `सोनू के 500 कल लौटाएगा` | Confirms adding **Sonu**, then opens a ₹500 tomorrow credit draft on `Haan` |
| **Pending Lookup** | `Kis-kis ka paisa baaki hai?` / `किस-किस का पैसा बाकी है` | Filters the ledger to **Pending** and reads total and per-customer balances aloud |
| **Repayment + UPI Reminder** | `Ramesh Sharma ne 200 de diye` &bull; `Ramesh Sharma ko yaad dila do` | Logs a ₹200 payment draft or opens a confirmation-gated WhatsApp + `upi://pay` reminder preview |
| **EOD Cashbook** | `Aaj ka hisaab batao` | Opens today's credit issued, collections received, transaction count, and total outstanding |

---

<details>
<summary><strong>Environment Variables</strong> <em>(Optional — only needed for Gemini AI Audio)</em></summary>

<br />

Copy [`.env.example`](./.env.example) to `.env` for local or Docker runs, or configure these in Vercel **Project Settings &rarr; Environment Variables**:

| Variable | Default | Description |
| :--- | :--- | :--- |
| `GEMINI_API_KEY` | *(unset)* | Google AI Studio key. Enables `/api/parse-voice` Gemini multimodal audio; omit to run in zero-key Local Mode. |
| `GEMINI_MODEL` | `gemini-3.5-flash-lite` | Overrides the Gemini model used by `server/index.mjs`. |
| `PORT` | `3000` | Port for local Node / Docker Express server (ignored on Vercel). |

</details>

<details>
<summary><strong>Project Structure</strong></summary>

<br />

```text
Munshi-Ji/
├── api/
│   └── index.mjs                  # Vercel Serverless Function entrypoint (re-exports Express app)
├── docs/                          # Documentation assets (place preview.png here)
├── server/
│   └── index.mjs                  # Express 5 server (/api/status, /api/parse-voice, dist/ SPA fallback)
├── src/
│   ├── components/
│   │   ├── counter-controls.tsx   # Settings dialog (engine toggle, voice picker) & Demo phrases
│   │   ├── ledger-panels.tsx      # DraftCard, CustomerLedger, CustomerChoices, ReminderPreview, SummaryModal
│   │   ├── voice-station.tsx      # VoiceTrigger mic button & VoiceWave visualizer
│   │   └── ui/                    # Accessible Radix + Tailwind v4 UI primitives
│   ├── hooks/
│   │   ├── use-ai-engine.ts       # Dual-engine status polling & /api/parse-voice client
│   │   ├── use-audio-recorder.ts  # MediaRecorder capture with 6s cap & silence auto-stop
│   │   ├── use-voice.ts           # SpeechRecognition + Indian TTS ranking & Devanagari sanitization
│   │   └── use-voice.test.tsx     # Voice safety, ranking, sanitization & retry unit tests
│   ├── lib/
│   │   ├── hinglishParser.ts      # Devanagari transliterator, Indian number idioms & intent parser
│   │   ├── hinglishParser.test.ts # Parser & ledger unit tests
│   │   └── ledger.ts              # Pure ledger balance math, commitDraft & initial seed data
│   ├── routes/
│   │   ├── __root.tsx             # TanStack Router root layout & error boundary
│   │   └── index.tsx              # Main Munshi ji counter controller & ledger workspace
│   ├── test/
│   │   ├── app-routing.test.tsx   # Router smoke tests
│   │   ├── counter-flows.test.tsx # End-to-end voice & keyboard counter flow tests
│   │   └── setup.ts               # Vitest jsdom setup
│   ├── main.tsx                   # React 19 SPA entry
│   └── styles.css                 # Counter & voice station design tokens
├── index.html                     # Vite HTML entry
├── vite.config.ts                 # Vite 8 + React + Tailwind v4 + TanStack Router + /api proxy
├── vercel.json                    # Vercel build, /api/* serverless routing & SPA rewrites
├── Dockerfile                     # Multi-stage Node 20 Alpine production build
├── docker-compose.yml             # Single-command container with /api/status healthcheck
├── .env.example                   # Optional Gemini API key template
└── LICENSE                        # MIT License
```

</details>

---

<div align="center">

Licensed under the [MIT License](./LICENSE) &copy; 2026 Yojit Pahwa.

</div>
