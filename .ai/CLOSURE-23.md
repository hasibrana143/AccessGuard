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

## 9. Scope 3d — the value the analyser cannot place, and the statement it belongs to (the CTO's fifth measurement)

The CTO measured this **after** the Scope 3c measurement, while Scope 3c was in flight. It is the
same family (a holder the analyser cannot follow is read as a holder it read, or as *another
value*), it is an **under-refusal** (a High by the severity table of the twenty-second review: a
lost fix), and it is **pre-existing** (the Scope 2 tree `b2fb497` carries every row).

The **binding spec** is `C:\Users\HASIBR~1\AppData\Local\Temp\opencode\scope-3d-spec.md` — it
carries the measurement, the traced root causes, the rules, the regression ids and the acceptance
oracles. This section is the summary of the record.

### 9.1 The measurement

Four probes: `probe-23v` (8 statement keywords), `probe-23u` (18 expression shapes),
`probe-23w2` (10 class-instance and object-method shapes), `probe-23x` (6 layouts). Every
harmful script empties the alternative text of the **patched** element; every benign script does
the same to **another** element.

| probe | the holes (written / written on the Scope 3 + 3b tree `60df224`) |
|---|---|
| `probe-23v` | **V2** — a `with` statement |
| `probe-23u` | **U9** — an object method that returns the holder · **U18** — a class field that holds the holder |
| `probe-23w2` | **W1** (a class field that holds the holder, one line) · **W2** (a class field that holds the element, one line) · **W4** (the class instance in two steps) · **W6** (an object literal method that returns the holder) · **W7** (the same, called in place) · **W8** (an arrow method that returns the holder) · **W10** (a `with` statement) |
| `probe-23x` | **X1** (the class field and the assignment on one line) · **X6** (an object literal method, on one line) |

**The strongest form of the defect: the same script written on one line and on three lines gets
two different verdicts** (X1 written, X2 refused; X6 written, X5 refused). The layout decides the
verdict — the parity invariant broken by something that is not a holder at all.

### 9.2 The three root causes (traced with the writer's own internals)

The CTO instrumented a scratch clone of the writer (it exports `elementBindings`,
`scriptWrites` and a debug helper) and read what the writer sees.

1. **R1 — a value the analyser cannot place is reported as *another value*.** `applyCall` has
   **no branch for an `object`**: a call of a member of an object literal falls through every
   branch to `{ kind: 'none' }`. So the call of a method the analyser cannot read
   (`o.m()`, where `m` is a method shorthand) and the call of a member it **can** read
   (`o.m: () => [img]`) are both *another value* — the script throws, the fix survives, the
   write is judged benign. The measured proof: the write is found, its receiver resolves to
   `none`, and **no write is recorded at all**.
2. **R2 — the assignment scanner reads a statement that is not an assignment.** A **class field
   initializer** (`class C{ el=[img] }`) is not a variable assignment, but
   `NAMED_ASSIGNMENT_PATTERN` reads it as one and its expression `[^;\n]+` runs to the next
   `;` — so it **swallows** the real binding that follows it (`const a = new C().el`). The name
   is never bound, so the free-name convention reads it as *another value* and the write is
   judged benign.
3. **R3 — the statement vocabulary is incomplete.** `chainBefore` stops at a statement keyword
   through `CHAIN_BREAKERS` (`if`, `while`, `for`, `try`, `catch`, `finally`,
   `switch`). `with` is a statement keyword too: the walk crosses the `(o)` group, glues the
   keyword into the chain, and the chain — `with (o) [img]` — is not the expression the statement
   holds. The collection is lost and the write is judged benign.

### 9.3 What the CTO checked and rejected

- **The walk crossing a line break is not a hole.** That is the **ASI rule**: a line break that
  ends a statement cannot be followed by a chain step, so a chain that crosses a line break either
  continues the same statement (correct) or does not parse at all (`unreadable` → the write fails
  closed → **safe**).
- **The class registry is not the problem.** It reads a class field correctly (X2, X3, X4 and W5
  are refused); the **assignment scanner** is (R2).
- **The free-name convention stays.** R1 and R2 do not turn a free name into an unknown holder.

### 9.4 The rules Scope 3d obeys

1. **The call of a member is the call of that member.** `applyCall` on an object resolves the
   member first (the way `applyMember` does): a member that is a function → the value it
   returns; a member the analyser cannot read → **`unreadable`**, not `none`.
2. **The carrier test of Scope 3c §3.1 gains one row:** an object (and a class instance, which
   is an object) **carries an element** when one of its members resolves to an element **or when
   one of its members is a part the analyser cannot read** — an unreadable part may carry the
   element.
3. **The dangerous-surface scoping (row 100) is unchanged** — an ordinary method through a holder
   the analyser cannot read stays written.
4. **A class body is not a statement list.** The assignment scanner must not read the fields of a
   class body as variable assignments; the class registry keeps reading them.
5. **The statement keywords are the ones the language defines** — a closed fact of ECMAScript, not
   a list of the shapes of the customer's code, and it **replaces** the two partial vocabularies
   already in the file (`RESERVED_WORDS`, `CHAIN_BREAKERS`) rather than growing beside them.
6. **A keyword is never a free name** — a chain that starts with a keyword is unreadable and fails
   closed (the backstop for every statement form).
7. **Permanent regressions** — the harmful script **and** its benign twin — with the ids
   `23-H37a` … `23-H45b`, in the style of the neighbouring blocks.
8. **No shipped behaviour may break** — the shipped suite stays green and **the shipped
   regressions may not be changed**; a flip stops the scope and is reported to the CTO.
9. **No commit and no push.**

### 9.5 The fails-before proof the scope owes

Revert **only** `src/lib/github.ts` to the Scope 3c commit, keep the new regressions, and run
`npx vitest run src/lib/__tests__/github.test.ts`. Every new regression must fail. The count is
recorded in `.ai/TEST-STATUS.md`.

## 10. Scope 3e — the platform global must not shadow the script's own binding (the CTO's sixth measurement)

The CTO measured this **after** the Scope 3c measurement, while the Scope 3d scope was in flight.
It is the same family (a holder the analyser cannot follow is read as a holder it read, or as
*another value*), it is an **under-refusal** (a High by the severity table of the twenty-second
review: a lost fix), and it is **pre-existing** — every tree from the Scope 2 one (`b2fb497`)
carries the `Object`, `Reflect`, `Promise` and `document` rows.

The **binding spec** is `C:\\Users\\HASIBR~1\\AppData\\Local\\Temp\\opencode\\scope-3e-spec.md`.

### 10.1 The measurement

Two probes: `probe-23aa` (12 pairs) and `probe-23ac` (12 pairs), measured on the Scope 3 + 3b +
3c tree. Every harmful script empties the alternative text of the **patched** element; every benign
script does the same to **another** element.

**Eighteen holes**, all `written / written`:

| probe | the holes |
|---|---|
| `probe-23aa` | **AA1–AA8** — the script binds `Array`, `Object`, `Reflect`, `Promise`, `document`; with `let`; in a function scope; as a parameter — and **AA11**, the script binds `Array` and calls a method of it |
| `probe-23ac` | **AC1, AC2** (the script binds the window scope and the global scope) · **AC3** (the shadowed global, iterated) · **AC5** (the shadowed global holds an object literal) · **AC6** (destructured) · **AC7** (in a block) · **AC8** (assigned later) · **AC9** (with `var`) |

The rows that must not move: **AA9, AA10, AA12, AC11, AC12** (the platform global, not shadowed)
are refused today; **AC4** (a class write through the shadowed global) and **AC10** (calling an
element — the script throws) are written today and must stay written.

### 10.2 The root cause

`resolveName` (`src/lib/github.ts`) resolves a name in this order: (1) a name that holds the
element, (2) **the platform globals**, (3) the bindings the **script** makes, (4) another value.
The platform globals are read **first**, so a script that binds one of those names is read as the
platform global and **the script's own binding is never consulted**. The write that empties the
alternative text of the patched element is then judged benign and the fix is written.

The language has no such rule: a binding in the script **shadows** the platform global. Shadowing
is a closed fact of the language; the global table is a list of names.

**The price of the Scope 3c global table:** `Array` is the one row Scope 3c changed — before it,
`Array` was a free name and the case was refused; Scope 3c made it a modelled platform global,
and the global table began to shadow the script's binding for `Array` too.

### 10.3 The rules Scope 3e obeys

1. **A name the script binds is the script's binding.** The platform global is the **fallback**: it
   answers only for a name the script never binds.
2. **The rule is name-independent** — the global table may not grow, and no list of global names
   may be added anywhere. The fix must hold for a global the table does not know.
3. **The dangerous-surface scoping (row 100) and the free-name convention (row 99) are unchanged.**
4. **The utility family is unchanged.**
5. **Permanent regressions** — the harmful script **and** its benign twin — with the ids
   `23-H48a` … `23-H64b`, plus the over-refusal twins that must stay **written**.
6. **No shipped behaviour may break** — the shipped regressions may not be changed; a flip stops
   the scope and is reported to the CTO.
7. **No commit and no push.**

### 10.4 The residual the scope knowingly accepts

The analyser has **no scope model**: the bindings are kept by name, flat. A script that binds a
global name in one scope and uses the platform global in another is read through the script's
binding in both. The direction is safe (the write through the script's binding fails closed on the
dangerous surface), and it is recorded in `.ai/RISKS.md` row 108.

## 11. Scope 3f — the collection's key and the parameter's default (the CTO's seventh measurement)

The CTO measured this **after** the Scope 3c landing, by probing the spellings **adjacent** to
it. It is the same family (a holder the analyser cannot follow is read as a holder it read, or as
*another value*), it is an **under-refusal** (a High by the severity table of the twenty-second
review: a lost fix), and it is **pre-existing** — every row is `written / written` on the
**shipped** tree (the HEAD blob), measured in a clone of HEAD.

The **binding spec** is `C:\Users\HASIBR~1\AppData\Local\Temp\opencode\scope-3f-spec.md` — it
carries the measurement, the six traced root causes, the rules, the regression ids and the
acceptance oracles. This section is the summary of the record.

### 11.1 The measurement

Three probes: `probe-23ae` (18 pairs), `probe-23af` (16 pairs), `probe-23ag` (10 pairs), run on
the repository working tree, a clone of **HEAD** and the Scope 3c clone. The rows agree.

| the family | the holes (`written / written` on the shipped tree **and** on the Scope 3c tree) |
|---|---|
| the map's **key** carries the element | **N1** (`keys()`) · **N2** (`entries()`) · **N3** (the callback's key) · **A1** |
| a map built from the **entries of an object** | **N12** · **A5** · **A6** · **C9** · **C10** |
| the **parameter's default** | **N15** · **B1** · **B2** · **B3** · **B7** · **C1** … **C8** |

**Not holes** (measured, not assumed): **A3** (the values of the map are a string — the fix
survives) and **B4** (the runtime throws — the fix survives). **Closed by Scope 3c:** N6, N7, N8,
N11, N13, N16, N17, A2 and A4.

### 11.2 The six root causes

1. **RC-1 — the key of a map entry is not read as a value the script holds.**
   `ElementValues.carriesElement` reads a map's **values** only. A map whose key carries the
   element reads as carrying nothing, so `unmodelled` returns *another value* and the write
   through `keys()` / `entries()` is judged benign.
2. **RC-2 — the callback of a map receives the key second; the analyser binds one parameter.**
   The key parameter of `map.forEach(function (v, k) { … })` falls back to the free-name
   convention and the write through it is judged benign.
3. **RC-3 — a map key is compared as source text.** `sameKey` compares the stored text with the
   argument text, so the key `a` (a property name) does not match the literal `'a'`, `get` finds
   no entry and the write is judged benign.
4. **RC-4 — the assignment scanner swallows the rest of the line.** The expression of
   `NAMED_ASSIGNMENT_PATTERN` runs to the end of the line, so a parameter default swallows the
   binding that follows it; the guard skips the match *after* the regex consumed the text. This
   is the **same root cause as Scope 3d's R2** in a second region.
5. **RC-5 — the parameter list is read with a first-`)` scan.** A default that contains a call is
   truncated and the function is never registered.
6. **RC-6 — a call site that passes `undefined` overrides the default.**

### 11.3 The rules Scope 3f obeys

1. **A map carries an element when its keys or its values carry one.**
2. **The callback of a map receives the value first and the key second**; the binding is made by
   the **kind of the collection**, never by a list of method names.
3. **A map key names the same entry as the string it evaluates to** — a literal, a name the script
   binds to a literal, a property name.
4. **The parameter list is a bracket-aware region**, and the assignment scanner must **not read
   it** — one blanking pass with Scope 3d's class bodies, never a second mechanism.
5. **A parameter with a default takes its default** when the call site passes `undefined` or
   passes nothing.
6. **The free-name convention (row 99), the parity invariant and the dangerous-surface scoping
   (row 100) are unchanged.** The free-name control is pinned by `23-H92a/b`.
7. **Permanent regressions** — the harmful script **and** its benign twin — with the ids
   `23-H73a` … `23-H92b`, inside the existing
   `describe('the twenty-second review regressions')` block.
8. **No shipped behaviour may break** — the shipped regressions may not be changed; a flip stops
   the scope and is reported to the CTO.
9. **No commit and no push.**

### 11.4 The residual the scope knowingly accepts

A **map key the analyser cannot read** (a name the script binds to a call) matches no entry, so
`get` finds nothing and the write through it is judged benign — an uncovered boundary, **Low**
(`.ai/RISKS.md` row 110). Refusing every `get` that finds no entry would refuse every
`m.get('missing')` in ordinary repositories, which is the blanket refusal the cycle forbids.

## 12. The independent review of Scope 3c — six Highs and the scopes that close them

The independent read-only review of the Scope 3c landing returned **NOT READY — Critical 0,
High 6, Low 3** (`C:\Users\HASIBR~1\AppData\Local\Temp\opencode\review-3c.md`). It confirmed
the CTO's own measurements (the fails-before proof, the 475/475 landing, the probe battery, the
dangerous-surface scoping, the free-name convention, the structural rule) and found the rule of
Scope 3c closed for ten receiver kinds and **exempted for two on a premise the DOM contradicts**.

| id | the finding | the scope that owns it |
|---|---|---|
| H1 | a script that binds `Array` is read through the platform global | **3e** (specified) |
| H2 | an unmodelled call on an **element** receiver (`closest`) reads as another value | **3g** (new) |
| H3 | the global reached **through the global scope** is not modelled | **3e** (amended) |
| H4 | a **document** member that is an element collection reads as another value | **3g** (new) |
| H5 | `pop`/`shift` yield the **removed element** but are modelled as the remaining collection | **3f** (amended) |
| H6 | the callback parameters of `reduce`/`sort` are never bound | **3f** (amended) |

**The CTO measured all twenty shapes** (`probe-23ah.test.ts`) on **two stable trees** — a clone
of **HEAD** (the shipped tree) and the Scope 3c tree: every one of them is `written / written` on
both trees, so they are pre-existing. The seven parity anchors (the direct forms the holder
forms must agree with) are recorded in `.ai/TEST-STATUS.md`.

**The scope split.** The findings are folded into the scope that owns their family — the
collection carriers (3f), the platform global (3e) — and the family that owned no scope (the
element and the document receiver) gets **Scope 3g**. One mechanism per rule; no scope carries
a list of method names.

**The ids.** Scope 3e takes `23-H48` … `23-H78`, Scope 3f takes `23-H79` … `23-H104`, Scope 3g
takes `23-H107` … `23-H114`. Scope 3f's original pairs move **+6** — nothing is implemented yet,
so the renumber is in the specs, not in shipped tests.

**The landing order: 3d → 3f → 3g → 3e.** Scope 3d is re-delegated: its first landing flipped
two shipped pins (the declaration read as a property write, and a keyword read as an unreadable
holder), the root cause is traced, and the spec is amended (§3.5).

## §13 — Scope 3h: a method is a function the analyser can read

**The finding.** The CTO measured a fail-closed false positive with `probe-23ai` on the Scope 3c
base and on the Scope 3c + 3d tree. A **method shorthand** (`const o = { m(){ … } }`) and a
**class method** (`class C{ m(){ … } }`) whose body holds a **free name** — a name the script never
binds — are **refused**, where the **arrow** spelling of the same method is **written** and where
the direct form (`other.removeAttribute('alt')`) is written. Two spellings of one method, two
verdicts.

**The rule that is broken.** The free-name convention (row 99 of `.ai/RISKS.md`) and the parity
invariant: a holder must not change the verdict of the write it carries.

**The root cause, in the writer.** `literalMembers` registers a method shorthand as a member the
analyser cannot read; `classMembers` does the same for a class method; `applyMember` turns an
unreadable member into `{ kind: 'unknown' }`; `applyCall` returns that unknown as it is. The body
is never analysed, so the call fails closed on the dangerous surface. An arrow is a **value**
member, so `resolve` reads it — the shorthand is the only spelling that never reaches the body.
Scope 3d’s rule R1 said *the call of a member is the call of that member — resolve the member
first*; the landing implemented the **fallback** (an unreadable member → `unknown`) instead of the
**rule** (read the member).

**The mechanism the house already has.** `literalMethods` and `classMethods` parse a method body,
`ScriptFunctions.resolve(callee)` resolves `o.m`, `C.m` and `new C().m`, and `elementBindings`
**already binds a method’s parameters** at the call site through `scriptFunctions.resolve`.

**The consequence, measured on the real route.** The route oracle answers **9 reds** on the
Scope 3c+3d tree: eight are the open Scope 3e / 3f / 3g holes, and one is
`route-23-H7-benign-the-method-returns-another-value` — a benign twin that now answers **400**
where the harness expects **200**. A legitimate script that writes to another element makes the
writer refuse a safe fix.

**The rules Scope 3h obeys.**

1. **A method is a function the analyser can read** — its parameters and its body.
2. **The call of a method is the call of that function** — the value it returns.
3. **The parameters of a method are the parameters of any other function** — bound at the call
   site; a parameter the analyser cannot bind is an **unknown holder** (the rule Scope 3f’s RC-8
   states for a callback).
4. **The ordinary surface stays open** (row 100) — the ordinary log through a method stays
   written.
5. **One mechanism, no lists** — the rule is the shape of the member, never a list of method
   names, holder shapes or global names.

**The regressions.** `23-H115a` … `23-H122b` — **8 pairs, 16 tests**. The benign twin of every row
is a **free name**, because that is what the shorthand was over-refusing. The shipped benign twins
use the **named** other element and stay refused.

**The landing order: 3d → 3f → 3h → 3g → 3e.** Scope 3h lands after Scope 3f (the specialist is
in the tree) and before the scopes whose battery rows depend on the free-name control.

**The binding spec:** `scope-3h-spec.md`.

## §14 — Scope 3f: the collection family, and the correction the CTO made

**The landing.** The specialist closed the eight root causes (RC-1 … RC-8) and added **26 pairs**
(`23-H79a` … `23-H104b`). The fails-before proof is a measured **42** failures — ten of the new pairs
are controls or shapes Scope 3c had already closed, and the specialist named the probe row that
proves each. The shipped writer suite is **553 / 553** with the two pairs the CTO added, lint 0,
typecheck 0, and the wide parity matrix **0 divergences** over 60 rows.

**The correction.** The specialist added one rule its brief did not name — *a parameter whose default
carries an element is an unknown holder* — to hold the `probe-23u` U14 row. The CTO measured the
rule on **three trees** with two new probes (`probe-23aj`, `probe-23ak`) and **rejected** it:

1. **It opens a lost fix.** `function f(a=[img]){ for (const e of a) e.removeAttribute('alt') } f()`
   reads **written** with the rule and **refused** without it. The write reaches the patched element
   through the collection, so the fix is applied and the script destroys it at runtime — a **High** by
   the severity table of the twenty-second review.
2. **It breaks the parity invariant.** The write lands on a **collection**, so it reaches no element.
   The direct form (`const a = [img]; a.removeAttribute('alt')`), the overridden-default form and the
   parameter-without-default form are all **written** on every tree; the rule makes only the
   default-parameter spelling **refused** — a holder changing the verdict of the write it carries.

**The move that follows.** `probe-23u` U14 moves **refused → written**, and that is a **correction**:
the refusal the Scope 3d landing carried was an artefact of the **truncated default** (RC-5's bug),
not a rule, and the write reaches no element at runtime. RISKS row 116 records it as accepted, and
the two permanent pins are `23-H105` (the `for-of` — **refused**) and `23-H106` (the collection write
— **written**, and the direct form agrees).

**The ids.** The two pins take `23-H105` and `23-H106`, so Scope 3g moves **+2**
(`23-H107a` … `23-H114b`) and Scope 3h moves **+2** (`23-H115a` … `23-H122b`). Neither scope is
landed, so the move is a mechanical renumber in the specs and the prompts.

## §15 — Scope 3h: a method is a function the analyser can read

**The landing.** The specialist closed the five root causes of §13 (R1 a method is a function; R2 the
call of a method is the call of that function; R3 the parameters of a method bind at the call site; R4
an unbindable parameter is an unknown holder; R5 the ordinary surface stays open) and added **8
pairs** (`23-H115a` … `23-H122b`). The fails-before proof is a measured **6 failures** on the tree
the scope lands on — the six harmful halves that the scope closes; the benign halves and the control
passed before and after.

**The size and the shape of the change.** The landing is **+63 / −14 lines** over **23 hunks**, and
it adds **no parser of its own**: a `methods` map on the object value, the house's existing
`classMethods` / `literalMethods` readers feeding `classMembers` / `literalMembers`, `applyMember`
returning `{ kind: 'function', returns }`, `carriesText` reading what the method body returns, and
`ScriptFunctions.resolve` accepting the callee the call scanner spells **without** `new`
(`C().rm` as well as `new C().rm`).

**The CTO's independent verification.**

| Check | Result |
|---|---|
| the shipped writer suite | **569 / 569** — the 553 of the Scope 3f tree **+ 16** (the 8 pairs) |
| `npm run lint` | **exit 0** — eslint clean |
| `npx tsc -p tsconfig.check.json --noEmit` | **exit 0** |
| the probe battery | **21 probes, 273 rows** — every probe exit **0** on the base **and** on the tree, and **exactly 3 rows moved**, all of them free-name and all in the **written** direction (`probe-23ai` AI1, AI3, AI4). No other row of any probe moved |
| the wide parity matrix (`probe-23s`) | **60 rows, 0 divergences** |
| the real-route oracle | **45 cases — 39 passed, 6 failed.** The 6 reds are exactly the two scopes still open: Scope 3e (`route-23-H9`, `route-23-H10`, `route-23-H11`, `route-23-H13`) and Scope 3g (`route-23-H12`, `route-23-H14`) |
| the scope's own benign twin | `route-23-H7-benign-the-method-returns-another-value` moved **400 → 200** — the fail-closed false positive is gone |
| the default-parameter family | `route-23-H18-the-for-of-over-a-default-parameter` **400**, `route-23-H18-benign-the-free-name-in-the-default` **200**, `route-23-H19-the-write-on-the-collection-a-default-parameter-holds` **200** — the three cases are green |

**The composition with Scope 3d.** The two scopes hold both directions of the method family
permanently: Scope 3d pins the **named-other** twin (**refused**, `23-H40` … `23-H43` — the direct
form of the same write is refused), and Scope 3h pins the **free-name** twin (**written**). No further
id is needed.

**The residual the oracle found — RISKS row 117.** The route oracle, and only the oracle, caught that
the Scope 3f landing turned the **free-name twin of the callback family** from **200** into **400**:
a callback the analyser sees but cannot bind leaves its parameters as unknown holders, so the write
fails closed even when the collection holds another value. **No shipped regression pins it**, so the
writer suite stayed green. The CTO accepted it as a **safe** over-refusal (the fix is withheld, not
applied wrongly) and corrected the oracle's expectation to record the product's answer (**400**).

## §16 — Scope 3g: the receiver that carries the element

**The landing.** The scope closed the two root causes of §12 (RC-A the element receiver is exempted
from the unmodelled-operation rule; RC-B the document receiver is exempted and its collections are not
modelled) and added **8 pairs** (`23-H107a` … `23-H114b`).

**The rule.** An unmodelled operation whose receiver **carries an element** is a holder the analyser
cannot place — for **every** receiver kind, the element and the document included. The decision is made
by the **carrier test** (does the receiver carry an element?), never by the name of the method:
`closest` is closed because it is an unmodelled operation on an element that carries an element — the
DOM returns the element itself when it matches — not because `closest` is on a list. The kind is
**unknown**, not **unreadable**: an unreadable receiver fails closed on every method, and the ordinary
log through a holder the analyser cannot read stays **written** (row 100).

**The CTO's independent verification.**

| Check | Result |
|---|---|
| the shipped writer suite | **585 / 585** — the 569 of the Scope 3h tree **+ 16** (the 8 pairs) |
| `npm run lint` | **exit 0** — eslint clean |
| `npx tsc -p tsconfig.check.json --noEmit` | **exit 0** |
| the probe battery | green on both trees; `probe-23ah` **H2a, H2b, H2c, H4a, H4b, H4c, H4d, H4e** moved **written → refused** — the eight Scope 3g shapes are closed. The rows still written are exactly the Scope 3e family (H3a-f, AA1-AA11, AC1-AC10) and the accepted controls |
| the real-route oracle | **45 cases — 41 passed, 4 failed.** Scope 3g's own two reds moved **200 → 400** (green): `route-23-H12-the-element-receiver-closest`, `route-23-H14-the-document-collection`. The four reds that remain are exactly Scope 3e (H9, H10, H11, H13) |
| the implementation | the receiver branches of the call resolver: a document gives the elements its selection calls name, every other document call is unmodelled; an element gives the elements its `querySelector`/`querySelectorAll` name, every other element call (including `closest`) is unmodelled. No method list, no receiver-name list |

**The composition.** Scope 3g closes the receiver family. With it, the only open family is Scope 3e
(the platform global), which lands last.

## §17 — Scope 3e: the platform global family (the last scope)

**The landing.** The scope closed the two root causes of §10 (the precedence — the platform-global
table was read before the script's own registries; the global reached through the global scope — the
constructor path matched a bare name only) and added **31 pairs** (`23-H48a` … `23-H78b`).

**The rule.** A name the script binds is the script's binding; the platform global is the fallback and
answers only for a name the script never binds. The construction is the construction of the constructor
it **names**, and the global scope (`window`, `globalThis`, `self` — the house's
`OBJECT_SCOPE_NAMES`) qualifies the name without changing it. A user object's member
(`new foo.Set(…)`) keeps the bare-first-name reading. **The global table did not grow and no list of
global names was added.**

**The third mechanism the route forced.** Route case H10 embeds the script in a `forEach` callback. With
only the two spec root causes the callback parameter's binding depends on a collection walked **through**
the shadowed name, and when that collection reads as another value the parameter stayed a free name and
the write read as reaching nothing — the fix was **written**. The specialist added `isScriptBinding`: a
governed callback parameter whose walked collection reads as another value **through a name the script
binds** is an unknown holder, exactly like the parameter of an unreadable collection. A free name is a
different case and stays free (row 99). The CTO reviewed it in the source and **accepted** it — it is a
fail-closed rule keyed on the script's registries (name-independent), it does not touch the free-name
convention, and no shipped test, probe row or route case pinned the old behaviour.

**The CTO's independent verification.**

| Check | Result |
|---|---|
| the shipped writer suite | **647 / 647** — the 585 of the Scope 3g tree **+ 62** |
| `npm run lint` / `npx tsc -p tsconfig.check.json --noEmit` | **exit 0** / **exit 0** |
| the fails-before proof | **48 failed / 599 passed** — zero shipped flips; the 14 that did not fail are the AD pins, which were never holes |
| the probe battery | `probe-23ah` 20/20, `probe-23aa` 12/12, `probe-23ad` 8/8 refused; `probe-23ac` AC4/AC10 stay written (the spec requires it) |
| the real-route oracle | **45 / 45 — no red remains.** The four Scope 3e reds moved **200 → 400**; their benign twins stay **200** |
| the parity invariant | `probe-23s` **60 rows, 0 divergences**; the free-name convention is untouched |

**The cycle is complete.** With Scope 3e, all seven scopes (3, 3b, 3c, 3d, 3e, 3f, 3g, 3h) are landed
and CTO-verified. The only open items are the accepted residuals (RISKS rows 116, 117), the L2 deletion,
the gate suite, the volume documentation, the commit and the twenty-third independent review.
