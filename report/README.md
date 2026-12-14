# svgcase Report Relay (`report/` + `edge-functions/report.js`)

Zero-dependency Fetch API relay that accepts structured user feedback and optional diagnostic logs from `svgcase` (standalone web, GitHub Pages via CORS, and `?embed=1` inside `svguest` / TBtools-II) and creates a formatted GitHub Issue on `JieqiangHe/svgcase`.

## EdgeOne Pages Setup

1. Create a **Fine-grained Personal Access Token** on GitHub:
   - **Resource owner**: `JieqiangHe`
   - **Repository access**: Only select repositories → `JieqiangHe/svgcase`
   - **Repository permissions**: `Issues` → **Read and write** (leave all other permissions at *No access*; `Metadata: Read-only` is granted automatically).
2. In **EdgeOne Pages Console → Project Settings → Environment Variables**, add:
   - `GITHUB_REPORT_TOKEN`: the fine-grained PAT from Step 1 (secret).
   - `GITHUB_REPORT_REPO` *(optional)*: defaults to `JieqiangHe/svgcase`. Change to a private repo (e.g. `JieqiangHe/svgcase-reports`) at any time without code edits.
   - `REPORT_ALLOWED_ORIGINS` *(optional)*: comma-separated extra allowed CORS origins.
3. *(Recommended)* Add an **EdgeOne Rate Limiting** rule for path `/report` (e.g., 5 requests per 10 minutes per IP) in addition to the built-in isolate limiter and honeypot/dwell-time checks.

Until `GITHUB_REPORT_TOKEN` is configured, `POST /report` returns HTTP `503` (`NOT_CONFIGURED`) and the catalog UI cleanly guides users to **Open on GitHub**, **Copy**, or **Save .md**.

## Testing

```bash
node --test report/report.test.mjs
```
