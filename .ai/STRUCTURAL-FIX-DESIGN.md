# Structural fix design — measure the runtime, do not predict it

Status: **DESIGN / FEASIBILITY** (2026-12-22). Owner decision: the structural fix is the chosen
direction (the whack-a-mole loop is on its fourth consecutive non-converging cycle).

## 1. The problem the loop cannot close

The writer's runtime gate (`scriptWrites` + `ScriptFunctions.resolve` in `src/lib/github.ts`) is a
**static predictor**: it reads a repository's scripts and tries to decide, without running them,
whether a script will destroy the accessibility fix the product writes. Every review cycle
(twenty-third → twenty-sixth) measured the same failure: the predictor closes the spellings it was
shown and the next reviewer finds the neighbours. The twenty-sixth review found **19 more holes**
across four families plus a new `.call` held-name family.

The reason it cannot converge is structural, not a matter of effort:

- **"A function-valued member reached through X"** has infinitely many X. The twenty-sixth review
  measured factories (a function returned by another function), getters, `Object.values` /
  `Object.entries` iteration, `for-of`, subclass-inherited methods, nested destructuring, comma
  aliases. Each is a way to *obtain a function value*; a predictor must recognise every one, and a
  new spelling is always one more.
- The product already carries the evidence that prediction is the wrong tool: the closure of one
  family (Scope 3k's "a bound `Object.assign` stays fail-closed") was **measured false** by the
  twenty-sixth reviewer — an unverified assumption in a predictor is exactly the failure mode.

A predictor that must be right about every spelling will always be one spelling behind. The fix is
to stop predicting and start **measuring**: run the repository's own scripts and observe whether the
fix survives.

## 2. The structural fix: a runtime survival check

The product already has the two things a measurement needs:

1. **A sandboxed verification browser** (`fix-verification.ts`): a Chromium context with a strict CSP
   (`default-src 'none'`, no connect/frame/worker/object/base), every HTTP route aborted, every
   WebSocket closed, service workers blocked. It already renders untrusted markup (the remediation
   snippet) and reads the browser's own computed state back.
2. **The repository's scripts**: the writer already extracts them (`extractInlineScripts`,
   `extractEventHandlerAttributes`, `extractScriptSources`, the linked `<script src>` targets) to feed
   the static predictor.

The structural fix adds a **third gate** to the create-PR flow, between the snippet verification
(`verifyFixes`) and the static repository plan (`planRepositoryFixes`):

> **Runtime survival check.** For each candidate fix, render the patched element in the sandboxed
> browser together with the repository's runtime scripts, let the scripts run, and read back the
> browser's own answer: does the fix's attribute still hold on the patched element? If a script
> removed, emptied or replaced it, the fix is **refused** — regardless of how the script obtained the
> function it called.

This is **measure, do not predict**: the script executes, so no spelling of "obtain a function" can
hide from it. A factory, a getter, a subclass, a bound method, a comma alias — the script runs the
same way in the sandbox as it would in the customer's browser.

## 3. Design options for the rendered context

The fidelity/cost trade-off is *how much of the real page the scripts see*.

### Option A — full-page reproduction (highest fidelity, highest cost)

Render the **actual scanned page** (the crawler's HTML), apply the fix's patch to the DOM (replace the
target element with the remediation), inject the repository's inline + linked scripts, let them run,
then read the target element's attributes.

- **Pro:** the scripts run in the real page context — the most faithful measurement. A script whose
  mutation depends on surrounding markup, layout or page state is caught.
- **Con:** heaviest. Needs the page HTML + the patch + the script tree assembled per fix; a full page
  with many scripts is slower to settle; the most surface for a script to do unexpected things (still
  sandboxed, but heavier).

### Option B — synthetic-target probe (pragmatic first implementation)

Render a **minimal page**: the patched element (the remediation, fix applied) and nothing else, plus
the repository's runtime scripts. Run the scripts, settle, read the patched element's attributes.

- **Pro:** light, fast, fits the existing verification browser. Catches the common attack — a script
  that queries the element (by id / tag / selector) and mutates it — because the script *runs*. It is
  spelling-agnostic by construction.
- **Con:** a script whose mutation depends on page context the synthetic page lacks (a sibling, a
  layout condition, a global the page defines) may not fire. The fidelity gap is real but narrow, and
  it is *measurable*: run the probe against the 19 twenty-sixth-review holes and see which fire.

### Option C — staged (recommended)

**Start with B**, measure its coverage against the 19 known holes and a benign-twin set (a benign
script must stay `written` — the probe must not over-refuse). **Escalate to A for the cases B misses**
or for repositories where B's fidelity is insufficient. The static predictor stays as the fast first
line (it needs no browser and already refuses most harmful scripts); the runtime check is the
**second line that converges**.

## 4. What "the fix survives" means (the read-back)

The probe must judge the *fix's own effect*, not a generic property. For an `image-alt` fix the
read-back is: after the scripts run, does the patched element still carry a **non-empty `alt`** (the
attribute the fix adds)? More generally, the read-back is **per rule**: the attribute(s) the
remediation adds/changes on the target element, read from the live DOM after the scripts settle.

- The scripts must be given a chance to run: inline scripts run at parse; a bounded settle (the
  existing animation-settle pattern, plus a microtask/task drain) covers `DOMContentLoaded` /
  `load` / `setTimeout(…, 0)` / promise callbacks. A script that schedules a mutation far in the
  future is out of scope for a bounded check (and the static predictor's fail-closed residual
  already covers the "unreadable timing" case).
- The read-back is the **browser's own DOM state** (`element.getAttribute('alt')`), never a
  re-parse — so a script that sets `alt=""` via a reflected property, `Object.assign`, `setAttribute`,
  or `removeAttribute` is all caught the same way.

## 5. Security and cost

- **Security.** The scripts run in the existing sandbox (CSP `default-src 'none'`, no connect/frame/
  worker/object, routes aborted, WebSockets closed, service workers blocked). A repository script
  cannot exfiltrate, load a resource, or escape. The change is philosophical as much as technical:
  the current design *rejects* scripts before rendering; the new design *runs them in the sandbox and
  observes*. This needs a security review (the `security-engineer`), because it widens what executes
  in the verification browser — bounded by the sandbox, but the threat model changes.
- **Cost.** One more render + script settle per candidate fix. The existing bounds apply:
  `MAX_FIXES_PER_PR` (25), the per-fix timeout (15 s), the batch deadline (60 s), the concurrency
  semaphore (2). The runtime check must fit the same budget or the batch budget grows deliberately
  and is documented. Option B is cheap; Option A is not — a reason to stage.
- **Fail-closed.** If the browser is unavailable, the scripts cannot run, or the settle times out, the
  fix is **unverified** (the existing `unverified` status — never a pass). The static predictor's
  fail-closed residuals stay as they are.

## 6. Phased plan

1. **Feasibility spike (now).** Prove the measurement works: render the patched element + a
   repository script in the sandboxed browser, run it, read back the attribute. Test against 3–4 of
   the twenty-sixth-review holes (a factory, a bound `Object.assign`, a getter, the `.call` held name)
   and a benign twin. Confirm the probe **refuses the holes and keeps the benign twin written**.
2. **Design lock.** Based on the spike, choose B or C, and write the read-back contract (per rule).
3. **Clear root-cause bugs (independent of the structural fix — they strengthen the first line).**
   - SR26-H5 — the `.call` held name (`const f=img.removeAttribute; f.call(img,'alt')`): the `.call`
     branch reads the held name as the method; the direct form is refused, the held form written — a
     parity violation.
   - SR26-H2 — the catch-loop asymmetry: `Reflect.apply` inside a `try` is read by the binding loop
     but not by the catch loop.
   - SR26-H3 — the bound `Object.assign` guard (my false claim): make it actually fail closed.
   - SR26-H1 — the comment / comma readers (`async /*c*/(e)=>`, `(0,async(e)=>…)`).
4. **Build the runtime survival check** (Option C: B first, escalate to A as measured). Wire it as the
   second gate in the create-PR route, behind the existing bounds, fail-closed.
5. **Security review** of the widened execution surface.
6. **Re-review (twenty-seventh).** The reviewer re-hunts; with the runtime check in place, the
   function-resolution family should no longer be able to hide — the reviewer would have to find a
   way to make a script run in the customer's browser but not in the sandbox, which is a different
   (and much narrower) class of finding.

## 7. The feasibility spike — results (2026-12-22, PASSED)

The spike (`spike-structural-fix.test.ts`, run in the sandboxed verification browser, kept outside the
repo) rendered the patched element (`<img id="target" alt="Photo">`), ran a repository script as an
inline script, settled, and read back `getAttribute('alt')`. **Result: 6/6 harmful caught, 2/2 benign
kept.**

| Script (a twenty-sixth-review hole) | Read-back | Caught |
|---|---|---|
| factory `make=()=>(e)=>{e.removeAttribute('alt')}` | `alt=null` | ✅ |
| bound `Object.assign` (the Scope 3k false claim) | `alt=""` | ✅ |
| getter | `alt=null` | ✅ |
| `.call` held name (SR26-H5) | `alt=null` | ✅ |
| subclass-inherited method | `alt=null` | ✅ |
| `Object.values` iteration | `alt=null` | ✅ |
| benign log (read-only) | `alt="Photo"` | ✅ kept |
| benign `getAttribute` read | `alt="Photo"` | ✅ kept |

What this answers:

- **Option B (synthetic target) is enough for these patterns** — the minimal page (the patched element
  + the script) fired all six holes; the full page (Option A) was not needed for any of them. Option A
  stays the escalation for a script whose mutation needs page context the synthetic page lacks.
- **The settle strategy works**: `domcontentloaded` + `addScriptTag` + a bounded drain (load event +
  a 200 ms cap) caught synchronous mutations; the read-back handles both removal (`alt=null`) and
  emptying (`alt=""`).
- **The probe does not over-refuse**: two benign scripts that run but do not touch the fix keep
  `alt="Photo"`.
- **The cost is small**: eight render+run+read cycles took ~1.7 s total — well inside the existing
  per-fix timeout and batch deadline.

The spike proves the mechanism. What remains is to build it as a production gate (per-rule read-back,
wired into the create-PR route behind the existing bounds, fail-closed) and to security-review the
widened execution surface.

## 8. What this does NOT claim

- It does not remove the static predictor — the predictor is the fast first line and still refuses
  most harmful scripts without a browser.
- It does not claim a script that schedules a mutation beyond the bounded settle is caught (the
  static predictor's fail-closed residual covers the unreadable-timing case).
- It does not run until the security review signs off on the widened execution surface.