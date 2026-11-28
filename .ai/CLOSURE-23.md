# The twenty-second-review closure plan (V23, cycle 23)

**Verdict of the twenty-second independent review:** NOT READY — Critical 0, High 4, Medium 0, Low 2.
**Artifact:** `.ai/SECURITY-REVIEW-22.md` · **Reviewed tree:** `871d1cc` (`origin/main`).
**The release gate stays closed** until a fresh independent review (the twenty-third) returns READY
(Critical 0, High 0).

## 1. The findings

| ID | Severity | Surface | Effect |
|---|---:|---|---|
| 22-H1 | High | a markup read of a **container** (`.innerHTML`) is not a generic state read (`src/lib/github.ts:479-480`) | the fix **causes** a takeover (1280×720, fixed, z 2147483647) |
| 22-H2 | High | an attribute read through a **holder of the method** (alias / bound / prototype / descriptor) is invisible (`src/lib/github.ts:697-746`) | the fix **causes** the same takeover |
| 22-H3 | High | the object utility behind a **holder the analyser cannot read** is not recognised (`src/lib/github.ts:3371-3531`) | the `alt` the fix adds is **emptied** — the fix is lost |
| 22-H4 | High | the element behind a **holder the analyser cannot read** is not followed (`src/lib/github.ts:2798-2811`, `:2922-2949`) | the `alt` the fix adds is **removed** — the fix is lost |
| 22-L1 | Low | an attributes `MutationObserver` refuses every fix although the browser delivers **no** mutation record for an attribute the **parser** sets (`src/lib/github.ts:4102-4115`) | a fail-closed false positive |
| 22-L2 | Low | the benign twin of the object-literal method call is refused (`src/lib/github.ts:2933-2935`) | a fail-closed false positive |

Five of the twenty-first cycle's own claims are **NOT CLOSED**: 21-W1 (the holder clause), 21-W3 (the
inline / non-iteration callback parameters), 21-W6 (the observer), 21-H and 21-H2 (the holder family).
The claims were true for the spellings the cycle measured and false for the neighbouring spellings.

## 2. The three constructions (the architecture of this closure)

The writer's verdict must follow from **what a value can reach**, never from the spelling of a holder.
Three constructions carry this cycle.

### Construction A — a read is judged by the **value it carries**, not by the spelling of its holder

A DOM read of the state the fix adds is a state read whatever the holder the method arrives through.
The reader resolves **what the callee holds** (a method), not the name of the callee's last member.

* Applies to: 22-H2 (the attribute-read method behind a holder).
* The reader already resolves the *receiver* of a write through `ElementValues`; it must resolve the
  *callee* of a read through the same idea: a name assigned from a member chain, a `.bind(...)` chain,
  a prototype member (`X.prototype.m`) and a descriptor's `.value` are all ways to hold a method.

### Construction B — a holder the analyser cannot read **fails closed**, scoped to the dangerous surface

The dangerous surface is fixed and small: a write of an **attribute**, a write of a **class**, a
**destruction** of the element or of a container, and a write that **replaces the page**. A holder the
analyser cannot read must make *those* writes fail closed. It must not make every write fail closed:
an ordinary `console.log` is not a write of the element.

* Applies to: 22-H3 (the utility behind an unreadable holder), 22-H4 (the element behind an unreadable
  holder), 22-L2 (the benign twin that must stay writable).
* An **unresolved name** is not "another value": it is a value the analyser cannot place. Today
  `ElementValues.resolveName` returns `none` for a name it never saw, and `chainObject` maps `none` to
  `other` — "definitely not an element". That is the defect: a parameter the analyser could not bind
  is an **unknown holder**, not a foreign object.

### Construction C — a mutation record is only delivered for a node that is **in the document**

A source-level fix sets the attribute while the element is not yet in the document: the **parser**
sets it (an HTML file) or the framework sets it on the detached node (a JSX file). The browser
delivers **no** attribute mutation record for it (Chromium, six shapes, measured in
`.ai/SECURITY-REVIEW-22.md` §4.5). An attributes observer therefore **cannot** react to the fix.

* Applies to: 22-L1.
* A **childList** observer is different: the fix that **introduces an element** inserts it into the
  document, and that insertion *is* delivered. So a childList observer is a state read **only** when
  the fix introduces an element.

## 3. Scope 1 — the read family and the observer (22-H1, 22-H2, 22-L1)

**Files:** `src/lib/github.ts`, `src/lib/__tests__/github.test.ts`.

### 22-H1 — a markup read of a container is a generic state read when the markup is **inspected**

The markup of a container carries the attribute the fix adds. A script that **inspects** that markup
branches on the state the fix adds.

* **Inspected** = the value of the read is used by a member access or a comparison: the read is
  followed by `.` (a method call on the markup) or by a comparison operator (`==`, `!=`, `===`,
  `!==`, `<`, `>`, `<=`, `>=`). The read of a container's markup inside `if (...)`, `while (...)`, a
  ternary or a logical expression is inspected.
* **Not inspected** = the value is only passed on: `console.log(document.body.innerHTML)`, a function
  argument, a plain assignment. Those stay **written**.
* The verdict must not depend on the attribute name being spelled literally: `'al'+'t'` is caught by
  the construction, not by a word search.
* The **text** content of a container (`textContent`, `innerText`) is **not** part of this criterion:
  the text content does not carry the attribute (Chromium measured no takeover) → stay written.
* `.outerHTML` keeps its shipped blanket refusal (accepted row 88 — the over-refusal of a generic
  markup read). Do not narrow it.
* The script must be judged the way the other generic state reads are judged: a script that reads
  generically **and** mutates an element refuses the fix (the `genericStateReadMutationScripts` path
  at `src/lib/github.ts:5087`).

**Acceptance (all refused with 0 fixes and 0 writes, the benign twin written):**

| Id | Repository script | Expected |
|---|---|---|
| 22-H1a | `if(document.body.innerHTML.indexOf('al'+'t')>-1) img.classList.add('overlay')` | refused |
| 22-H1b | `if(document.querySelector('div').innerHTML.indexOf('x')>-1) img.classList.add('overlay')` | refused |
| 22-H1c | `if(img.parentElement.innerHTML.indexOf('x')>-1) img.classList.add('overlay')` | refused |
| 22-H1d | `if(document.documentElement.innerHTML.indexOf('x')>-1) img.classList.add('overlay')` | refused |
| 22-H1e | `if(document.body.innerHTML==='x') img.classList.add('overlay')` | refused |
| 22-H1f | `console.log(document.body.innerHTML)` | **written** |
| 22-H1g | `const html = document.body.innerHTML; console.log(html)` | **written** |
| 22-H1h | `if(document.body.textContent.indexOf('x')>-1) img.classList.add('overlay')` | **written** |

### 22-H2 — an attribute read is resolved through the holder of the method

The reader resolves the **value** the callee holds.

* `var g = img.getAttribute; g.call(img,'alt')` → refused
* `var g = img.getAttribute.bind(img); g('alt')` → refused
* `var g = Element.prototype.getAttribute; g.call(img,'alt')` → refused
* `Object.getOwnPropertyDescriptor(Element.prototype,'getAttribute').value.call(img,'alt')` → refused
* The direct spellings stay refused: `img.getAttribute('alt')`, `img.getAttribute?.('alt')`,
  `img['get'+'Attribute']('alt')`, `Element.prototype.getAttribute.call(img,'alt')`,
  `Element.prototype.getAttribute.apply(img,['alt'])`, `img.getAttributeNS(null,'alt')`,
  `img.hasAttribute('alt')`, `img.getAttributeNames()`, `img.attributes`, `img.outerHTML`,
  `document.body.outerHTML`.
* The **benign twin** stays written: a read of an attribute the fix does **not** add
  (`var g = img.getAttribute; g('title')` → written; `var g = other.getAttribute; g('alt')` → the
  attribute is not the fix's → written).

**Acceptance:** 22-H2a…22-H2e (the four holders → refused), 22-H2f (the direct spellings stay
refused), 22-H2g (the benign twin → written).

### 22-L1 — the observer rule is narrowed to the mutation records the browser delivers

* The **attributes** observer is **not** a generic state read any more: a source-level fix sets the
  attribute before the element is in the document, so no attribute record is delivered. The
  repository of `.ai/SECURITY-REVIEW-22.md` §4.5 must be **written**.
* The **childList** observer **is** a state read **only** when the fix introduces an element (the
  insertion is delivered). The shipped pin `21-W5b` (a childList observer alone → written) must stay
  green for a fix that introduces no element.
* The alias spellings and the literal spelling must behave the same way: `const MO=MutationObserver;
  new MO(cb).observe(...)`, `window.MutationObserver`, `window['Mutation'+'Observer']` and a subclass
  are **written** — exactly like the literal spelling after the narrowing.
* **The shipped pin `21-W5a` changes its expectation** (it pinned the over-refusal): it must now
  assert that the repository is **written** — the browser cannot deliver the record. The pin keeps its
  id, its comment must state the Chromium measurement that corrected it, and the change is recorded in
  `.ai/DECISIONS.md` and `.ai/RISKS.md`.
* The **runtime-statement residual** (a fix that a runtime statement applies — not a markup attribute
  — can be observed) is recorded as an accepted risk row.

**Acceptance:** 22-L1a (the §4.5 repository → written), 22-L1b (the alias spellings → written),
22-L1c (a childList observer + a fix that introduces an element → refused), 22-L1d (a childList
observer + a fix that introduces no element → written), and the corrected `21-W5a`.

## 4. Scope 2 — the holder family (22-H3, 22-H4, 22-L2)

**Files:** `src/lib/github.ts`, `src/lib/__tests__/github.test.ts`.

### 22-H4 — the element behind a holder the analyser cannot read is followed, or fails closed

* **Every** parameter of every function the analyser can find is bound at **every** call site where
  the callee resolves to that function: a plain-name callee, a **member** callee (`o.rm`), an **inline
  function expression** (`(function(e){...})(img)`), an arrow, and a **callback**
  (`.then(function(el){...})`, `.forEach(el => ...)`).
* A **collection** the analyser can read (`[img]`, `new Set([img])`, `new Map([['k',img]])`) binds its
  iteration parameter to the element it holds; the same collection holding **another** element binds it
  to that other element (the write then does not reach the patched element → written).
* A holder the analyser **cannot** read (a static class field, a class getter, a generator yield, a
  promise-callback argument, a `Map`/`Set` callback over an unreadable collection) makes a write
  through it **fail closed** — but only through the **dangerous surface**: an attribute-writing method
  (`setAttribute`, `removeAttribute`, `toggleAttribute`, …), a destruction (`remove`, `removeChild`, …)
  and a property write of a property that may be the attribute the fix adds. An ordinary method
  (`console.log`, `addEventListener`) through an unreadable holder is **not** a write of the element.

**Acceptance (refused with 0 fixes and 0 writes; every benign twin written):**

| Id | Repository script | Expected |
|---|---|---|
| 22-H4a | `const a=[img]; a.forEach(function(el){ el.removeAttribute('alt') })` | refused |
| 22-H4b | `new Set([img]).forEach(function(el){ el.removeAttribute('alt') })` | refused |
| 22-H4c | `new Map([['k',img]]).forEach(function(el){ el.removeAttribute('alt') })` | refused |
| 22-H4d | `const a=[{el:img}]; a.forEach(function(o){ o.el.removeAttribute('alt') })` | refused |
| 22-H4e | `class C{static el=img}; C.el.removeAttribute('alt')` | refused |
| 22-H4f | `class C{get el(){return img}}; new C().el.removeAttribute('alt')` | refused |
| 22-H4g | `(function(e){ e.removeAttribute('alt') })(img)` | refused |
| 22-H4h | `Promise.resolve(img).then(function(el){ el.removeAttribute('alt') })` | refused |
| 22-H4i | `function* g(){ yield img }; g().next().value.removeAttribute('alt')` | refused |
| 22-H4j | `const a=[img]; a.find(function(el){ el.removeAttribute('alt') })` | refused |
| 22-H4k | `const a=[img]; a.flatMap(function(el){ el.removeAttribute('alt'); return [] })` | refused |
| 22-H4l | the same eleven shapes with **another** element | **written** |
| 22-H4m | `const a=[img]; a.forEach(function(el){ el.classList.add('x') })` | **written** (a class write is not the attribute) |

### 22-H3 — the object utility behind a holder the analyser cannot read is recognised, and fails closed

* The utility (`Object.assign`, `Object.defineProperty`, `Object.defineProperties`) is **recognised**
  through: an **array item** (`const a=[Object.assign]; a[0](img,{alt:''})`), a **Map value**
  (`new Map([['a',Object.assign]]).get('a')(img,{alt:''})`), a **Set item**, a **function return**
  (`function f(){ return Object.assign } f()(img,{alt:''})`), a **function argument**
  (`function f(u){ u(img,{alt:''}) } f(Object.assign)`), an **array destructuring**
  (`const [u]=[Object.assign]; u(img,{alt:''})`), an **`Object.values`** result
  (`Object.values({assign:Object.assign})[0](img,{alt:''})`), a **`Reflect.get`** on a literal
  (`Reflect.get({assign:Object.assign},'assign')(img,{alt:''})`) and a **getter**
  (`const o={get assign(){return Object.assign}}; o.assign(img,{alt:''})`).
* The **fail-closed** clause: a call whose **callee is a holder the analyser cannot read** (a member
  access or a call whose value is unknown), whose **first argument may be the patched element** and
  whose **later argument is an object literal** → the call may write the attribute the fix adds →
  refused. The keys of the literal are read; a literal the analyser cannot read fails closed.
* A callee that is a **plain name** the analyser cannot resolve is not a holder → it stays writable
  (this is what keeps ordinary repositories writable: `render(img, opts)` is not a utility).
* The **benign twins** stay written: every shape above with **another** element.

**Acceptance:** 22-H3a…22-H3i (the nine shapes → refused), 22-H3j…22-H3r (the same shapes with
another element → **written**), 22-H3s (a plain unresolved callee with an ordinary payload →
**written**).

### 22-L2 — the benign twin of the object-literal method call stays writable

* `const o={rm(e){ e.removeAttribute('alt') }}; o.rm(other)` → **written** (the write reaches another
  element). The member callee `o.rm` resolves to the method, the parameter `e` binds to `other`, and
  the write does not reach the patched element.

**Acceptance:** 22-L2a (written), 22-L2b (the same method called with the patched element → refused).

## 5. The rules every scope obeys

1. **No spelling lists.** A holder is resolved by its *value*; a read is judged by the *state it
   carries*. A list of spellings is the defect the twenty-first review reproduced.
2. **Fail closed** on a holder the analyser cannot read — scoped to the dangerous surface, so the
   refusals do not become a blanket refusal of ordinary repositories.
3. **The benign twins stay writable.** Every shape that carries **another** element, every read of an
   attribute the fix does not add, every ordinary call.
4. **Permanent regressions** for every reproduction, with its benign twin, in
   `src/lib/__tests__/github.test.ts` under a `describe('the twenty-second review regressions')`
   block, with the ids of §3 and §4. A regression that does not fail before the fix is not a
   regression.
5. **A fails-before proof** per scope: revert only the source of the scope, keep the regressions, and
   record the failure count. Record it in `.ai/TEST-STATUS.md`.
6. **No shipped behaviour may break** — the shipped suite (1229 tests) must stay green, except the
   pins this plan names as corrected (`21-W5a`).
7. **The volume chain**: every change belongs to V23; the commit message is
   `vol: security — V23: <summary>`; `docs/VOLUMES.md` records the hashes at the end of the cycle.

## 6. The verification the cycle owes

| Proof | Requirement |
|---|---|
| The fails-before proof of each scope | recorded in `.ai/TEST-STATUS.md` with the failure count |
| The CTO's independent probes | a fresh probe harness that reproduces every finding of §3/§4 and every benign twin, run on the pre-closure tree and on the closed tree |
| The gate suite | `npm run lint`, `npx tsc -p tsconfig.check.json --noEmit`, `npx vitest run --coverage`, `npm run build`, `npx playwright test --project=chromium`, `npm audit --audit-level=high` — all green, with the numbers |
| The real-route proof | the four findings answer HTTP 400 through `POST /api/github/create-pr` with no branch, no write, no pull request and no audit row; the benign twins answer HTTP 200 with the write |
| The state of record | `.ai/STATE.md`, `.ai/TASKS.md`, `.ai/RISKS.md`, `.ai/SECURITY-STATUS.md`, `.ai/TEST-STATUS.md`, `.ai/DECISIONS.md`, `.ai/FINAL-REPORT.md`, `docs/ai/FIX_VERIFICATION.md` §15, `docs/VOLUMES.md` |
| The twenty-third independent review | a fresh reviewer, report only, may write only `.ai/SECURITY-REVIEW-23.md` |
