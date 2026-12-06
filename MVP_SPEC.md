# MVP Specification — Agentic AI-Driven Medical Report Generation for Rural Healthcare

> **Status:** Academic Prototype / TDP Sem-3 MVP (Educational & Demonstration Use Only)  
> **Project:** Agentic AI-Driven Medical Report Generation for Rural Healthcare  
> **Team & Institution:** Mohit Silhare, Abhishek Mishra, Srinath Kollur, Aslam Ansari, Ishita Chugh · B.Tech CSE, Vivekananda Global University, Jaipur · Guide: Mr. Shubham Sharma  
> **Important Notice:** No clinical accuracy, diagnostic capability, performance benchmarks, or live clinical deployment are claimed. All figures cited from the source documents (e.g., Red-flag recall ≥ 95%, Field-extraction F1 ≥ 0.90, Unsupported-claim rate ≤ 2%, WER ≤ 15%, Clinician edit rate < 14%, Time to report ≤ 3 min) are **proposed pilot design targets**, not measured results.

---

## 1. Summary of Source Documents (Step 0 Analysis)

This MVP is derived from three reference project documents in the repository root (kept unmodified):
1. Presentation (`Agentic_AI_Medical_PPT.pptx` / `Agentic_AI_Medical_Report_Generation_November_2026.pdf`)
2. IEEE-Style Research Paper (`Agentic AI, Rural Healthcare, Medical.pdf`)
3. 15-Page Project Report (`TDP_Report_Agentic_AI_Medical_Report_Generation_15pages.pdf`)

### 1.1 Problem Context & Objectives
- **Rural Healthcare Documentation Gap:** ~69% of India's population is rural (Census 2011), while Community Health Centres (CHCs) face a **79.5% specialist shortage** (Rural Health Statistics 2021–22; only **541 of 5,480 CHCs** have all four specialists, and only **45.1% of PHCs** function 24×7). Frontline workers (doctors, nurses, ANMs, ASHAs) handle both clinical care and documentation under heavy workloads. Notes are often handwritten, fragmented, or spoken in regional/code-mixed Hindi-English, leading to delayed, inconsistent referrals while existing digital tools assume reliable internet, typed English, and dedicated data-entry staff.
- **Core Objectives:**
  1. Design an agentic workflow where every generated statement is traceable to captured patient data (`factId`) or a local versioned guideline passage (`guidelineId`, e.g., `[G-017]`).
  2. Separate generative drafting from deterministic safety checks (schema validation, range checks, contradiction detection, unsupported-claim checks, red-flag escalation).
  3. Enforce human oversight before release (clinician sign-off gate in the paper; consent + disclaimer + doctor-handoff summary in this patient-facing MVP).
  4. Support bilingual Hindi/English output, low-connectivity fallback, privacy awareness (DPDP Act, 2023), and standards-oriented export (FHIR R4 / ABDM path).

### 1.2 Documented Architecture & Principles
- **Five-Agent Workflow + Deterministic Orchestrator:**
  1. **Intake Agent:** Captures voice/text input, detects language, performs ASR, flags uncertain tokens/negations, and checks mandatory fields.
  2. **Extraction Agent:** Schema-constrained structured clinical extraction with `value`, `status` (`confirmed`, `uncertain`, `not_mentioned`, `manually_corrected`), and provenance (`source_span_id`).
  3. **Retrieval Agent:** Searches a local, versioned guideline store preserving `guideline_id`, title, issuer, version, effective date, and review status; returns `"no local reference found"` if nothing matches.
  4. **Drafting Agent:** Generates readable sections using **separated** patient facts and guideline text, attaching claim-level citations (`factIds` + `guidelineIds`).
  5. **Safety Agent:** Neuro-symbolic deterministic verification (schema validity, units/numbers, contradictions, unsupported-claim detection, configurable red-flag checks). Failures loop back to Drafting or halt for human review.
- **Deterministic State Machine & Immutable Blackboard:** A deterministic orchestrator controls state transitions, retries, and stop conditions—an LLM never decides workflow control flow. An append-only shared state prevents earlier stages from silently dropping symptoms, negations, or units.
- **Missing vs. Normal Handling:** Missing or unmentioned fields (`not_mentioned`) must never be assumed normal or negative (e.g., an unmentioned allergy is not "no allergy"; a missing lab reference range cannot be treated as "Normal").
- **Offline-First Edge & Interoperability:** Designed conceptually for a facility edge server (local quantized 3B–8B SLMs like MedGemma via `llama.cpp`/ONNX, IndicConformer/IndicWhisper ASR, SQLCipher encrypted storage, delayed FHIR R4 / ABDM Release 6.5.0 sync queue).
- **Weighted Decision Matrix (Team Judgement Only):**
  - Criteria & Weights: Clinical safety (25%), Factual grounding (20%), Offline/edge (15%), Multilingual (15%), Adaptability (15%), Deployment cost (10%).
  - Weighted Totals (out of 5.00): **Approach D — Multi-Agent + Clinician Review: 4.40**, Approach C — RAG Pipeline: **3.50**, Approach A — Template/Rules: **3.15**, Approach B — Single-Pass LLM: **2.55**.
  - Explicitly documented as team-assigned design judgement, not experimental measurements.
- **Documented Limitations:** Literature and design study only; no real patient data, clinical trial, or hardware benchmark; automation bias and alert fatigue unmeasured; DPDP Act 2023 compliance and ABDM conformance require formal governance and profile validation beyond generic encryption or FHIR JSON.

---

## 2. Gap Analysis: Documented Method vs. This MVP

| Dimension | Documented Design (Paper / Report / PPT) | This MVP Implementation (Honest Scope) | Deviation / Status |
| :--- | :--- | :--- | :--- |
| **Primary User & Input** | Clinician / ANM / ASHA inputs voice or text clinical encounter notes; generates clinician encounter report. | Patient or health worker uploads a lab report (PDF / JPG / PNG) or selects a synthetic report; generates a **patient-friendly explanation** + doctor handoff card. | **Intentional MVP pivot** for safe, testable 1-day exam demo without live clinical encounters. |
| **Review & Release Gate** | Mandatory **Clinician Sign-Off Gate** before any report can be released, edited, or exported. | **Patient-facing MVP**: uses mandatory user **consent + medical disclaimer gate** before showing results, a **"Show this to your doctor / ANM"** summary card, and an optional `"Reviewed by (Clinician Name & Notes)"` field. | **Explicit Deviation:** Highlighted in UI and docs; does not impersonate a signed clinical order. |
| **AI Runtime & Connectivity** | Offline-first facility edge server with on-device quantized 3B–8B SLMs (`llama.cpp` / ONNX, MedGemma). | **Cloud Gemini API** (`@google/genai`, model from `GEMINI_MODEL` env) when online + **deterministic rule-based & template fallback** + bundled **Offline Demo Mode** when offline or API fails. | **Deviation from offline-first LLM:** Cloud API used for reasoning/vision; deterministic fallback guarantees offline/exam reliability. |
| **Voice / Speech Input** | On-device ASR (IndicConformer / IndicWhisper) for Hindi-English code-mixed speech. | **Out of scope** for ASR. Includes **browser-dependent Web Speech API (`speechSynthesis`) read-aloud** for results (clearly labeled browser-dependent). | **Cut to fit MVP scope.** |
| **Database & Privacy** | Local encrypted SQLite/SQLCipher + full-disk encryption + role-based access + offline sync queue. | **MongoDB Atlas** (`mongoose`) storing **only anonymized structured summaries** (no raw files, no patient names/IDs) with a **7-day TTL index**; degrades cleanly to stateless mode if DB is unavailable. | **Adapted for MERN/Vercel:** Cloud DB with strict data minimization + honest notice that Gemini API is cloud-based. |
| **Guidelines & RAG** | Local versioned guideline index (WHO/UNICEF IMCI, MoHFW) with expiry tracking. | Local versioned JSON (`server/src/data/guidelines.json`) with 18 common lab test entries (`G-001`–`G-018`), issuer, version, date, and `"demo content – needs clinician approval"` status. | **Implemented as scoped curated JSON.** |
| **Safety Verification** | Neuro-symbolic Safety Agent (schema, units, ranges, contradictions, unsupported claims, red flags) + NLI entailment check. | Deterministic Safety Agent in Node.js: Zod schema, unit/number sanity, per-sentence `[F-xxx]`/`[G-xxx]` citation check, diagnosis/prescription blocklist regex, contradiction check, configurable red-flag alerts, 1-retry regeneration + template fallback. | **Implemented (NLI classifier replaced by deterministic citation & regex verifier).** |
| **Interoperability Export** | HL7 FHIR R4 Bundle compliant with ABDM Release 6.5.0 profiles + bilingual PDF. | Client-side **bilingual EN/HI PDF** via `jsPDF` with embedded Devanagari font (`NotoSansDevanagari`) + **FHIR-like JSON export** explicitly labeled **"NOT ABDM-conformant"**. | **Partial (P2):** Generic FHIR-like DiagnosticReport/Observation Bundle for structure demo only. |

---

## 3. Capability Matrix (What Is Real vs. Rule-Based vs. Simulated)

| Feature / Module | Classification | Implementation Details |
| :--- | :--- | :--- |
| **PDF Text Parsing** | **RULE-BASED (Real Library)** | Client-side preview & server-side extraction via `pdfjs-dist` (no AI needed for selectable PDFs). |
| **Image / Scan OCR** | **REAL AI (Gemini Vision)** / **SIMULATED (Demo Mode)** | Real uploaded JPG/PNG images are read via Gemini multimodal vision. In Demo Mode or when Gemini is offline, bundled synthetic scan metadata/fallback is used. |
| **Structured Lab Extraction** | **REAL AI (Gemini JSON Schema)** + **RULE-BASED Fallback** | Gemini constrained JSON schema extraction (`responseJsonSchema`) with deterministic regex/table parser fallback (`Test \| Value \| Unit \| Range`). |
| **Guideline Retrieval** | **RULE-BASED (Local Versioned JSON)** | Deterministic keyword/alias matching against `server/src/data/guidelines.json` (`G-001`–`G-018`). Returns `"no local reference found"` on miss. |
| **Range Comparison & Red Flags** | **RULE-BASED (Deterministic Code)** | Pure JS numeric comparison against printed report ranges (`Low`/`Normal`/`High`/`Unable to judge`). Red-flag rules use placeholder thresholds clearly marked as needing clinician approval. |
| **Plain-Language Drafting (EN/HI)** | **REAL AI (Gemini)** + **RULE-BASED Template Fallback** | Gemini writes plain-language explanations citing `[F-xxx]` and `[G-xxx]`; falls back to verified bilingual EN/HI templates if Gemini fails or Demo Mode is on. |
| **Safety Verification & Retry Gate** | **RULE-BASED (Deterministic Code)** | Validates schema, units, citations, diagnosis/Rx blocklist, and contradictions; triggers max 1 regeneration, else falls back to templates. |
| **Bilingual PDF Download (EN/HI)** | **RULE-BASED (Real Client Export)** | Client-side `jsPDF` with embedded `NotoSansDevanagari-Regular.ttf` so Hindi script renders cleanly without garbled boxes. |
| **Voice Read-Aloud** | **BROWSER-DEPENDENT** | Uses browser `window.speechSynthesis`; availability of Hindi (`hi-IN`) voices depends on the user's OS/browser. |
| **Persistence (MongoDB Atlas)** | **REAL DB (with Degraded Mode)** | Anonymized summaries stored with 7-day TTL index; runs in memory/stateless mode if `MONGODB_URI` is missing or unreachable. |
| **Synthetic Lab Samples & Demo Mode** | **SIMULATED / DEMO** | 4 clearly watermarked `"SYNTHETIC – NOT A REAL PATIENT"` samples + offline Demo Mode for reliable viva/exam playback. |
| **FHIR-like JSON Export** | **SIMULATED / DEMO (Structural)** | Generates an HL7 FHIR R4-shaped Bundle JSON (`Patient` anonymized, `Observation`s, `DiagnosticReport`), explicitly labeled **NOT ABDM-conformant**. |

---

## 4. Assumptions & Out-of-Scope Items

### 4.1 Explicit Assumptions
1. **Model Configuration:** The Gemini model ID is read exclusively from `process.env.GEMINI_MODEL` (defaulted in `.env.example` to `gemini-2.5-flash-lite`, verified active on the Google AI Studio free tier). No model name is hardcoded in application code; if `GEMINI_API_KEY` or `GEMINI_MODEL` is missing, the backend automatically executes the deterministic fallback path.
2. **Serverless Deployment Constraints (Vercel Hobby):** Uploads are capped at **4 MB** (below Vercel's 4.5 MB request-body ceiling), stored strictly in **Multer memory buffers**, with zero local disk writes and lean AI calls to fit serverless execution timeouts.
3. **Guideline & Threshold Authority:** All educational snippets (`G-001`–`G-018`) and red-flag thresholds are **placeholder demo content** sourced from widely published general health education concepts and require formal clinician approval before any clinical use.
4. **No Patient Identity Storage:** Users are instructed not to rely on the system as an EHR; the backend strips/does not persist names, phone numbers, ABHA IDs, or raw uploaded files.

### 4.2 Out of Scope for This MVP
- Live audio/microphone ASR (IndicConformer / IndicWhisper) and regional Rajasthani/Marwari dialects.
- Local quantized SLM inference (`llama.cpp` / ONNX / MedGemma) inside browser or Vercel Hobby functions.
- User authentication, role-based clinic accounts, or real ABDM Health Information Exchange (HIE-CM) sandbox integration.
- Clinical diagnosis, medication dosing/prescription generation, or drug-drug interaction engines.
- Clinical validation trials or real patient data processing.
