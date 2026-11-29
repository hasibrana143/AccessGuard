# AccessGuard — Acceptance Checklist

The canonical acceptance criteria live in the `docs/` tree; this file is the
executable checklist and the pointer to the evidence. When the two disagree,
`docs/` wins on the criteria and this file wins on the evidence.

## The release gate

The tree is releasable only when **every** row below is PASS and an
independent security review returns **READY (Critical 0, High 0)**.

| # | Gate | Command / evidence | Current |
|---|---|---|---|
| 1 | Source-only typecheck | `npx tsc -p tsconfig.check.json --noEmit` | PASS — exit 0 |
| 2 | Lint | `npm run lint` | PASS — 0 errors |
| 3 | Unit suite + coverage gate | `npx vitest run --coverage` | PASS — 54 files, **1304/1304**; **72.88/64.87/76.61/75.91** (thresholds 55/50/58/57) on the Scope 3 + 3b tree (`60df224`) |
| 4 | Build | `npm run build` | PASS — exit 0, 116 static pages |
| 5 | Browser E2E | `npx playwright test --project=chromium` | PASS — **79 passed**, 0 failed, 0 skipped on the Scope 3 + 3b tree (`60df224`) |
| 6 | Dependency audit | `npm audit --audit-level=high` | PASS — Critical 0 / High 0 (15 moderate) |
| 7 | Secret scan | the tracked-file pattern scan | PASS — no live credential |
| 8 | CI workflows | CI · Docker · Deploy · AccessGuard Scan on the pushed head | PASS — all four green on `40ee046` (CI 46228374527 · Docker 46228374625 · Deploy 46228374602 · AccessGuard Scan 46228374524; the Deploy and Scan steps are the documented secret-gated skips, so no deployment and no self-scan are claimed) |
| 9 | Independent security review | `.ai/SECURITY-REVIEW-22.md` · the twenty-third is `.ai/SECURITY-REVIEW-23.md` | **NOT READY — Critical 0, High 4, Medium 0, Low 2** (the twenty-second review, tree `871d1cc`); its six findings are **closed at their root cause** (Scopes 1 and 2) and the four further under-refusals of the same holder family the CTO measured are closed in Scopes 3, 3b and 3c. The **twenty-third** independent review is **PENDING** — the gate opens only on **READY (Critical 0, High 0)** |

## The per-finding acceptance criteria

Every finding of an independent review must satisfy all five:

1. a **permanent regression** is shipped that fails before the fix and passes
   after it;
2. the fix is made at the **shared root cause**, not by blocking only the literal
   payload;
3. the complete prior-review unsafe matrices are re-run and every unsafe
   direction produces **0 fixes and 0 writes**;
4. the **legitimate-behaviour** matrix is re-run and every listed behaviour stays
   writable or harmless;
5. the gate suite above is re-run and stays green.

## The evidence locations

| Evidence | File |
|---|---|
| The current phase, the blockers and the next action | `.ai/STATE.md` |
| The executable backlog | `.ai/TASKS.md` |
| The test evidence of every run | `.ai/TEST-STATUS.md` |
| The security dispositions of every review | `.ai/SECURITY-STATUS.md` |
| The review artifacts | `.ai/SECURITY-REVIEW-*.md` |
| The accepted fail-closed false positives | `.ai/RISKS.md` |
| The decisions and their rationale | `.ai/DECISIONS.md` |
| The pipeline runs | `.ai/DEPLOYMENT.md` |
| The cycle report | `.ai/FINAL-REPORT.md` |
