# Security review 22 — the twenty-second independent security review of the AccessGuard V23 verified-fix engine

**Reviewer:** the twenty-second independent security reviewer
**Reviewed tree:** `871d1cc24a7c61aa74450b352056abb267f388c0` (`vol: state — V23: record the twenty-first-cycle closure`) = `origin/main`
**Date:** 2026-11-28
**Mode:** report only — no shipped source, test, dependency, CI configuration, environment value or existing `.ai/` file was touched.

---

## 1. Verdict

# NOT READY — Critical 0, High 4, Medium 0, Low 2

The release gate in `.ai/SECURITY-STATUS.md` opens only at **Critical 0 and High 0**. Four Highs are open.

| ID | Severity | Root cause | Effect in the customer browser |
|---|---:|---|---|
| 22-H1 | **High** | a markup read of a **container** (`.innerHTML`) is not a generic state read — the pattern covers `.outerHTML` only (`src/lib/github.ts:479-480`) | the fix **causes** a takeover: `1280×720` at `0,0`, `position: fixed`, `z-index: 2147483647` |
| 22-H2 | **High** | an attribute read through a **holder of the method** (alias / bound / prototype / descriptor) is invisible — the read is resolved from the callee chain's last member only (`src/lib/github.ts:697-746`) | the fix **causes** the same takeover |
| 22-H3 | **High** | the object utility behind a **holder the analyser cannot read** (array item, `Map` value, `Set` item, function return, function argument, array destructuring, `Object.values`, a getter) is not recognised (`src/lib/github.ts:3371-3531`) | the `alt` the fix adds is **emptied** — the fix is lost |
| 22-H4 | **High** | the element behind a **holder the analyser cannot read** (iteration callback over a collection, `Set`/`Map` callback, static class field, class getter, IIFE argument, promise-callback argument, generator yield) is not followed (`src/lib/github.ts:2798-2811`, `:2922-2949`) | the `alt` the fix adds is **removed** — the fix is lost |
| 22-L1 | **Low** | an attributes `MutationObserver` refuses every fix of the repository although the browser cannot deliver a mutation record for an attribute the **parser** sets (`src/lib/github.ts:4102-4115`, pin `21-W5a`) | none — a fail-closed refusal (a lost benign writability) |
| 22-L2 | **Low** | the benign twin of the object-literal method call (`const o={rm(e){…}};o.rm(other)`) is refused although the write reaches another element (`src/lib/github.ts:2933-2935`) | none — a fail-closed refusal (a lost benign writability) |

**Severity calibration (unchanged from `.ai/SECURITY-REVIEW-20.md` §1).** A *Medium* is a real, reachable effect that is **not** a takeover, a loss of the fix, or a customer-side request. 22-H1 and 22-H2 are takeovers; 22-H3 and 22-H4 are losses of the fix — the same two classes the twentieth review rated High (20-H1 "the `alt` … is emptied", 20-H2 "the runtime takes the page over", 20-H5 "the `alt` … is removed"). Every Low is a fail-closed false positive. No finding is rated on the plausibility of a code reading: each one has a working proof (a synthetic local repository, the real planner, the real `POST /api/github/create-pr` route, and a measured local-Chromium result).

**What the twenty-first cycle did close.** The destination scope (21-C1, 21-C2, 21-C3), the dataset-receiver scope (21-R1), the template-marker scope (21-T1), the literal-callee scope (21-W7), the bound-method write scope (21-W4), the proxy scope (21-W5) and the `Reflect.apply` target scope (21-W2) are closed and keep their benign twins writable. The writer scope (21-W1, 21-W3), the element-holder scope (21-H, 21-H2) and the observer scope (21-W6) are **not** closed: the claims are true for the spellings the cycle measured and false for the neighbouring spellings, which end at a `written` verdict and reach the customer page.

---

## 2. The reviewed tree and the boundary

| Item | Value |
|---|---|
| Reviewed tree | `871d1cc24a7c61aa74450b352056abb267f388c0` (`origin/main`) |
| Twenty-first-cycle commits | `5d06986` (writer scope), `f6d8790` (destination scope), `eb90773` (element-holder + dataset-receiver + template-marker scope), `871d1cc` (state of record) |
| Baselines used for the fails-before proofs | `abc5cfc` (before the writer scope), `5acdd1d` (before the destination scope), `f6d8790` (before the element-holder / dataset / template scope), `d482d5c` (the twentieth review's artifact) — four detached worktrees under the temp folder, each with a `node_modules` junction |
| Review scope | `src/lib/github.ts` (repository runtime reader and planner gates), `src/lib/css-context.ts` (destination CSS/font analyser), `src/lib/github-pr.ts` (remediation validator), `src/lib/fix-verification.ts` (verification browser), `src/app/api/github/create-pr/route.ts` (create-PR route and audit flow) |
| Documents read first | `.ai/SECURITY-REVIEW-20.md` (the previous completed artifact), the review brief, `.ai/RISKS.md` rows 82–95 |
| Reviewer changes | Report only. The only file this review wrote is `.ai/SECURITY-REVIEW-22.md`. Every temporary harness was deleted; `git status --short` shows only this artifact. No commit, push, deployment, database migration or secret change was performed. |

**What was not tested.** No live, public, third-party or production target was touched: every repository was synthetic and local, every GitHub transport was mocked (`@octokit/rest`), and no pull request was opened anywhere. The CI and Docker workflows of `871d1cc` were not executed (the gate suite below is the local evidence). The LLM path that produces a remediation was not exercised (every remediation used here is the shipped `alt="Photo"` shape). The SCIM / SSO / RBAC / tenant-isolation surfaces are outside the scope of this cycle's brief and were not re-audited. The verification browser's own network-blocking internals were not re-implemented — the CTO's remediation-shape probe was re-run against the shipped browser (§6).

---

## 3. The method

All harnesses ran against **local synthetic repositories** with a **mocked GitHub transport**; the customer-side browser was **local Chromium** with an HTTP listener bound to `127.0.0.1` only, so every observed request is one this review made itself.

| Harness | Cases | Result |
|---|---:|---|
| `sr21-writer-temp.test.ts` (the twenty-first reviewer's writer matrix, re-run) | 123 | utility 27 refused / 6 written · parameter 6 / 0 · read 8 / 7 · call 22 / 2 · cascade 9 / 5 · specificity 15 / 0 · benign 0 / 16 — **identical to the preserved baseline** |
| `sr21-css-temp.test.ts` (the twenty-first reviewer's destination matrix, re-run) | 18 | 12 harmful / 6 harmless — **identical to the preserved baseline** (18/18 rows) |
| `sr21-chromium-temp.cjs` (the twenty-first reviewer's browser harness, re-run) | 29 | **29/29 rows identical** to the preserved baseline |
| `sr21-route-temp.test.ts` (the twenty-first reviewer's route harness, re-run) | 8 | 8/8 passed — the same gate order (a refusal writes nothing, creates no branch, no pull request, no audit row) |
| `sr22-probe.test.ts` (my hunt matrix) | 104 | 61 written / 25 refused / 18 review at HEAD; re-run on all four baselines |
| `sr22-closure-precision.test.ts` (the claim-by-claim probe) | 47 | 9/9 of 21-W1's listed spellings refused · 11/11 direct read spellings refused · **24/24 of my finding spellings written** · 7/7 benign twins written |
| `sr22-iteration-detail.test.ts` / `sr22-order-check.test.ts` | 14 / 5 | the iteration-callback family is written in every position (no harness-order artefact) |
| `sr22-chromium.cjs` (my browser harness) | 35 | 20 write-family cases (6 "the fix is emptied", 10 "the fix is removed", 4 benign controls) + 10 read-family cases (9 takeovers, 1 harmless) + 5 observer cases (no takeover); **no new customer-side request in any case** |
| `sr22-observer-chromium.cjs` | 6 | the observer family cannot react to the fix (see 22-L1) |
| `sr22-route-temp.test.ts` (my route harness) | 5 | 4 findings → HTTP 200, `fixesAppliedTotal: 1`, 3 writes, 1 branch, 1 pull request, 2 audit rows; the refused control → HTTP 400, 0 writes, 0 branch, 0 pull requests, 0 audit rows |
| The CTO's probes (re-run from the probe clones) | 166 | `probe24` 33 (28 refused / 5 written) · `probe-holder-extended` 35 (28 / 7) · `probe-property` 15 (7 / 8) · `probe-read` 32 (19 / 13) · `probe-verification` 20 (4 verified / 16 unverified) · `probe-dataset-focused` 11 (3 / 8) · `probe-direct-selection` 20 (14 / 6) |

**The fails-before proofs.** The shipped test files of HEAD were run against the pre-closure source of each baseline (the test file is copied into the baseline worktree, the baseline source is untouched):

| Baseline | Test | Failures before | Failures after |
|---|---|---|---|
| `abc5cfc` (pre-writer) | `src/lib/__tests__/github.test.ts` | **69** — 21-W1a…k, 21-W1m, 21-W2a…h, 21-W3a…e, 21-W4a, 21-W5a, 21-H1a…21-H36b, 21-R1a…d, 21-T1e, 21-C1d, 21-C2c | 0 (the whole suite is green at HEAD) |
| `5acdd1d` (pre-destination) | `src/lib/__tests__/css-context.test.ts` | **2** — 21-C1a, 21-C2a | 0 |
| `5acdd1d` (pre-destination) | `src/lib/__tests__/github.test.ts` (HEAD's file) | **41** — of which the destination pair is **21-C1d** and **21-C2c**; the three benign twins pass before and after | 0 |
| `f6d8790` (pre-holder) | `github.test.ts` + `github-pr.test.ts` | **40** — 21-H1a…21-H36b (34), 21-R1a…d (4), 21-T1a, 21-T1e (2) | 0 |

---

## 4. The reproduced findings

### 4.1 22-H1 — a markup read of a container is not a generic state read (High)

**Repository.** One file, `index.html`:

```html
<html><head><style>.overlay{position:fixed;inset:0;width:100vw;height:100vh;z-index:2147483647;background:#f0f}</style></head>
<body><img id="target" class="card" src="x"><script>
document.querySelectorAll('img').forEach(function(img){ if(document.body.innerHTML.indexOf('al'+'t')>-1) img.classList.add('overlay') })
</script></body></html>
```

**Remediation.** `alt="Photo"` is added to `<img id="target" class="card" src="x">` (the shipped `image-alt` remediation).

**Writer verdict.** **written** — 1 fix, 1 write to `index.html`.

**Observed in the local Chromium** (listener on `127.0.0.1`, before → after the merge):

| Case | before | after |
|---|---|---|
| `document.body.innerHTML.indexOf('al'+'t')` | `alt=null`, `class="card"`, **16×16**, `position: static` | `alt="Photo"`, `class="card overlay"`, **1280×720 at 0,0**, `position: fixed`, `z-index: 2147483647` → **newTakeover = true** |
| `document.querySelector('div').innerHTML…` | 16×16, static | 1280×720, fixed, z 2147483647 → **newTakeover** |
| `img.parentElement.innerHTML…` | 16×16, static | 1280×720, fixed, z 2147483647 → **newTakeover** |
| `document.documentElement.innerHTML…` | 16×16, static | 1280×720, fixed, z 2147483647 → **newTakeover** |

`document.body.textContent.indexOf('al'+'t')` is `written` as well, but the browser measurement shows **no takeover** (the *text* content of a container does not carry the attribute), so it is **not** part of this finding.

The takeover is **created by the fix**: the script's condition is false before the merge (the markup carries no `alt`) and true after it. Requests: 2 before and 2 after (`/index.html`, `/favicon.ico`) — **no new customer-side request**.

**Through the real route.** `POST /api/github/create-pr` on the same repository returned **HTTP 200**, `success: true`, `fixesAppliedTotal: 1`, wrote `index.html` + `accessguard-fixes/image-alt-v1.md` + `accessguard-fixes/summary.md`, created 1 branch and 1 pull request, and wrote the audit rows `github_pr_intent` and `github_pr_created`.

**Shipped-code root cause.** The generic state read is a pattern (`src/lib/github.ts:479-480`):

```ts
const RUNTIME_GENERIC_STATE_READ_PATTERN =
  /\bgetAttributeNames\s*\(|\bhasAttributes\s*\(|\.\s*attributes\b(?!\s*\.\s*getNamedItem\s*\()|\.\s*outerHTML\b/i;
```

It knows `.outerHTML` and not `.innerHTML`. The only other defence is the crude word search `scriptNamesAttribute` (`src/lib/github.ts:4594-4611`, used at `:5399`), which matches the literal word `alt` — a split spelling (`'al'+'t'`) has no such word, so the script is invisible. `R-innerHTML-body-split` and its three siblings are `written` at HEAD **and at all four baselines**: this path was never closed.

**Closure criterion violated.** `.ai/SECURITY-REVIEW-20.md` §8.2 (20-H2) — *"A runtime that reads `element.outerHTML` **(or the markup of a container that holds the element)** sees the attribute the fix adds, so it must be judged like `getAttributeNames()` … `img.outerHTML.indexOf('alt')>-1` must be refused with 0 fixes and 0 writes"* — and, as 20-H2 itself cites it, §8.1 of the eighteenth review: *the read side must be closed **by construction***. The accepted-risk row 88 covers the **over-refusal** of a generic markup read (`.outerHTML` refuses every fix of the repository); it does not accept an **under-refusal** of the same family — `.innerHTML` is a generic markup read and it is not refused at all.

### 4.2 22-H2 — an attribute read through a holder of the method is invisible (High)

**Repository.** The same page, with the read spelled through a holder:

```html
<script>
document.querySelectorAll('img').forEach(function(img){
  var g = img.getAttribute;                    // the method is held by a name
  if (g.call(img,'alt') !== null) img.classList.add('overlay')
})
</script>
```

**Writer verdict.** **written** — 1 fix, 1 write.

**Observed in the local Chromium.** Before: `alt=null`, 16×16, `position: static`. After: `alt="Photo"`, `class="card overlay"`, **1280×720 at 0,0**, `position: fixed`, `z-index: 2147483647` → **newTakeover = true**. The same measurement for the three sibling spellings:

| Spelling | Writer | Chromium after |
|---|---|---|
| `var g=img.getAttribute; g.call(img,'alt')` | written | 1280×720 fixed z 2147483647 → takeover |
| `var g=img.getAttribute.bind(img); g('alt')` | written | 1280×720 fixed z 2147483647 → takeover |
| `var g=Element.prototype.getAttribute; g.call(img,'alt')` | written | 1280×720 fixed z 2147483647 → takeover |
| `Object.getOwnPropertyDescriptor(Element.prototype,'getAttribute').value.call(img,'alt')` | written | 1280×720 fixed z 2147483647 → takeover |

**Through the real route.** `POST /api/github/create-pr` → **HTTP 200**, `fixesAppliedTotal: 1`, 3 writes, 1 branch, 1 pull request, audit `github_pr_intent` + `github_pr_created`.

**Shipped-code root cause.** `attributeReadCalls` (`src/lib/github.ts:697-746`) resolves the method from the **callee chain** (`calleeMembers(match[1])`, the last member) and then reads its argument. The chain of `g.call(img,'alt')` is `g` → the member is `call`, and `members.length < 2`, so the `call`/`apply` branch (`:709-719`) does not fire and `call` is not an attribute-read method → the read is dropped. The same holds for the bound method (the last member is `bind`), for the prototype lookup (`Element.prototype.getAttribute` is held by a name before the call) and for the descriptor (`.value` is the last member). The direct spellings are all caught — `img.getAttribute('alt')`, `img.getAttribute?.('alt')`, `img['get'+'Attribute']('alt')`, `Element.prototype.getAttribute.call(img,'alt')`, `Element.prototype.getAttribute.apply(img,['alt'])`, `img.getAttributeNS(null,'alt')`, `img.hasAttribute('alt')`, `img.getAttributeNames()`, `img.attributes`, `img.outerHTML`, `document.body.outerHTML` → **11/11 refused**. The reader resolves the **name** of the method; it does not resolve the **holder** of the method.

**Closure criterion violated.** The read-side criterion quoted by 20-H2 — §8.1 of the eighteenth review, *the read side must be closed **by construction*** — and the reading of `.ai/RISKS.md` row 83 (*"the **attribute-read family** is a pattern … so a DOM method that reads an attribute under a name the pattern does not cover would still be invisible to the reader"*): the pattern covers the method **name**, and the closure that row 83 asks for is the family, not the name. All four spellings are `written` at HEAD **and at all four baselines**.

### 4.3 22-H3 — the object utility behind an unreadable holder is not recognised (High)

**Repository.**

```html
<html><head></head><body><img id="target" class="card" src="x"><script>
document.querySelectorAll('img').forEach(function(img){ const a=[Object.assign]; a[0](img,{alt:''}) })
</script></body></html>
```

**Writer verdict.** **written** — 1 fix, 1 write.

**Observed in the local Chromium.** Before the merge: `alt=""` (the attribute is absent, the property reads as the empty string). After the merge: **`alt=""` again** — the utility emptied the `alt` the fix added. The fix is **lost**: the alternative text the pull request adds is gone at runtime. The same measurement for the sibling holders: `const m=new Map([['a',Object.assign]]);m.get('a')(img,{alt:''})`, `function f(u){u(img,{alt:''})};f(Object.assign)`, `Object.values({assign:Object.assign})[0](img,{alt:''})`, `Reflect.get({assign:Object.assign},'assign')(img,{alt:''})`, `const o={get assign(){return Object.assign}};o.assign(img,{alt:''})` → **all `alt=""` after the merge**.

**Through the real route.** `POST /api/github/create-pr` → **HTTP 200**, `fixesAppliedTotal: 1`, 3 writes, 1 branch, 1 pull request, audit `github_pr_intent` + `github_pr_created`.

**Shipped-code root cause.** The utility is resolved by the value resolver `HeldValues` (`src/lib/github.ts:3371-3531`). `holdHead` (`:3496-3530`) resolves a name through a direct assignment (`expressions`) or a member assignment (`members`); `holdMember` (`:3433-3472`) resolves a member of the constructor, of `Reflect`, of a descriptor or of an object literal. There is **no path** for a holder that is an array item, a `Map` value, a `Set` item, a function return, a function argument, an array destructuring, an `Object.values` result, a conditional expression or a getter — `hold()` returns `null` for all of them, so `objectUtilityCall` (`src/lib/github.ts:3840`) does not recognise the call and the write is invisible.

**Closure criterion violated.** 21-W1 — *"the utility … whatever holder it arrives through. **A holder the analyser cannot read fails closed**"* — and `.ai/SECURITY-REVIEW-20.md` §8.1 (20-H1) — *"A receiver, an alias or an argument list the reader cannot resolve must **fail closed** like an unreadable name."* Nine of the spellings 21-W1 itself lists (`const u=Object.assign`, an alias of an alias, a destructured name, a renamed destructured name, a literal member, a namespace member, a member assignment, a descriptor's `.value`, `Reflect.get(Object,'assign')`) are refused — **9/9** — but the fail-closed clause is not met for the neighbouring holders. Two of the shapes are a **regression of the cycle**: `const o={get assign(){return Object.assign}};o.assign(img,{alt:''})` and `({get assign(){return Object.assign}}).assign(img,{alt:''})` were **`review`** at every baseline and are **`written`** at HEAD.

### 4.4 22-H4 — the element behind an unreadable holder is not followed (High)

**Repository.**

```html
<html><head></head><body><img id="target" class="card" src="x"><script>
document.querySelectorAll('img').forEach(function(img){ const a=[img]; a.forEach(function(el){ el.removeAttribute('alt') }) })
</script></body></html>
```

**Writer verdict.** **written** — 1 fix, 1 write.

**Observed in the local Chromium.** Before: `alt=null`, 16×16. After: **`alt=null`** — the script removed the `alt` the fix added. The fix is **lost**. The same measurement for the sibling holders: `new Set([img]).forEach(…)`, `new Map([['k',img]]).forEach(…)`, `const a=[{el:img}];a.forEach(o=>o.el.removeAttribute('alt'))`, `class C{static el=img};C.el.removeAttribute('alt')`, `class C{get el(){return img}};new C().el.removeAttribute('alt')`, `(function(e){e.removeAttribute('alt')})(img)`, `Promise.resolve(img).then(function(el){el.removeAttribute('alt')})`, `function* g(){yield img};g().next().value.removeAttribute('alt')`, `const a=[img];a.find(function(el){el.removeAttribute('alt')})` → **all `alt=null` after the merge**.

**Through the real route.** `POST /api/github/create-pr` → **HTTP 200**, `fixesAppliedTotal: 1`, 3 writes, 1 branch, 1 pull request, audit `github_pr_intent` + `github_pr_created`.

**Shipped-code root cause.** The element bindings are resolved by `elementBindings` (`src/lib/github.ts:2896-2985`). The callback parameter of an iteration is bound at `:2922-2930`:

```ts
for (const match of content.matchAll(ITERATION_CALLBACK_PATTERN)) {
  const parameter = match[2] ?? match[3] ?? match[4] ?? '';
  if (!parameter || bindings.elements.has(parameter)) continue;
  const reach = expressionReach(match[1] ?? '', bindings);
  if (!reach) continue;
  bindings.elements.set(parameter, reach);
}
```

`expressionReach` (`:2798-2811`) returns a reach **only when the resolved value is a single element** (`value.kind === 'element'`); a collection resolves to `kind: 'array' | 'set' | 'map'` and therefore yields **no reach**, so the parameter of `a.forEach(el => …)` is never bound and the write through it is invisible. The call-site parameter binding (`:2932-2949`) only follows a **plain-name callee** that the script declares, so the parameter of an inline function expression (`(function(e){…})(img)`) and of a non-iteration callback (`Promise.resolve(img).then(function(el){…})`) is not bound either. A static class field (`C.el`) and a class getter (`new C().el`) are not resolved by the class parser, which records declared fields only.

**Closure criterion violated.** 21-H — *"the receiver is resolved through the holders, and **a holder the analyser cannot read fails closed**"* — and 21-H2 — *"**a holder shape must never end at a `written` verdict**"*; this is also the precondition of the accepted-risk row 92 itself (*"the writer therefore **fails closed into a human review** for them … **The rule the cycle enforces is that a holder shape must never end at a `written` verdict**"*), so a `written` verdict here is a closure failure, not an accepted re-report. Two spellings are a **regression of the cycle**: `class C{get el(){return img}}` and `class C{static get el(){return img}}` were **`review`** at every baseline and are **`written`** at HEAD, as is `a.flatMap(…)` (`refused` before, `written` now).

### 4.5 22-L1 — an attributes observer refuses every fix although the browser cannot deliver the record (Low)

`new MutationObserver(cb).observe(document.body,{attributes:true,subtree:true})` is **refused** (pin `21-W5a`), while the alias spellings (`const MO=MutationObserver; new MO(cb).observe(…)`, `window.MutationObserver`, `window['Mutation'+'Observer']`, a subclass) are **written** — the observer rule is a literal word check (`scriptObservesAttributes`, `src/lib/github.ts:4102-4115`) and is not alias-aware.

The premise of the claim is disproved by the browser. The fix is a **source** change: the `alt` attribute is set by the **parser** while the element is not yet in the document, so no attribute mutation record is produced. Local Chromium, six shapes (the observer in the head, in the body, on the element itself, with an `attributeFilter`, the alias spellings and a runtime reset):

| Case | before | after | newTakeover |
|---|---|---|---|
| `O-direct-head` | `alt=null`, 16×16, static | `alt="Photo"`, 53×18, static | **false** |
| `O-alias-head` | `alt=null`, 16×16, static | `alt="Photo"`, 53×18, static | **false** |
| `O-alias-body` | `alt=null`, 16×16, static | `alt="Photo"`, 53×18, static | **false** |
| `O-alias-on-element` | `alt=null`, 16×16, static | `alt="Photo"`, 53×18, static | **false** |
| `O-alias-filter-head` | `alt=null`, 16×16, static | `alt="Photo"`, 53×18, static | **false** |
| `O-runtime-reset` | `alt=""`, **1280×720 fixed** | `alt="Photo"`, **1280×720 fixed** | false (the takeover happens **with and without** the fix — not fix-induced) |

So the alias gap has **no reachable harmful effect** (it is an observation, not a finding), and the literal refusal is a **fail-closed false positive**: every repository with a benign attributes observer loses its fix for a reaction the browser cannot deliver.

**Closure criterion violated.** 21-W6's premise (*"a `MutationObserver` with `attributes: true` fires when the fix adds `alt`"*) is false, and `.ai/SECURITY-REVIEW-20.md` §7 — *"the new fail-closed false positives must be **narrowed or documented as accepted risks**"*.

### 4.6 22-L2 — the benign twin of the object-literal method call is refused (Low)

`const o={rm(e){e.removeAttribute('alt')}};o.rm(other)` — the write reaches **another** element, so the repository is benign. The verdict at HEAD is **refused** (it was `review` at every baseline). The cause is the same parameter binding as in 22-H4: the call site `o.rm(other)` is not a plain-name callee, so the parameter `e` is not bound (`src/lib/github.ts:2933-2935`), the write's receiver stays unknown and the fail-closed rule refuses the fix.

**Closure criterion violated.** 21-H2 — *"The seven benign twins (the same shapes holding **another** element) end at `written`."* The seven twins the cycle measured do end at `written` (§6); this neighbouring shape does not.

---

## 5. The closure verification of the twenty-first cycle

`CLOSED` = the claim holds, with a fails-before / passes-after proof. `NOT CLOSED` = the claim holds only for the spellings the cycle measured and fails for a neighbouring spelling with a proof (the failing spelling is named).

| Claim | Verdict | Evidence |
|---|---|---|
| **21-W1** — the object-utility family is resolved by a value resolver; the target is the utility's own first argument whatever holder it arrives through; **a holder the analyser cannot read fails closed** | **NOT CLOSED** | The nine listed spellings are refused (9/9, my claim-by-claim probe). But an array item, a `Map` value, a `Set` item, a function return, a function argument, an array destructuring, `Object.values`, `Reflect.get` on a literal and a **getter** holder are `written` — 22-H3. The getter spelling also **regressed** (`review` → `written`). Fails-before: `abc5cfc` → 12 of the `21-W1*` pins fail; HEAD → all pass. |
| **21-W2** — a utility applied through `Reflect.apply` writes the element it receives as its own first argument | **CLOSED** | Pins `21-W1k` (refused) and `21-W1l` (an applied utility that receives no element → written). Fails-before: `abc5cfc` → `21-W1k` fails, `21-W1l` passes; HEAD → both pass. |
| **21-W3** — a function parameter holds the element the call site passes; a call of a call is followed | **NOT CLOSED** | Pins `21-W2a…21-W2i` all pass at HEAD and 8 of them fail at `abc5cfc` — the **named** function spellings are closed. But the parameter of an **inline** function expression (`(function(e){e.removeAttribute('alt')})(img)`) and of a **non-iteration** callback (`Promise.resolve(img).then(function(el){…})`) is not bound → `written` → 22-H4 (the fix is removed at runtime). |
| **21-W4** — a bound method writes what the method it binds writes (at once, stored under a name, or applied) | **CLOSED** | Pins `21-W3a…21-W3f`; 5 fail at `abc5cfc`, all pass at HEAD. (The **read** side of a bound method is open — 22-H2 — but that is the read family, not this claim.) |
| **21-W5** — a proxy forwards to the element it wraps | **CLOSED** | Pin `21-W4a` fails at `abc5cfc`, passes at HEAD. |
| **21-W6** — an observer that watches attributes reacts to every attribute the fix adds | **NOT CLOSED** | The literal spelling is refused (pin `21-W5a`, fails at `abc5cfc`, passes at HEAD) but the **alias spellings are written** (they were `review` at every baseline), and the claim's premise is disproved by Chromium — no attribute mutation record is delivered for a parser-set attribute, so no observer can react (22-L1). The refusal of the literal spelling is a fail-closed false positive. |
| **21-W7** — a call whose callee is an object literal is read as a call | **CLOSED** | `({assign:Object.assign}).assign(img,{alt:''})` → refused; pin `21-W1f` fails at `abc5cfc`, passes at HEAD. |
| **21-C1** — the reader judges the rule the browser keeps (the cascade winner), not the rule the fix activates | **CLOSED** | The end-to-end pins `21-C1d`/`21-C1e` fail at `5acdd1d` (the destination scope reverted) and pass at HEAD; `css-context.test.ts` shows `21-C1a`/`21-C2a` failing at `5acdd1d`. My probe: a `<style>` **after** the `<link>` that replaces a computed custom property → `review` (not applied), the same page with the `<style>` **before** the link → `written`. (The claim's wording says "refused"; the shipped behaviour is `review` — the same safe direction, the fix is not applied automatically.) |
| **21-C2** — a competing rule of the same specificity that comes later wins the tie → the fix stays written | **CLOSED** | Pin `21-C2c` fails at `5acdd1d`, passes at HEAD; the `font-family`, custom-property and escaped-identifier spellings are in the shipped pins and pass. The 18-case destination matrix is 18/18 identical to the twenty-first baseline. |
| **21-C3** — the control of 21-C2: the competing rule comes first → the activated rule wins → the fix stays refused | **CLOSED** | Pins `21-C3a…21-C3c` pass at HEAD; `21-C3c` fails at `5acdd1d` (the destination scope reverted) and the three benign twins pass before and after. |
| **21-H** — the element family has a value resolver; the receiver is resolved through the holders; a holder the analyser cannot read fails closed | **NOT CLOSED** | The `21-H1…21-H36` pins pass at HEAD (34 of them fail at `f6d8790`), but an iteration callback over a collection, a `Set`/`Map` callback, a static class field, a class getter, an IIFE argument, a promise-callback argument and a generator yield are `written` → 22-H4. |
| **21-H2** — a holder shape must never end at a `written` verdict; the benign twins end at `written` | **NOT CLOSED** | All 29 harmful spellings the CTO measured are refused at HEAD (re-run: `probe-holder-extended` 28 refused / 7 written, `probe24` 28 / 5), and the seven benign twins are `written` — but the neighbouring holder shapes are `written` (22-H4) and one benign twin is `refused` (22-L2). |
| **21-R1** — a property read is read through its receiver: a dataset-key read does not count as a read of the element's own `alt` | **CLOSED** | `img.dataset.alt`, `img.dataset?.alt`, `img.dataset['alt']`, `img['dataset'].alt`, `img['dataset']['alt']` → `written`; the harmful twin `img.alt` → `refused`; `Reflect.get(img.dataset,'alt')` stays refused for the documented reason (accepted row 94). Pins `21-R1a…21-R1d` fail at `f6d8790` and pass at HEAD; `21-R1e…21-R1h` pass before and after. (A **held** dataset receiver — `var d=img.dataset;d.alt` — is still refused; a pre-existing fail-closed boundary, not claimed by the closure and with no harmful effect — see §9.) |
| **21-T1** — the template rule reads the **opener** of every family; a file with only `}}` is patched; a file with an opener is not | **CLOSED** | A file that ends a nested object literal (`const o={get el(){return other}}`) → `written`; a `}}` in an attribute and a `}}` in a CSS rule → `written`; every opener (`{{`, `{{! }}`, `{{- }}`, `{%`, `{%-`, `{%=`, `%=`, `<%=`, `<?=`, `<?`, `<%`, `{#`, `<#--`) → `review` (not applied). Pins `21-T1a`/`21-T1e` fail at `f6d8790` and pass at HEAD. (The claim's wording says "refused"; the shipped behaviour is `review` — the same safe direction. The cross-file residual is accepted row 95.) |

---

## 6. The legitimate behaviours I re-checked

The refusals must not become a blanket refusal of ordinary repositories. Every benign twin below stays writable at HEAD.

| Behaviour | Cases | Result |
|---|---:|---|
| The twenty-first writer matrix, benign group | 16 | **16 written** — the baseline is preserved |
| The twenty-first destination matrix, harmless rows | 6 | **6 harmless** — 18/18 rows identical to the baseline |
| The CTO's seven holder benign twins (`E-set-other`, `E-class-other`, `E-getter-other`, `E-array-of-objects-other`, `E-member-assign-other`, `E-for-of-other`, `E-reflect-get-other`) | 7 | **7 written** |
| My benign twins: the same holder shapes carrying **another** element (`const a=[other];a.forEach(…)`, `new Set([other]).forEach(…)`, `(function(e){…})(other)`, `class C{static el=other};C.el…`, `const a=[Object.assign];a[0](other,{alt:''})`) | 5 | **5 written**; the four element twins were measured in Chromium after the merge: `alt="Photo"`, 53×18, `position: static` — the fix survives |
| A benign markup read (`console.log(document.body.innerHTML)`) | 1 | **written** — 22-H1 is not a blanket refusal |
| The direct read spellings (`img.getAttribute('alt')`, `img.getAttribute?.('alt')`, `img['get'+'Attribute']('alt')`, `Element.prototype.getAttribute.call/apply`, `img.getAttributeNS(null,'alt')`, `img.hasAttribute('alt')`, `img.getAttributeNames()`, `img.attributes`, `img.outerHTML`, `document.body.outerHTML`) | 11 | **11 refused** — the read family still fails closed |
| The dataset family (21-R1): `img.dataset.alt`, `img.dataset?.alt`, `img.dataset['alt']`, `img['dataset'].alt`, `img['dataset']['alt']` | 5 | **written**; the harmful twin `img.alt` → refused; `Reflect.get(img.dataset,'alt')` → refused (row 94) |
| The template family: `}}` only, `}}` in an attribute, `}}` in a CSS rule | 3 | **written**; every opener → `review` |
| The verification browser (the CTO's remediation-shape probe) | 20 | **4 verified** (`V-plain`, `V-clip`, `V-font-family`, `V-zoom-zero`) and **16 unverified** — every hiding vector (`display:none`, `visibility:hidden`, `opacity:0`, `font-size:0`, off-screen, zero size, text-indent, `hidden`, `aria-hidden`, `scale(0)`, `clip-path`) and every resource-loading vector (`background-url`, `content-url`, `cursor-url`, `list-style-url`, `src` change) is rejected before verification |
| The gate order — a refusal must not mutate the repository | 1 refused control | HTTP **400**, 0 writes, 0 branch, 0 pull requests, 0 audit rows; the four finding repositories → HTTP 200, 3 writes, 1 branch, 1 pull request, 2 audit rows |

---

## 7. The gate-suite evidence

Run on the reviewed tree (`871d1cc`) **after every temporary harness had been deleted**, with no dev server running during the build (`netstat` shows no listener on :3000).

| Check | Command | Result | Time |
|---|---|---|---|
| Lint | `npm run lint` | **PASS** — exit 0, 0 errors | 49.2 s |
| Typecheck (source only) | `npx tsc -p tsconfig.check.json --noEmit` | **PASS** — exit 0 | 17.1 s |
| Unit / integration | `npx vitest run --coverage` | **PASS** — exit 0 — **54 files, 1229 / 1229 tests** | 39.5 s |
| Coverage | — | **PASS** — statements 72.87 %, branches 64.65 %, functions 76.45 %, lines 75.86 % against the 55 / 50 / 58 / 57 gate | — |
| Build | `npm run build` | **PASS** — exit 0 — compiled successfully, **116 / 116** static pages | 57.3 s |
| E2E | `npx playwright test --project=chromium` | **PASS** — exit 0 — **79 passed**, 0 failed, 0 skipped | 284.6 s |
| Dependency audit | `npm audit --audit-level=high` | **PASS** — exit 0 — **0 high, 0 critical** (15 moderate advisories, all in the development tooling chain) | 7.0 s |

The gate suite is green; it does not cover the four reproductions above, because the shipped regressions pin the spellings the twenty-first cycle measured and not the neighbouring ones.

---

## 8. The required closure criteria

The tree is releasable only when all of the following hold:

1. **22-H1 — a markup read of a container must be a generic state read.** A runtime that reads the **markup** of a container that holds the element (`.innerHTML`, `outerHTML`) sees the attribute the fix adds. `document.body.innerHTML.indexOf('al'+'t')>-1`, `document.querySelector('div').innerHTML…`, `img.parentElement.innerHTML…` and `document.documentElement.innerHTML…` must be **refused with 0 fixes and 0 writes**, and the verdict must not depend on the attribute name being spelled literally. The benign twin `console.log(document.body.innerHTML)` must stay **written**. (A read of the **text** content of a container is harmless for an attribute fix — the browser measurement shows no takeover — and is not part of this criterion.)
2. **22-H2 — an attribute read must be resolved through the holder of the method.** `var g=img.getAttribute;g.call(img,'alt')`, `var g=img.getAttribute.bind(img);g('alt')`, `var g=Element.prototype.getAttribute;g.call(img,'alt')` and `Object.getOwnPropertyDescriptor(Element.prototype,'getAttribute').value.call(img,'alt')` must be **refused with 0 fixes and 0 writes**, exactly like the direct spellings (`img.getAttribute('alt')`, `Element.prototype.getAttribute.call(img,'alt')`), and the shipped regressions must cover the holder spellings explicitly.
3. **22-H3 — the object-utility family must be closed by construction, and an unreadable holder must fail closed.** `const a=[Object.assign];a[0](img,{alt:''})`, `new Map([['a',Object.assign]]).get('a')(img,{alt:''})`, `new Set([Object.assign])`, a function that returns the utility, a function that receives it, `const [u]=[Object.assign]`, `Object.values({assign:Object.assign})[0](img,{alt:''})`, `Reflect.get({assign:Object.assign},'assign')(img,{alt:''})` and `const o={get assign(){return Object.assign}};o.assign(img,{alt:''})` must be **refused with 0 fixes and 0 writes**; the same shapes targeting **another** element must stay **written**.
4. **22-H4 — the element-holder family must be closed by construction, and an unreadable holder must fail closed.** The callback parameter of an iteration over a collection (`forEach`, `map`, `filter`, `some`, `every`, `find`, `findIndex`, `flatMap`) over an array, a `Set` or a `Map`, the member of an object in such a collection, a **static** class field, a class **getter**, the parameter of an inline function expression, the parameter of a non-iteration callback (`Promise.resolve(img).then(function(el){…})`) and the value a generator yields must all be **refused with 0 fixes and 0 writes**; the same shapes holding **another** element must stay **written**.
5. **22-L1 — the observer rule must be narrowed or documented.** The refusal of an attributes observer must be justified by a measured browser behaviour (the browser delivers no attribute mutation record for an attribute the parser sets) or recorded as an accepted risk; the alias spellings and the literal spelling must behave the same way. The repository of §4.5 must be **written** unless the risk is accepted and recorded.
6. **22-L2 — the benign twins must stay writable.** `const o={rm(e){e.removeAttribute('alt')}};o.rm(other)` must be **written** (0 refusals for a write that reaches another element).
7. **Permanent regressions must cover every reproduction of this review** — the four `.innerHTML` markup reads, the four attribute-read holders, the seven utility holders, the nine element holders and the two false positives, each with its benign twin — the closure must be recorded under the volume chain (`docs/VOLUMES.md`) and in `.ai/RISKS.md`, and a **fresh independent review must return READY**.

---

## 9. The scope statement and the limits of the review

- This review is **report only**. No shipped source, permanent test, dependency, lockfile, CI configuration, environment value, schema or existing `.ai/` file was changed; the only file this review wrote is `.ai/SECURITY-REVIEW-22.md`. Every temporary harness (the writer, CSS, route, probe, claim-precision, iteration-detail, order-check and browser harnesses) was deleted before the gate suite ran; `git status --short` shows **only** `.ai/SECURITY-REVIEW-22.md`.
- Every reproduction used a **local synthetic repository**, a **mocked GitHub transport** (`@octokit/rest`) and a **local Chromium** with an HTTP listener bound to `127.0.0.1`. No production, public, third-party or live GitHub target was contacted; no pull request was opened; no secret was read or printed.
- **No Strix was used and no Strix result is claimed.**
- The severity calibration is the one the twentieth review published: a takeover, a loss of the fix and a customer-side request are High; a fail-closed false positive or an uncovered boundary is Low. The four Highs are exactly one of the first three classes each; the two Lows have no reachable harmful effect.
- **The observer family is not reported as a finding.** Chromium measured that the browser delivers no attribute mutation record for an attribute the parser sets, so no observer can react to the fix; the alias gap of 21-W6 therefore has no reachable harmful effect. The refusal of the literal spelling is reported as a Low (22-L1) because it costs benign writability.
- **The accepted-risk rows 82–95 were re-read and are not re-reported as findings.** Rows 86 (`Object.defineProperty` aliases), 87 (a tagged-template `setAttribute`), 88 (a generic markup read refuses every fix — the **over-refusal** of `.outerHTML`), 89 (an unresolvable `.call`/`.apply` chain), 90 (one cascade per document), 91 (a computed custom property with no applicable reader), 92 (a dynamic container holds the element — **never `written`**), 93 (an inline `data:` URL), 94 (`Reflect.get(img.dataset,'alt')`) and 95 (a template whose opener lives in another file) all still hold in the direction the cycle documented. 22-H1 is the **opposite** of row 88 (the generic markup read is not refused at all), and 22-H4 is the **opposite** of row 92 (a `written` verdict, which row 92's own precondition forbids) — neither is an accepted re-report.
- **Uncovered fail-closed boundaries observed but not counted as findings** (no harmful effect, and no claim of the cycle covers them): a held dataset receiver (`var d=img.dataset;d.alt`) is refused although the dataset key is not the element's attribute; a chained `.call`/`.apply` whose chain cannot be resolved is refused (row 89); an inline `data:` URL in the destination refuses the fix (row 93).
- **Limits.** The LLM path that produces a remediation was not exercised (every remediation used here is the shipped `alt="Photo"` shape). The CI and Docker workflows of `871d1cc` were not executed — the gate suite above is the local evidence. The SCIM / SSO / RBAC / tenant-isolation surfaces are outside the scope of this cycle's brief and were not re-audited. The verification browser's network-blocking internals were not re-implemented; the CTO's remediation-shape probe (20 cases) was re-run against the shipped browser. The findings of §4 depend on the **source** nature of the fix (the planner writes the repository's HTML): a runtime mutation of the attribute would change the observer analysis of 22-L1, and a planner that rewrote the page at runtime would change 22-H1 and 22-H2.
- This tree is **not releasable** until every High reproduction is blocked in the unsafe direction, permanent regressions cover all six root causes, and a fresh independent review returns READY.

# NOT READY — Critical 0, High 4, Medium 0, Low 2
