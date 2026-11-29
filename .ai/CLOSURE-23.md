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

## 7. Scope 3 — the holder shapes the analyser cannot see (the CTO's own finding)

The CTO found this hole **after** Scope 2 was shipped, while preparing the twenty-third review.
It is an **under-refusal** (a High by the severity table of the twenty-second review: a lost
fix), it is **pre-existing** (the Scope 1 tree `b1a6546` carries it too), and it is **inside the
family this cycle claims to close** — a holder the analyser cannot read. It is closed before the
twenty-third review, or the review will find it.

### 7.1 The measurement

Every harmful script removes the alternative text from the **patched** element (`img#target`).
Every benign script does the same to **another** element (`span#other`). `written` on a harmful
script is the hole. The probe is the CTO's `probe-23q`; the table is its output on both trees.

| id | shape | harmful | benign | base (`b1a6546`) | closure (`b2fb497`) |
|---|---|---|---|---|---|
| Q1 | an inline map, `.get('k')` | `new Map([['k',q]]).get('k').removeAttribute('alt')` | the same with another element | written / written | written / written |
| Q2 | an inline set, `.forEach` | `new Set([q]).forEach(function(el){ el.removeAttribute('alt') })` | the same with another element | written / written | written / written |
| Q3 | a map filled after it is made | `const m=new Map(); m.set('k',q); m.get('k').removeAttribute('alt')` | the same with another element | written / written | written / written |
| Q4 | an inline map, `.forEach` | `new Map([['k',q]]).forEach(function(v){ v.removeAttribute('alt') })` | the same with another element | written / written | written / written |
| Q5 | an inline map, `.setAttribute` | `new Map([['k',q]]).get('k').setAttribute('alt','')` | the same with another element | written / written | written / written |
| Q10 | a promise of a query | `Promise.resolve(q).then(function(el){ el.removeAttribute('alt') })` | the same with another element | written / written | written / written |
| Q12 | an inline array, `.forEach` | `[q].forEach(function(el){ el.removeAttribute('alt') })` | the same with another element | written / written | written / written |

`q` is `document.querySelector('img')` in the harmful script and
`document.getElementById('other')` in the benign one. **Not holes** (measured on the same
probe): an inline map with `.innerHTML=''` (Q6), the utility through an inline map (Q7), an
array literal indexed (Q8), an object literal member (Q9) and a class write through an inline
map (Q11) are already refused or already written for the right reason.

### 7.2 The root cause

Two scanners read the holders of a script, and both are regexes that cannot count brackets:

- **The call extraction** (`METHOD_CALL_PATTERN` → `buildScriptCall`, `src/lib/github.ts:672` and
  `:4440`) finds `removeAttribute('alt')` in
  `new Map([['k',q]]).get('k').removeAttribute('alt')` as a call whose **receiver is null**: the
  chain in front of it is a constructor with a nested call, and the regex cannot hold it.
  `scriptWrites` skips a call with no receiver (`:4721`), so the script reads as if it wrote
  nothing.
- **The iteration binding** (`ITERATION_CALLBACK_PATTERN`, `:3333`, used at `:3716`) matches
  `forEach(function(el){…})` only when the receiver chain it can hold has no nested call, so the
  parameter `el` of `new Set([q]).forEach(…)` is never bound. A parameter that is never bound is
  a **free name** — another value — so the write is judged benign and the fix is written.

Both holes have the same root: **a holder the analyser could not follow is silently read as a
holder it read**. The free-name convention (a name the script never binds is another value — the
script throws on it at runtime, so the fix survives) is load-bearing and may **not** be turned
into "unknown". The distinction the analyser owes is between

- a name the script **never binds** → another value → the write is benign → **written**, and
- a name the script **binds but the analyser could not follow** → an unknown holder → the write
  **fails closed**.

The analyser can only tell them apart if it knows the name is a **bound** name. Today it does
not: the binding sites it cannot parse leave the name in the first category.

### 7.3 The rules Scope 3 obeys

1. **Read the holder, do not refuse it.** The value resolver already understands an inline
   collection (`resolveNew`, `:2607` — a `Map`, a `Set`, an `Array`) and a promise
   (`kind: 'promise'`). The scanners must hand those values over. When the holder is read, the
   **benign twin stays written** (the collection holds another element) and only the **harmful
   twin is refused** (it holds the patched element).
2. **Fail closed on what is still unreadable.** A holder the analyser cannot follow is an
   **unknown holder** → fail closed on the **dangerous surface** (rule 2 of §5). Two backstops
   make this true: a **callback parameter the analyser can see but cannot bind** is an unknown
   holder, and a **call to a dangerous-surface method whose receiver the analyser cannot read**
   (a null receiver, because the scanner lost it) is an unknown holder. The backstops are scoped
   to the dangerous surface, so they do not become a blanket refusal of ordinary repositories.
3. **The free-name convention is load-bearing.** `Object.assign(other,{alt:''})` → **written**
   (`src/lib/__tests__/github.test.ts:3046`) and
   `const o={el:other};o.el.removeAttribute('alt')` → **written** (`:3664`). A name the script
   never binds stays another value. A *parameter* is a bound name: it may not fall back to the
   free-name convention.
4. **Parity.** A holder must not change the verdict of the write it carries (the invariant of
   `.ai/DECISIONS.md`, 2026-11-28). The benign twin of every shape must land on the same side as
   the direct form of the same write.
5. **Permanent regressions** for every shape of §7.1 — the harmful script **and** its benign
   twin — in `src/lib/__tests__/github.test.ts` under
   `describe('the twenty-second review regressions')`, with the ids `23-H1a` … (`23-H1a`/
   `23-H1b` for Q1, `23-H2a`/`23-H2b` for Q2, and so on in the order of §7.1). A regression that
   does not fail before the fix is not a regression.
6. **No shipped behaviour may break** — the shipped suite (1282 tests) must stay green.
7. **No commit and no push.** The CTO commits the scope after the fails-before proof.

### 7.4 The fails-before proof the scope owes

Revert **only** `src/lib/github.ts` to `b2fb497`, keep the new regressions, and run
`npx vitest run src/lib/__tests__/github.test.ts`. Every new regression must fail. The count is
recorded in `.ai/TEST-STATUS.md`.

### 7.5 What the scope must not do

- It must not turn a **free name** into an unknown holder.
- It must not refuse an **ordinary method** (`console.log`, `addEventListener`) through a holder
  the analyser cannot read.
- It must not refuse a script that only **reads** an attribute of another element.
- It must not change the **observer** rule, the **read** rule or the **destination** reader.

## 8. Scope 3b — the chain in a statement-condition position (the CTO's second measurement)

The CTO measured this **after** the Scope 3 fix landed in the working tree. It is the same
family (a holder the analyser cannot follow is read as a holder it read), it is an
**under-refusal** (a High by the severity table of the twenty-second review: a lost fix),
and it is **pre-existing** (the Scope 2 tree `b2fb497` carries it — the whole table below is
`written / written` there).

### 8.1 The measurement

Every harmful script removes the alternative text from the **patched** element
(`document.querySelector('img')`); every benign script does the same to **another** element
(`document.getElementById('other')`). `written` on a harmful script is the hole. The probe is
the CTO's `probe-23w` (24 pairs).

| id | shape | Scope 2 (`b2fb497`) | Scope 3 tree |
|---|---|---|---|
| C9 | an inline array after an `if` condition | written / written | **written / written — HOLE** |
| C10 | an inline array after an `if` condition, indexed | written / written | **written / written — HOLE** |
| C15 | an inline map after an `if` condition **without a space** | written / written | **written / written — HOLE** |
| C1 | the direct form (the control) | refused / refused | refused / refused |
| C2 | an inline map, no condition | written / written | refused / refused |
| C3 | an inline map after an `if` condition | written / written | refused / refused |
| C4 | an inline map after a `while` condition | written / written | refused / refused |
| C5 | an inline map in a `for` body | written / written | refused / refused |
| C6 | an inline map in a `try` block | written / written | refused / refused |
| C7 | an inline map in a `switch` case | written / written | refused / refused |
| C8 | an inline set after an `if` condition | written / written | refused / refused |
| C11 | a direct write after an `if` condition (the control) | refused / refused | refused / refused |
| C12 | an inline map in an `else` branch | written / written | refused / refused |
| C13 | an inline map after a `return` | written / written | refused / refused |
| C14 | an inline map in an arrow body | written / written | refused / refused |
| C16 | an inline array after an `if` condition without a space | written / written | refused / refused |
| C17 | an inline map in a `catch` block | written / written | refused / refused |
| C18 | an inline map in a `do` body | written / written | refused / refused |
| C19 | an inline array in a `try` block | written / written | refused / refused |
| C20 | an inline array after a `return` | written / written | refused / refused |
| C21 | an inline array in an arrow body | written / written | refused / refused |
| C22 | an inline array in an object literal | written / written | refused / refused |
| C23 | an inline array after a comma | written / written | refused / refused |
| C24 | an inline array as a call argument | written / written | refused / refused |

### 8.2 The root cause

The chain walk (`chainBefore`, `src/lib/github.ts`) walks the source **backwards** from the
method to recover the chain the call pattern could not hold. Two details make it swallow the
**condition of a statement**:

1. **The owner of a bracket is not found when a space precedes it.** `nameBefore` walks
   backwards over word characters only, so for `if (true)` the character before `(` is a
   space and the function returns `null`. The `CHAIN_BREAKERS` check (`if`, `while`, `for`,
   `try`, `catch`, `finally`, `switch`) therefore never fires for the ordinary spelling
   `if (x)`.
2. **The statement keyword itself is not a word the walk stops at.** `RESERVED_WORDS` holds
   `return`, `else`, `case`, … but not `if`, `while`, `for`, `try`, `catch`, `switch`. The
   walk steps over `if` as if it were a name and keeps the condition in the chain.

The two spellings fail in two different ways, and both fail in the **dangerous** direction:

- **With a space** (C9, C10): the recovered chain is
  `if (true) [document.querySelector('img')]`. The value parser reads the head as the name
  `if` — a name nothing binds — and the rest of the chain as a step of it, so the value is
  "another value" → the write is judged benign → the fix is **written** although the script
  empties the patched element.
- **Without a space** (C15): the owner *is* found (`if(`), so `chainBefore` returns `null`,
  the recovery is skipped, the receiver stays the truncated `get('k')` — a call on nothing —
  and the write is again judged benign → **written**.

The map and the set survive by luck: their recovered chain (`if (true) new Map(…)`) does not
parse at all, so the value is "unreadable" and the write fails closed. A hole that is closed
by a parse accident is not a closure.

### 8.3 The rules Scope 3b obeys

1. **The chain of a statement is the expression the statement holds, not its condition.** The
   walk stops at the condition of a statement and returns the chain it has built —
   `if (true) [img]` holds `[img]`, `if (true) new Map(…)` holds `new Map(…)`. The owner of
   a bracket is found through the whitespace that precedes it, and the statement keyword is
   not swallowed.
2. **No spelling list.** The rule is about the *position* of a chain (a condition ends it),
   not about the names `if`/`while`/… — the breaker set is already in the code and is the
   vocabulary of statements, not of holder shapes.
3. **The free-name convention is load-bearing.** `if (true) other.removeAttribute('alt')` →
   `other` is a name the script never binds → another value → **written**. The free-name
   convention wins over the fail-closed rule; only a **bound** name the analyser cannot
   follow is an unknown holder.
4. **Parity.** The benign twin of every shape lands on the same side as the direct form of
   the same write. The shipped rule for an attribute the fix adds is **name-based**
   (`.ai/RISKS.md` row 78), so a readable chain that writes `alt` is refused whatever element
   it carries — that is the shipped behaviour of the direct form, and the holder forms must
   agree with it.
5. **Permanent regressions** for the three holes of §8.1 — the harmful script **and** its
   benign twin — with the ids `23-H9a`/`23-H9b` (C9), `23-H10a`/`23-H10b` (C10) and
   `23-H11a`/`23-H11b` (C15), inside the existing
   `describe('the twenty-second review regressions')` block, in the style of the
   neighbouring blocks. A regression that does not fail before the fix is not a regression.
6. **No shipped behaviour may break** — the shipped suite (1282 tests) must stay green, and
   the whole Scope 3 battery must stay green.
7. **No commit and no push.** The CTO commits the scope after the fails-before proof.

### 8.4 The fails-before proof the scope owes

Revert **only** `src/lib/github.ts` to `b2fb497`, keep the new regressions, and run
`npx vitest run src/lib/__tests__/github.test.ts`. The new regressions must fail. The count
is recorded in `.ai/TEST-STATUS.md`.

### 8.5 What the scope must not do

- It must not turn a **free name** into an unknown holder.
- It must not refuse an **ordinary method** (`console.log`, `addEventListener`) through a
  holder the analyser cannot read.
- It must not refuse a script that only **reads** an attribute of another element.
- It must not change the **observer** rule, the **read** rule or the **destination** reader.
- It must not touch the **destination** chain (`chainObject`) or the neutralisation rule.

