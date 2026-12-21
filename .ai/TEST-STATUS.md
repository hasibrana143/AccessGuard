# AccessGuard — Test Status

Last run: 2026-12-22 (twenty-fifth-review closure — Scope 3k)

## Twenty-fifth-review closure evidence — Scope 3k (2026-12-22)

The twenty-fifth independent review returned **NOT READY** (Critical 0, High 4). Its fourteen
neighbouring spellings (SR25-H1 … SR25-H4) are closed at their root cause in `f80752c` (security) +
`b12abfc` (docs), with **26 permanent regressions** in `github-sr25.test.ts`. Every one of the
fourteen is pre-existing — the reviewer measured all fourteen `written` on the pre-3j writer as well.

### The gate suite on the Scope 3k tree (`f80752c`)

| Check | Command | Result |
|---|---|---|
| Lint | `npm run lint` | **PASS** — exit 0, 0 errors (38.3 s) |
| Typecheck (source only) | `npx tsc -p tsconfig.check.json --noEmit` | **PASS** — exit 0 (14.1 s) |
| Unit + integration | `npx vitest run --coverage` | **PASS** — 56 files, **1600 / 1600** tests (50.6 s) |
| Coverage | (the same run) | **PASS** — 74.05 / 66.14 / 77.12 / 77.18 against 55 / 50 / 58 / 57 |
| Build | `npm run build` | **PASS** — exit 0 (60.9 s) |
| Browser E2E | `npx playwright test --project=chromium` | **PASS** — **79 passed**, 0 failed (276.0 s) |
| Dependency audit | `npm audit --audit-level=high` | **PASS** — exit 0, **Critical 0 / High 0** (5.6 s) |

### The CTO independent proofs on the same tree

| Proof | Harness | Result |
|---|---|---|
| the **fails-before proof** | only `src/lib/github.ts` reverted to `a01ae0a` (the pre-3k writer), the regressions kept | **15 failures** — exactly the harmful halves (SR25-H1 ×2, H2 ×2, H3 ×4, H4 ×7); the parity anchor and every benign twin pass before and after |
| the **permanent regressions** | `github-sr25.test.ts` — the fourteen neighbours in both directions + the parity anchor | **26 / 26** |
| the **writer suite** | `github.test.ts` | **667 / 667** — no regression |
| the **probe battery** | `run-battery-23.cjs`, the Scope 3k tree vs the pre-3k writer | **row-identical** — 21 probes, 28 written rows on both trees, **0 regressions, 0 closures** |
| the **real-route oracle** | `run-route-23.cjs`, `POST /api/github/create-pr`, re-run on the final tree after the `Reflect.apply` utility-guard fix | **45 / 45** — every harmful case **HTTP 400** with no write, no branch, no pull request and no audit trail; every benign twin **HTTP 200** with the write, the pull request and the audit trail |

### The environment note (2026-12-21/22)

The local dev database was wiped twice (`default-org` + all users deleted; `test-org` survived). The
API route suites answered **401** until `npm run db:seed` restored the fixture — twice. The app code
has no org-delete feature and the dev-server logs carry no such DELETE, so the source is not the
running app; the deletion is external. A full vitest run leaves the seed data intact. Recorded as
RISKS row 118; the production database is not affected (the repository has no production
credentials).

## Twenty-third-cycle holder-closure evidence — Scopes 3, 3b and 3c (2026-11-29)

The twenty-second reviewer returned **NOT READY** (Critical 0, High 4, Medium 0, Low 2) and its
six findings are closed (Scopes 1 and 2, the section above). While preparing the **twenty-third**
review the CTO measured **four more under-refusals of the same holder family** — a holder the
analyser cannot follow was read as a holder it read, and the write it carried was written although
the script empties the patched element. Scopes 3, 3b and 3c close them at the root cause.

### The gate suite on the Scope 3 + 3b tree (`60df224`, pushed)

| Check | Command | Result |
|---|---|---|
| Lint | `npm run lint` | **PASS** — exit 0, 0 errors (58.2 s) |
| Typecheck (source only) | `npx tsc -p tsconfig.check.json --noEmit` | **PASS** — exit 0 (17.3 s) |
| Unit + integration | `npx vitest run --coverage` | **PASS** — 54 files, **1304 / 1304** tests (42.8 s) |
| Coverage | (the same run) | **PASS** — 72.88 / 64.87 / 76.61 / 75.91 against 55 / 50 / 58 / 57 |
| Build | `npm run build` | **PASS** — exit 0, **116 static pages** (55.8 s) |
| Browser E2E | `npx playwright test --project=chromium` | **PASS** — **79 passed**, 0 failed, 0 skipped (311.2 s) |
| Dependency audit | `npm audit --audit-level=high` | **PASS** — exit 0, **Critical 0 / High 0** (15 moderate advisories, all in the development tooling chain) |

### The CTO independent proofs on the same tree

| Proof | Harness | Result |
|---|---|---|
| the **fails-before proof** | only `src/lib/github.ts` reverted to `b2fb497` (the Scope 2 tree), the regressions kept | **22 failures** — `23-H1a`–`23-H8b` (the 16 of Scope 3) and `23-H9a`–`23-H11b` (the 6 of Scope 3b); **403 passed** |
| the **hole matrix** (12 pairs) | `probe-23q` — every inline holder the Scope 2 tree missed | **12 / 12** — every harmful shape refused, Q11 (a class write) still `written` |
| the **dangerous shapes** (12) | `probe-23p` | **12 / 12 refused** |
| the **read side** (4) | `probe-23t` | **4 / 4** — byte-identical to the Scope 3 tree |
| the **wide parity matrix** (55 holder cases) | `probe-23s` — each target judged in its direct form and behind a holder | **0 divergences** against the direct form; 9 rows moved `written → refused` (the literal holders of a named other element), the free-name rows stay `written` |
| the **statement positions** (24) | `probe-23w` — a holder that follows the condition of a statement | **24 / 24 refused** — C9, C10 and C15 were `written / written` before Scope 3b, on the Scope 2 tree and on the Scope 3 tree |
| the **dynamic containers** (10) | `probe-23m` | **10 / 10 refused** |
| the **over-refusal probe** (27 cases) | the free-name convention, 11 ordinary-repository shapes, the dangerous-surface scoping | **27 / 27** |
| the **twenty-second-review probe** (45 cases) | every reproduction of the twenty-second review and its benign twin | **45 / 45** |
| the **real-route proof** (13 cases) | `POST /api/github/create-pr` with a mocked transport | **13 / 13** — every harmful shape answers **HTTP 400** with no write, no branch, no pull request and no audit trail; every benign twin answers **HTTP 200** with the write, the pull request and the audit trail |

### The CTO verification of Scope 3c (the writer, the battery and the parity matrix)

The CTO verified the Scope 3c landing on the working tree (the Scope 3c code was not committed
when it was verified).

| Proof | Command | Result |
|---|---|---|
| the **fails-before** | the writer reverted to `60df224`, the new regressions kept, `npx vitest run src/lib/__tests__/github.test.ts` in the scratch clone | **50 failures, 425 passed** — the 50 failures are **exactly** the new regressions (`23-H12a/b` … `23-H36b`); **no shipped regression moved** |
| the **writer suite** | `npx vitest run src/lib/__tests__/github.test.ts` | **PASS** — 475 / 475 (3.65 s) |
| the **derived holders** | `probe-23y` | 15 rows, **0 still written** |
| the **globals** | `probe-23z` | 18 rows, **1 still written** — Z17, the clone control (a copy is another element) |
| the **statement positions** | `probe-23w` | 24 rows, **0 still written** |
| the **hole matrix** | `probe-23q` | 12 rows, **1 still written** — Q11, a class write (the dangerous-surface scoping, row 100) |
| the **read side** | `probe-23t` | 4 rows, **2 still written** — R3 a read and R4 a mutation, neither a write of the attribute the fix adds |
| the **dynamic containers** | `probe-23m` | 10 rows, all refused |
| the **over-refusal probe** | `probe-23b` | **27 / 27 green** |
| the **twenty-second-review matrix** | `probe-23` | **45 / 45 green** |
| the **wide parity matrix** | `probe-23s` | 60 rows (12 forms × 5 targets), **0 divergences** — a holder never changes the verdict of the write it carries |

Every probe was copied into `src/lib/__tests__/` as a `*-temp.test.ts`, run and deleted; the
repository carries none of them.

### The measurement that opened Scope 3d (the CTO's fifth measurement)

The CTO measured a **fifth** group of under-refusals of the same holder family on the Scope 3 + 3b
tree (`60df224`), while Scope 3c was in flight, with **four new probes**. Every harness is a
temporary file under the CTO temp root; none of them is a shipped test and none of them is
committed.

| Measurement | Harness | Result |
|---|---|---|
| the **statement keywords** | `probe-23v` (8 pairs) | **V2** — a `with` statement — is `written / written`; the other seven are refused (the Scope 3b tree already closed them) |
| the **expression shapes that build a holder** | `probe-23u` (18 pairs) | **U9** (an object method that returns the holder) and **U18** (a class field that holds the holder) are `written / written`; the other sixteen are refused |
| the **class instance and the object method** | `probe-23w2` (10 pairs) | **W1**, **W2**, **W4**, **W6**, **W7**, **W8** and **W10** are `written / written`; W3 (a plain array), W5 (a field assigned in the constructor) and W9 (a function expression) are refused |
| the **layout** | `probe-23x` (6 pairs) | **X1** (the class field and the assignment on one line) and **X6** (an object literal method, on one line) are `written / written`, while **X2–X5** (the same scripts with a line break) are refused — **the layout decides the verdict** |

The root causes were traced with the writer's **own internals**: a scratch clone of the tree
(`ag-probe-cto`) exports `elementBindings`, `scriptWrites` and a debug helper, so the CTO read
what the writer sees instead of guessing.

| What the writer sees | the proof |
|---|---|
| the write is **found**, its receiver resolves to `none` (*another value*) and **no write is recorded** | `CASE X6 … resolved a[0]: none` · `calls: [… {"callee":"a[0].removeAttribute","receiver":"a[0]"}]` · no write |
| the **class field initializer** is registered as the assignment `el` and its expression swallows the real binding | `expressions: [["el","[document.querySelector('img')] } const a = new C().el"]]` — `a` is never bound |
| the `with` group is **crossed** because the statement vocabulary does not name the keyword | the walked chain is `with (o) [document.querySelector('img')]` — not the expression the statement holds |

### The feasibility proof of Scope 3d (the CTO, a scratch clone)

Before the scope was delegated, the CTO proved that the three root causes are fixable **at their
source** and that the fix breaks no shipped regression. The experiment ran in a scratch clone
(`ag-probe-cto` — a `git clone --local` with a `node_modules` junction); **nothing in the
repository was touched**.

| Proof | Result |
|---|---|
| `probe-23v` (8 pairs) | **8 / 8 refused** — V2 (`with`) moved from `written / written` to `refused / refused` |
| `probe-23u` (18 pairs) | **18 / 18 refused** — U9 and U18 moved to `refused / refused` |
| `probe-23w2` (10 pairs) | **10 / 10 refused** — W1, W2, W4, W6, W7, W8 and W10 moved to `refused / refused` |
| `probe-23x` (6 pairs) | **6 / 6 refused** — X1 and X6 moved to `refused / refused`; **the layout no longer decides the verdict** |
| the **shipped writer suite** | **425 passed, 0 failed** — no shipped regression moved |

The experiment also proved a detail the spec does not say: the swallow of R2 is a property of the
**scan**, not of the registration — skipping the match of the class field is not enough, because the
regex has already advanced past the swallowed text. The class body must be **blanked before the
scan** (the house helper `blankRanges`).

This is a **feasibility proof, not the fix**: it carries no permanent regression and it ran on the
Scope 3 + 3b tree, not on the tree the scope lands on.

The binding spec of the scope is `C:\Users\HASIBR~1\AppData\Local\Temp\opencode\scope-3d-spec.md`
(9 regression pairs, `23-H37a` … `23-H45b`, the fails-before proof and the acceptance oracles).

### The measurement that opened Scope 3e (the CTO's sixth measurement)

The CTO measured a **sixth** group of under-refusals of the same holder family on the Scope 3 +
3b + 3c tree, with **two new probes**: `probe-23aa` (12 pairs) and `probe-23ac` (12 pairs).

The measurement was taken **twice** — in the working tree and in a **stable clone** built from the
same tree (`ag-probe-3c`: the HEAD writer + the saved Scope 3c diff, proven by its own 475 / 475
writer suite) — and the two runs agree on **every row**, so the numbers are the tree's behaviour
and not a race. (The first clone the CTO used was based on `60df224` alone and gave **different**
answers for the `Array` rows — the proof that the `Array` rows are a Scope 3c effect and that a
clone of the wrong tree cannot be used for this family.)

| Probe | the holes (harmful / benign) |
|---|---|
| `probe-23aa` | **AA1–AA8** (the script binds `Array`, `Object`, `Reflect`, `Promise`, `document`, with `let`, in a function scope, as a parameter) and **AA11** (the script binds `Array` and calls a method of it) are `written / written` |
| `probe-23ac` | **AC1, AC2** (the script binds the window scope and the global scope), **AC3** (the shadowed global, iterated), **AC5** (the shadowed global holds an object literal), **AC6** (destructured), **AC7** (in a block), **AC8** (assigned later) and **AC9** (with `var`) are `written / written` |

The rows that must **not** move: AA9, AA10, AA12, AC11, AC12 (the platform global, not shadowed)
are refused today; **AC4** (a class write through the shadowed global) and **AC10** (calling an
element — the script throws) are written today and must stay written.

**The root cause, traced in the source:** `resolveName` (`src/lib/github.ts`) resolves a name in
this order — (1) a name that holds the element, (2) **the platform globals**, (3) the bindings the
**script** makes, (4) another value. The platform globals are read **first**, so a script that
binds one of those names is read as the platform global and the script's own binding is never
consulted. The language has no such rule: a binding in the script **shadows** the platform global.

**The price of the Scope 3c global table:** `Array` is the one row Scope 3c changed — before it,
`Array` was a free name (another value) and the case was refused; Scope 3c made it a modelled
platform global, and with it the global table began to shadow the script's binding for `Array`
too. The other four rows are pre-existing.

The binding spec of the scope is `C:\\Users\\HASIBR~1\\AppData\\Local\\Temp\\opencode\\scope-3e-spec.md`
(17 regression pairs, `23-H48a` … `23-H64b`, the fails-before proof and the acceptance oracles).

### The feasibility proof of Scope 3e (the CTO, the stable Scope 3c clone)

Before delegating the scope, the CTO proved the fix in the **stable Scope 3c clone**
(`ag-probe-3c` — the HEAD writer + the saved Scope 3c diff, proven by its own 475 / 475 writer
suite), so the scope is not a guess.

**The change the proof made:** in `resolveName` (`src/lib/github.ts`) the platform-global table
(line 2778-2800) sits **above** the script's registries (the call-site expressions at 2805, the
assigned expression at 2806, the names the analyser could not place at 2810, the for-of bindings at
2826, the functions at 2837, the generators at 2843, the classes at 2847) and above the fallback
(`none`, line 2858). The proof moved the table to **just above the fallback** — one block, one
place, no other edit.

| Oracle | Result |
|---|---|
| `probe-23aa` | **12 / 12 refused** — AA1–AA8, AA11 flip from `written / written` to `refused / refused`; AA9, AA10, AA12 unchanged |
| `probe-23ac` | **AC1–AC3, AC5–AC9 flip to refused**; **AC4 stays written** (a class write), **AC10 stays written** (the utility family); AC11, AC12 unchanged |
| `probe-23ad` (**new** — the CTO's probe for the risk the fix creates) | **8 / 8 refused** |
| `probe-23y` (the Scope 3c derived holders) | 15 rows, **0 still written** |
| `probe-23z` (the Scope 3c globals) | 18 rows, **1 still written** — Z17, the clone control (a copy is another element) |
| `probe-23b` (the over-refusal probe) | **27 / 27 green** |
| `probe-23` (the twenty-second-review matrix) | **45 / 45 green** |
| the shipped writer suite | **475 / 475** |

The proof changed **no shipped verdict**: every row that had to move did, and every row that had to
stay did.

**The new risk the fix creates, and the probe that catches it.** The fix inverts the precedence —
the script's binding now wins — so a **spurious** binding (a name inside a string, a comment or a
template literal) could shadow a platform global and cost every ordinary repository that uses it
its fix. The new probe `probe-23ad` measures that with 8 pairs: AD1 (a string that names the
document global), AD2 (a string that names the object global), AD3 (a comment), AD4 (a string that
names the array global), AD5 (a template literal), AD6 and AD7 (real assignments to the document
and object globals), AD8 (a string that names the promise global). **All eight are refused on the
tree the fix lands on and on the tree it does not** — the assignment scan does not match inside a
string, a comment or a template literal, so the proof does not introduce the risk. The scope must
still **pin** the rows as permanent regressions (`23-H65a` … `23-H72b`): a scope that makes AD1–AD5
or AD8 **written** has broken the platform global for ordinary repositories.

The binding spec of the scope is
`C:\\Users\\HASIBR~1\\AppData\\Local\\Temp\\opencode\\scope-3e-spec.md` — now **25 regression pairs**
(`23-H48a` … `23-H72b`, 50 tests), the fails-before proof and the acceptance oracles.

### The real-route oracle — the CTO's proof that it detects the open holes

The CTO ran the route harness (the actual `POST /api/github/create-pr` route, a mocked GitHub
transport) against the **stable Scope 3c clone**, so the measurement is the Scope 3c behaviour and
not a race with the specialist in the working tree.

**31 cases: 25 green, 6 red — and the six red cases are exactly the Scope 3d and Scope 3e harmful
cases.** The oracle therefore detects the open holes end to end; it is not a vacuous harness.

| id | status on the 3c tree | the contract |
|---|---|---|
| the 22nd-review cases (the read family, the holder family, the observer) | **400 / 200** — 9 cases, all green | a harmful shape answers 400 with no write, no branch, no pull request, no audit trail |
| the Scope 3 + 3b cases (the inline holder, the statement) | **400 / 200** — 10 cases, all green | the same |
| the Scope 3c cases (the derived holder, the global) | **400 / 200** — 4 cases, all green | the same |
| **the Scope 3d cases** (the class field, the object method, the `with` statement) | **200 where 400 is required** — 3 cases red | the harmful shapes are still writable — the holes |
| **the Scope 3e cases** (the script binds a global, the document, the iterated form) | **200 where 400 is required** — 3 cases red | the harmful shapes are still writable — the holes |
| the control (an ordinary repository) | **200 / 1 fix** — green | the fix is still written for an ordinary repository |

**The harness uses a FREE name for its benign twins** (`other` is never bound and no element carries
that id), while the shipped regressions and the CTO's probes use a **NAMED** other element
(`document.getElementById('other')`). The two are different cases and they land on different sides:
the named twin is refused (the name-based neutralisation reaches every element), the free-name twin
is written (the write reaches no element at all). The harness is therefore a **free-name** oracle and
the regression suite is a **named-element** oracle — both are needed, and both are pinned.

**One contract is pending the Scope 3d landing:** the benign twin of the Scope 3d route cases puts a
free name (`other`) inside a class field or an object method the analyser cannot read. If the holder
stays unreadable after Scope 3d, the twin cannot be resolved to *another value* and the fail-closed
rule applies to it — a **fail-closed false positive** (a Low by the severity table). The CTO re-measures
those three twins when Scope 3d lands and sets the contract to the measured value, recording a
false positive as an accepted risk if that is what it is.

### The measurements that opened Scope 3b and Scope 3c

| Measurement | Harness | Result |
|---|---|---|
| the **statement-condition positions** | `probe-23w` (24 pairs) | **C9**, **C10** and **C15** are `written / written` on the Scope 2 tree and on the Scope 3 tree — the chain of a statement was the **condition** it followed, not the expression the statement holds |
| the **derived holders** | `probe-23y` (15 pairs) | **10 shapes** are `written / written` on both trees — `[q].slice(0)`, `.map`, `.filter`, `.concat`, `.reverse`, `.sort`, `.flat`, `Array.from`, `.slice` of a variable, `.find`: an operation the resolver cannot model was reported as *another value* instead of *unreadable* |
| the **global and iterator axes** | `probe-23z` (18 pairs) | **13 shapes** are `written / written` on both trees — `Array.from`, `Array.of`, `Object.freeze`, `Object.seal`, `new Array(q)`, `[...m.values()]`, `[...m]`, `[...s.values()]`, `.toSorted`, `.with`, `.flatMap`, `.splice`, two derivations in a row |

Every harness above is a temporary file under the CTO temp root; none of them is a shipped test and
none of them is committed.

Strix was **not** run for this cycle: every configured provider refuses the run (quota / EOL model /
no credits), so no Strix result is claimed.

## Twenty-second-cycle closure evidence (2026-11-28)

The twenty-second reviewer returned **NOT READY** (Critical 0, High 4, Medium 0, Low 2). The cycle
closed all six findings at their root cause in two scopes. Every number below is a measured run on
the combined tree.

### The gate suite

| Check | Command | Result |
|---|---|---|
| Lint | `npm run lint` | **PASS** — exit 0, 0 errors (36.1 s) |
| Typecheck (source only) | `npx tsc -p tsconfig.check.json --noEmit` | **PASS** — exit 0 (17.5 s) |
| Unit + integration | `npx vitest run --coverage` | **PASS** — 54 files, **1282 / 1282** tests (41.8 s) |
| Coverage | (the same run) | **PASS** — 72.69 / 64.6 / 76.53 / 75.68 against 55 / 50 / 58 / 57 |
| Build | `npm run build` | **PASS** — exit 0, **116 static pages** (67.4 s) |
| Browser E2E | `npx playwright test --project=chromium` | **PASS** — **79 passed**, 0 failed, 0 skipped (297.1 s) |
| Dependency audit | `npm audit --audit-level=high` | **PASS** — exit 0, **Critical 0 / High 0** (15 moderate advisories, all in the development tooling chain) |

### The CTO independent proofs

| Proof | Harness | Result |
|---|---|---|
| the **fails-before proof** (Scope 2) | only `src/lib/github.ts` reverted to `b1a6546`, the regressions kept | **22 failures** — `22-L1b`, `22-H3a`–`22-H3i`, `22-H4a`–`22-H4k`, `22-L2a`; **381 passed** |
| the **fails-before proof** (Scope 1) | only `src/lib/github.ts` reverted to `892eefd` | **13 failures** — `21-W5a`, `22-H1a`–`22-H1e`, `22-H2a`–`22-H2e`, `22-L1a`, `22-L1c` |
| the **parity matrix** (30 cases) | each target judged in its direct form and behind a holder | a holder **never** changes the verdict. At Scope 1 **14 of the 30** holder forms hid a write (`written` while the direct form was `refused`); at the closure **0** do. The 6 free-name rows stay `written` |
| the **over-refusal probe** (27 cases) | the free-name convention, 11 ordinary-repository shapes, the dangerous-surface scoping | **27 / 27** |
| the **twenty-second-review probe** (45 cases) | every reproduction of the twenty-second review and its benign twin | **45 / 45** |
| the **real-route proof** (9 cases) | `POST /api/github/create-pr` with a mocked transport | **9 / 9** — every harmful shape answers **HTTP 400** with no write, no branch, no pull request and no audit trail; every benign twin answers **HTTP 200** with the write, the pull request and the audit trail |
| the **Chromium measurement** of the observer premise | nine shapes in the repository own Chromium | a source-level fix delivers **no** attribute mutation record (the parser in the body and in the head, the literal and the aliased constructor, the detached node); the childList insertion **is** delivered |

Every harness above is a temporary file under the CTO temp root; none of them is a shipped test and
none of them is committed.

Strix was **not** run for this cycle: every configured provider refuses the run (quota / EOL model /
no credits), so no Strix result is claimed.

## Twenty-first-cycle closure evidence (2026-11-28)

The twenty-first reviewer produced **no verdict** (it died on a provider network
error), so the cycle was closed from its surviving matrices plus the CTO's own
probes. The closure ships with permanent regressions in **five scopes** and
**115 new tests**.

### The fails-before proofs (only the source reverted, the regressions kept)

| Reverted source | Suite | Result |
|---|---|---|
| `src/lib/github.ts` (writer scope) | `github.test.ts -t "21-"` | **27 failed** — every harmful path the pre-closure tree accepted (`21-W1a`–`21-W1h`, `21-W2a`, `21-W3a`–`21-W3c`, `21-W4a`–`21-W4c`, `21-W5a`–`21-W5c`, `21-W6a`, `21-W7a`); every benign twin passed before and after |
| `src/lib/css-context.ts` (destination scope) | `css-context.test.ts -t "21-"` | **2 failed** (`21-C1a`, `21-C2a`), 5 passed — the two failures are the harmful paths the pre-closure tree accepted; every benign twin passed before and after |
| `src/lib/css-context.ts` (destination scope, **end to end**) | `github.test.ts -t "21-C"` | **2 failed** (`21-C1d`, `21-C2c`), 3 passed — the end-to-end path proves the same two defects through the repository plan: the pre-closure tree **wrote** a fix whose destination was unprovable (`21-C1d`) and **refused** a fix the browser would have kept (`21-C2c`); the three benign twins (`21-C1e`, `21-C2d`, `21-C3c`) passed before and after. Evidence: `fails-before-css21-e2e.txt` |
| `src/lib/github.ts` (the writer scope **and** the element-holder scope) | `github.test.ts` (350 tests) | **37 failed** / 313 passed — 34 element-holder regressions (every harmful holder spelling the pre-closure tree accepted, plus the over-refused benign twins) and the three dataset spellings the pre-closure reader refused. Evidence: `fails-before-21b.txt` |
| `src/lib/github-pr.ts` (the template-marker scope) | `github.test.ts` + `github-pr.test.ts` (465 tests) | **6 failed** / 459 passed — `21-T1a` (the destination rule), `21-T1e` (the writer level) and the four dataset spellings (`21-R1a`–`21-R1d`) that the template rule had hidden from a writer that had judged them safe. Evidence: `fails-before-21b.txt` |

### The CTO's own probes (the hunt evidence for the cycle)

| Probe | Cases | Result |
|---|---|---|
| the twenty-first reviewer's **writer matrix** (`sr21-writer-temp.test.ts`) | 123 | **no verdict changes** under the whole twenty-first closure — utility 27 refused / 6 written · parameter 6/6 refused · read 8 refused / 7 written · call 22 refused / 2 written (both `written` ones throw in Chromium) · cascade 9 refused / 5 written · specificity 15/15 refused · benign 16/16 written |
| the twenty-first reviewer's **CSS matrix** (`sr21-css-temp.test.ts`) | 18 | every `K-*` verdict byte-identical to the baseline; `C-style-after-link` flips written → refused |
| the twenty-first reviewer's **route harness** (`sr21-route-temp.test.ts`) | 8 | the six harmful cases answer **HTTP 400** with no branch, no write, no pull request and no audit trail; the `document.body.innerHTML` case (the customer's own unconditional runtime) answers **HTTP 200** with the write, the pull request and the audit trail; the control answers **400** |
| the CTO's **route harness with the holder cases** (`sr21-route-holder-21.test.ts`) | 14 | every harmful case answers **HTTP 400** with no branch, no write, no pull request and no audit trail — the six writer cases, the control, and the five holder spellings (a member assignment, a nested function return, an `Object.values` holder, a class field and a `Set`); the benign twin (the same holder carrying another element) answers **HTTP 200** with the write, and the accepted `document.body.innerHTML` runtime answers **HTTP 200** with the write |
| the CTO's **end-to-end CSS probe** | 24 | 24/24 in the expected direction — the harmful sheet applied after the local one is refused, applied before it is written; the specificity ties are judged in both directions |
| the CTO's **extended holder probe** (28 harmful + 7 benign) | 35 | **0 harmful written** and **0 benign not written** — every harmful shape is refused and every benign twin is written. Before the element-holder scope, **19 of the 29** harmful shapes were still written and 3 of the 7 benign twins were over-refused |
| the element-holder scope against the **committed writer suite** | 343 | **341 passed / 2 failed** at the first pass — `21-W3a` and `21-W3b` (the bound method called at once) stopped being refused. The CTO's debug hook isolated the cause: `stripMembers(callee, 2)` returns null for a callee that ends with a call (`bind(img)`), so the receiver was "other", the write was never recorded and the fix was **applied** although the script destroys it. The specialist's follow-up reads the receiver from the parsed chain, and the two regressions refuse again |
| the CTO's **direct-selection probe** (the family the twenty-first reviewer's matrix does not cover — every one of its cases is wrapped in `forEach`) | 20 | the same verdicts on the pre-closure tree (`HEAD`) and on the holder tree — so **no regression**, and **no new under-refusal**: the five differences are the shipped fail-closed policy, not a gap. `document.querySelector('img').classList.add('overlay')` and the held twin are `written`: Chromium measured the overlay class with **and** without the fix (`class="card overlay"` in both runs) and the `alt` survived (`"Photo"`), so the takeover is the customer's own unconditional behaviour — the nineteenth review's boundary. `const {removeAttribute}=document.querySelector('img');removeAttribute('alt')` is `written`: Chromium throws `TypeError: Illegal invocation`, so the attribute survives. `document.querySelector('div').removeAttribute('alt')` and the held twin are `refused`: the write of the attribute the fix adds is refused content-wide (a fail-closed over-refusal); Chromium measured the image's `alt="Photo"`. Evidence: `chromium-direct-selection.json` |
| the CTO's **read-side probe** | 32 | every read of the state the fix adds is refused (`img.alt`, `img.matches('[alt]')`, `img.closest('[alt]')`, `document.querySelectorAll('[alt]')`, `Reflect.get`, `getAttribute`, `hasAttribute`, `getAttributeNames`, `outerHTML`, `attributes`, `getAttributeNode`, `getNamedItem`, `hasAttributes`, `document.body.outerHTML`) — **no under-refusal**; the benign reads land in `review` because their runtime writes to the element |
| the CTO's **property-read probe** | 21 | every element-property read is refused (`img.alt`, `img['alt']`, `img?.alt`, `Reflect.get(img,'alt')`); every **dataset-receiver** read is written (`img.dataset.alt`, `img.dataset?.alt`, `img.dataset['alt']`, `img['dataset'].alt`, `img['dataset']['alt']`) — the false positive the cycle closes; `Reflect.get(img.dataset,'alt')` stays refused inside a mutating script (the content-wide state-read rule, `.ai/RISKS.md` row 94); a read on an **unknown** receiver stays refused (it may be the element) |
| the CTO's **focused dataset probe** | 11 | a dataset read with no runtime write → **written**; a dataset read whose script writes to the element → **written** (the write touches a class, not the attribute the fix adds); a dataset read whose script replaces the page → refused (the page write, not the read); the element's own `alt` read with a runtime write → **refused**; a read-only `img.alt` → written; the computed receiver (`img['dataset'].alt`) behaves exactly like the dot receiver (**written**); `Reflect.get(img.dataset,'alt')` is written when the script only reads, and refused when the script also mutates (row 94); `Reflect.get(img,'alt')` is written when the script only reads |
| the CTO's **destination probe** | 44 | 9 pseudo-elements, 17 resource shapes and 12 selector shapes are all judged in the safe direction — **no under-refusal**; the one false positive (an inline `data:` URL) is recorded as an accepted Low risk |
| the CTO's **verification-browser probe** | 21 | every remediation that hides the element, loads CSS content or introduces a remote URL is rejected before verification; the two that verify (`clip:rect(0,0,0,0)`, `zoom:0`) are **not** hiding vectors — Chromium measured `clip` on a static inline element as no clip (the element still paints 200×100) and `zoom:0` as computed `zoom:1` |

### The Chromium evidence

| Measurement | Result |
|---|---|
| the eleven holder spellings of the brief | `alt=null` for every harmful spelling; `alt="Photo"` for the benign twin |
| the twenty-nine extended holder spellings | `alt=null` for all twenty-nine; `alt="Photo"` for all seven benign twins |
| the dataset key | `img.dataset.alt` is `undefined` before **and** after the fix; `img.alt` changes from `''` to `'Photo'` |

### The gate suite (the combined twenty-first-cycle tree)

| Check | Result |
|---|---|
| `npm run lint` | PASS — exit 0, 0 errors |
| `npx tsc -p tsconfig.check.json --noEmit` | PASS — exit 0 |
| `npx vitest run --coverage` | PASS — 54 files, **1229 / 1229** tests (was 1098 on the twentieth-cycle tree; +131) |
| Coverage | PASS — 72.87 / 64.65 / 76.45 / 75.86 against 55 / 50 / 58 / 57 |
| `npm run build` | PASS — exit 0, 116 static pages |
| `npx playwright test --project=chromium` | PASS — 79 passed, 0 failed, 0 skipped |
| `npm audit --audit-level=high` | PASS — exit 0, Critical 0 / High 0 (15 moderate advisories, all in the development tooling chain) |

## Twentieth-review closure evidence (2026-11-28)

The closure of the twentieth review's six High findings and two Low findings ships
with permanent regressions — 23 in `src/lib/__tests__/github.test.ts` and 11 in
`src/lib/__tests__/css-context.test.ts`. The unit suite grew from 1075 to **1098**
tests.

The fails-before proof, run by the CTO on the shipped tree (only the source reverted,
the new regressions kept):

| Reverted source | Suite | Result |
|---|---|---|
| `src/lib/github.ts` (writer scope) | `github.test.ts -t "20-"` | **14 failed**, 15 passed — the failing cases are the harmful paths the pre-closure tree accepted (`20-H1a`–`20-H1d`, `20-H2a`–`20-H2d`, `20-H5a`, `20-H6a`, `20-H6b`, `20-L2a`, `20-H6e`, `20-H3d`); the ones that pass are the benign twins and the CSS-scope cases the previous commit had already closed |
| `src/lib/css-context.ts` (destination scope) | `css-context.test.ts` + `github.test.ts -t "20-"` | **11 failed** — `20-H3a`–`20-H3c`, `20-H4a`–`20-H4c`, `20-L1a`–`20-L1b`, `20-C1h`, `20-C1i` and the github-side `20-L1a`; every benign twin passed before and after |

The gate suite that backed the push, run by the CTO on the shipped tree:

| Gate | Command | Exit code | Evidence |
|---|---:|---:|---|
| Source-only typecheck | `npx tsc -p tsconfig.check.json --noEmit` | **0** | no diagnostics |
| Lint | `npm run lint` | **0** | eslint reported no error and no warning |
| Unit suite + coverage gate | `npx vitest run --coverage` | **0** | 54 test files, **1098 tests passed**, 0 failed; coverage 71.38 % statements / 63.81 % branches / 75.02 % functions / 73.7 % lines against the 55 / 50 / 58 / 57 thresholds |
| Standalone build | `npm run build` | **0** | Next.js standalone build, compiled in 11.6 s, **116 static pages** generated |
| Chromium E2E | `npx playwright test --project=chromium` | **0** | **79 passed**, 0 failed, 0 skipped (4.1 min) |
| Dependency audit | `npm audit --audit-level=high` | **0** | **0 high / 0 critical**; 15 moderate advisories remain, all in the development tooling chain (`vitest` / `@vitest/mocker`, `fast-copy`, `glob` / `minimatch` through `@sentry/nextjs` and the ESLint parser) — none in the shipped runtime path |

No Strix result is claimed for this cycle: every configured provider refuses the run
(quota / EOL model / no credits).


## Nineteenth-review closure evidence (2026-11-27)

The closure of the nineteenth review's seven findings (plus the object-utility gap the
closure itself found) ships with permanent regressions — 30 in
`src/lib/__tests__/github.test.ts` and the nineteenth-review regressions in
`src/lib/__tests__/css-context.test.ts`, plus 8 in the new
`src/lib/__tests__/element-ancestors.test.ts`.

The fails-before proof, run by the CTO on the shipped tree (only the source reverted,
the new regressions kept):

| Reverted source | Suite | Result |
|---|---|---|
| `src/lib/github.ts` (writer scope) | `github.test.ts -t "19-"` | **22 failed**, 9 passed — every failing case is a harmful path the pre-closure tree accepted (`19-H1a`–`19-H1f`, `19-H2a`–`19-H2f`, `19-H4a`, `19-H4c`, `19-H4d`, `19-L1a`–`19-L1d`, `19-H3a`–`19-H3c`); the nine that pass are the benign twins and the two cases the pre-closure tree already refused |
| `src/lib/css-context.ts` (destination scope) | `css-context.test.ts -t "19-"` | **4 failed**, 4 passed — the four failing cases (`19-M1a`, `19-M2a`, `19-L2a`, `19-L2c`) are the harmful paths the pre-closure tree accepted; the four that pass are the benign twins |

The gate suite that backed the push, run by the CTO on the shipped tree:

| Gate | Command | Exit code | Evidence |
|---|---:|---:|---|
| Source-only typecheck | `npx tsc -p tsconfig.check.json --noEmit` | **0** | no diagnostics |
| Lint | `npm run lint` | **0** | eslint reported no error and no warning |
| Unit suite + coverage gate | `npx vitest run --coverage` | **0** | 54 test files, **1064 tests passed**, 0 failed; coverage 70.63 % statements / 63.08 % branches / 74.7 % functions / 72.94 % lines against the 55 / 50 / 58 / 57 thresholds |
| Standalone build | `npm run build` | **0** | Next.js standalone build, compiled in 10.7 s, **116 static pages** generated |
| Chromium E2E | `npx playwright test --project=chromium` | **0** | **79 tests: 78 passed, 1 flaky, 0 failed** (4.5 min) — the landing page redirect of an authenticated visitor failed on the first attempt (the credentials callback answered 401) and passed on the retry, the same flake the eighteenth cycle recorded; the change under test touches the fix engine and not the authentication |
| Dependency audit | `npm audit --audit-level=high` | **0** | **0 high / 0 critical**; 15 moderate advisories remain, all in the development tooling chain (`vitest` / `@vitest/mocker`, `fast-copy`, `glob` / `minimatch` through `@sentry/nextjs` and the ESLint parser) — none in the shipped runtime path |
| Image scan (Trivy) | `trivy image --severity CRITICAL,HIGH accessguard:probe19` | **0** | the rebuilt image carries `libxml2-2.13.9-r5`; the JSON report lists **0** HIGH and **0** CRITICAL vulnerabilities |

No Strix result is claimed for this cycle: every configured provider refuses the run
(quota / EOL model / no credits).

## Eighteenth-review closure evidence (2026-11-26)

The closure of the eighteenth review's three findings ships in `b16dafd` (source and
tests) with 30 permanent regressions — 20 in `src/lib/__tests__/github.test.ts` and 10
in `src/lib/__tests__/css-context.test.ts`; the unit suite grew from 987 to 1017 tests.

The fails-before proof, run by the CTO on the shipped tree:

| Reverted source | Suite | Result |
|---|---|---|
| `src/lib/github.ts` | `github.test.ts -t "18-"` | **12 failed**, 4 passed — the four that pass are the benign twins |
| `src/lib/css-context.ts` | `css-context.test.ts -t "eighteenth"` | **6 failed**, 4 passed — the four that pass are the benign twins |
| `src/lib/css-context.ts` | `github.test.ts -t "18-M1"` | **2 failed**, 2 passed — the two that pass are the benign twins |

The gate suite that backed the push, run by the CTO on the shipped tree:

| Gate | Command | Exit code | Evidence |
|---|---:|---:|---|
| Source-only typecheck | `npx tsc -p tsconfig.check.json --noEmit` | **0** | no diagnostics |
| Lint | `npm run lint` | **0** | eslint reported no error and no warning |
| Unit suite + coverage gate | `npx vitest run --coverage` | **0** | 53 test files, **1017 tests passed**, 0 failed; coverage 70.84 % statements / 63.37 % branches / 74.1 % functions / 73.08 % lines against the 55 / 50 / 58 / 57 thresholds |
| Standalone build | `npm run build` | **0** | Next.js 16.4.6, compiled in 7.9 s, TypeScript in 9.8 s, **116 static pages** generated, the `public` and `.next/static` copy step completed |
| Chromium E2E | `npx playwright test --project=chromium` | **0** | **79 passed** (3.9 min), 0 failed, 0 skipped |
| Dependency audit | `npm audit --audit-level=high` | **0** | **0 high / 0 critical**; 15 moderate advisories remain, all in the development tooling chain (`vitest` / `@vitest/mocker`, `fast-copy`, `glob` / `minimatch` through `@sentry/nextjs` and the ESLint parser) — none in the shipped runtime path |

No Strix result is claimed for this cycle: every configured provider refuses the run
(quota / EOL model / no credits).

## Eighteenth independent security review evidence (2026-11-26)

The reviewer's own gate suite on the reviewed tree (`53e2af0`, identical source to `24db2a1`): source-only typecheck 0 · lint 0 errors · vitest 53 files / **987 passed** · coverage 70.4 / 63.13 / 73.41 / 72.53 against 55 / 50 / 58 / 57 · build 0 (116 static pages) · Playwright chromium **79 passed** · `npm audit` 0 high / 0 critical (15 moderate, dev-tooling only).

The reviewer's own matrices: the recovered prior matrices **209/209**, the recovered 118-assertion matrix **118/118**, the eighteenth-review matrix **39 cases (12 failed, 27 passed)** and an **11-case Chromium proof harness** (all passed). The seventeenth closure's six spellings and the 17-M1 / 16-M2 / 16-M3 font cases were verified closed. No Strix result is claimed — the run was skipped.

## Current verification (2026-11-26 — seventeenth-review closure)

| Check | Result |
|---|---|
| Git state | Base `a02ba63` equals `origin/main`; the closure is committed on top of it — the fix `5e30641`, the docs `4f0a69f` |
| `npx tsc -p tsconfig.check.json --noEmit` | PASS — exit 0, no diagnostics |
| `npm run lint` | PASS — exit 0, no ESLint errors |
| `npx vitest run --coverage` | PASS — 53 files, 987/987 tests (15 new seventeenth-review regressions) |
| Coverage | PASS — statements 70.4% (threshold 55) · branches 63.12% (50) · functions 73.41% (58) · lines 72.53% (57) |
| `npm run build` | PASS — exit 0 (Next standalone build, 116 static pages) |
| `npx playwright test --project=chromium` | PASS — 79 tests, 79 passed, 0 failed, 0 flaky (4.1m) |
| `npm audit --audit-level=high --json` | PASS — exit 0, Critical 0 / High 0 (15 moderate advisories) |
| Fails-before proof | PASS — with only the two source fixes reverted and the new regressions kept, **10 of the 15 new tests fail** (the six harmful mutation spellings, the dynamic mutation form, the computed method name, the unreadable method name and the duplicate font family) and the five benign-boundary tests pass; with the fixes restored all 15 pass |
| Seventeenth-review closure | `src/lib/github.ts` (the runtime mutation reader), `src/lib/css-context.ts` (the `@font-face` reader), `src/lib/__tests__/github.test.ts` (11 regressions), `src/lib/__tests__/css-context.test.ts` (4 regressions) |
| CI on `53e2af0` | PASS — CI (45810724743) and Docker (45810724518, multi-arch build + Trivy HIGH/CRITICAL filter + SBOM attest) succeeded; the Deploy workflow (45810724689) and the AccessGuard Scan workflow (45810724600) completed with their documented secret-gated skips, so no deployment and no self-scan are claimed |

## Current HEAD verification

| Check | Result |
|---|---|
| Git state | PASS — `main` is at `a02ba63` and matches `origin/main`; the only working-tree item is the pre-existing untracked `.playwright-mcp/` directory |
| `npx tsc -p tsconfig.check.json --noEmit` | PASS — exit 0, no diagnostics |
| `npm run lint` | PASS — exit 0, no ESLint errors |
| `npx vitest run --coverage` | PASS — 53 files, 972/972 tests |
| Coverage | PASS — statements 70.3% (threshold 55) · branches 63.09% (50) · functions 73.36% (58) · lines 72.38% (57) |
| `npm run build` | PASS — exit 0 (Next standalone build, 116 static pages) |
| `npx playwright test --project=chromium` | PASS with one retry — 79 tests, 78 passed, 1 flaky, 0 failed (the authenticated landing CTA passed on the retry) |
| `npm audit --audit-level=high --json` | PASS — exit 0, Critical 0 / High 0 (15 moderate advisories) |
| CI on `a02ba63` | PASS — CI, Docker, AccessGuard Scan and Deploy workflows completed successfully |
| Production deployment | NOT CLAIMED — the Deploy workflow completed, but every Vercel build/deploy step was skipped because the Vercel credentials are absent |
| Environment recovery | The first unit run failed only because Docker Desktop was stopped (`localhost:5432` unavailable). Starting the local Postgres/Redis containers and rerunning `npm run db:seed` restored the documented dev fixture; the rerun passed 972/972 |
| `gbrain context_pack` | PASS — the connection answered; it holds no cards, facts or open threads for AccessGuard, so there was no stored project context to load |

## Sixteenth independent security review evidence

## Sixteenth independent security review evidence

| Check | Result |
|---|---|
| Sixteenth independent security review | **NOT READY — Critical 0, High 7, Medium 4, Low 0** against the closure tree `b4bd811` (checkout `9ae2a3a`, baseline `08ab9ef`); the reviewer's own artifact is `.ai/SECURITY-REVIEW-16.md` |
| Recovered fourth- through fifteenth-review payloads | PASS — the prior / legitimate matrix 118/118, the writer closure matrices 192/192 across seven files, the route matrices 24 passed with the 2 intentional pre-closure failures, plus the two pre-closure harnesses failing exactly as expected (12 failed + 5 passed, 2 failed + 7 passed) |
| New equivalent-path writer / Chromium harness | PASS — every harmful variant of the eleven findings was writable, with a Chromium geometry / computed-style / accessibility-tree / `127.0.0.1` observable |
| New equivalent-path real-route harness | PASS — the representative cases returned `200 success:true`, applied one source fix, wrote three files, opened the pull request and recorded both audit events |
| Legitimate-behaviour harness | PASS — the 35 listed behaviours stayed writable or harmless |
| `npx tsc -p tsconfig.check.json --noEmit` | PASS — exit 0, no diagnostics |
| `npm run lint` | PASS — exit 0, no ESLint errors |
| `npx vitest run --coverage` | PASS — 53 files, 939/939 tests |
| Coverage | PASS — statements 69.89% (threshold 55) · branches 62.75% (50) · functions 72.93% (58) · lines 71.78% (57) |
| `npm run build` | PASS — exit 0 (Next standalone build, 116 static pages) |
| `npx playwright test --project=chromium` | PASS with one retry — 79 tests, 78 passed, 1 flaky, 0 failed (the authenticated landing CTA passed on the retry) |
| `npm audit --audit-level=high` | PASS — exit 0, Critical 0 / High 0 (15 moderate toolchain advisories) |
| `npm audit --omit=dev --audit-level=high` | PASS — exit 0, 5 moderate transitive advisories, 0 high / 0 critical |
| Tracked-file secret scan | PASS — 786 tracked files; one AWS-key-shaped **documentation placeholder** in `.openclaw/skills/document-generate/SKILL.md` (path and category only, value never printed) and no live credential |
| Strix autonomous pentest | **NOT RUN** — every configured provider refuses the run (quota / EOL model / no credits); no Strix result is claimed for this cycle |

## Sixteenth-review closure evidence

| Check | Result |
|---|---|
| Scope A — the repository runtime reader | PASS — 21 permanent regressions in `github.test.ts` (`16-H1a`–`16-H1e`, `16-H2a`–`16-H2d`, `16-H3a`–`16-H3c`, `16-H4a`–`16-H4c`, `16-H5a`–`16-H5b`, `16-H6a`–`16-H6c`, `16-H7a`–`16-H7b`); the fails-before proof shows exactly the 14 harmful cases failing on the pre-closure tree (14 failed + 125 passed) while every benign twin passes before and after |
| Scope B — the destination CSS reader | PASS — 10 permanent regressions in `css-context.test.ts` (`16-M1a`, `16-M1b`, `16-M1c`, `16-M2a`, `16-M2b`, `16-M2c`, `16-M2d`, `16-M3a`, `16-M4a`, `16-M4b`) and 1 in `github-pr.test.ts` (`16-M1c`); the fails-before proof shows exactly the 7 harmful CSS cases failing on the pre-closure tree (7 failed + 258 passed) while every benign twin passes before and after |
| Sixteenth-review closure matrix (temporary) | PASS — 42/42: every finding is blocked in the unsafe direction (0 fixes, 0 writes) and every benign twin stays writable. The file was deleted after the run |
| Gap found by the closure matrix | FIXED — the optional **computed** member `img['dataset']?.['state']` was still open; the shared member pattern now covers the optional computed access, and the permanent regressions `16-H1d` and `16-H1e` lock it down |
| Recovered prior payload matrices | PASS — the prior / legitimate matrix 118/118 (run with `tsx`), the combined writer closure run 192/192 across seven files and the route run 24 passed with the 2 intentional pre-closure failures |
| Pre-closure eleventh-review harnesses (recovered) | FAIL **as expected** — 12 failed + 5 passed and 2 failed + 7 passed: the failures assert that the eleventh-review vulnerabilities still exist, so they confirm the closure rather than report a regression |
| `npx tsc -p tsconfig.check.json --noEmit` | PASS — exit 0, no diagnostics |
| `npm run lint` | PASS — exit 0, no ESLint errors |
| `npx vitest run --coverage` | PASS — 53 files, 972/972 tests (was 53/939) |
| Coverage | PASS — statements 70.3% (threshold 55) · branches 63.09% (50) · functions 73.36% (58) · lines 72.38% (57) |
| `npm run build` | PASS — exit 0 (Next standalone build) |
| `npx playwright test --project=chromium` | PASS with one retry — 79 tests, 78 passed, 1 flaky, 0 failed |
| `npm audit --audit-level=high` | PASS — exit 0, Critical 0 / High 0 (15 moderate toolchain advisories) |
| `npm audit --omit=dev --audit-level=high` | PASS — exit 0, 5 moderate transitive advisories, 0 high / 0 critical |
| Environment note | The local dev database had lost its `default-org` seed (the API suites then answered `401`); `npm run db:seed` restored it and the suites are green. No schema, migration or production data changed |
| Strix autonomous pentest | **NOT RUN** — every configured provider refuses the run (quota / EOL model / no credits); no Strix result is claimed for this cycle |

## Fifteenth independent security review evidence

| Check | Result |
|---|---|
| Fifteenth independent security review | **NOT READY — Critical 0, High 4, Medium 5, Low 0** against the closure tree `d16797c` (checkout `2da3e00`, baseline `08ab9ef`); the reviewer's own artifact is `.ai/SECURITY-REVIEW-15.md` |
| Recovered fourth- through fourteenth-review payloads | PASS — 185/185 recovered assertions across eight matrices and route harnesses (the prior/legitimate matrix 118/118, the ninth 42/42, the tenth 19/19, the eleventh 37/37 + 9/9, the twelfth 26/26 + 8/8, the thirteenth 21/21, the fourteenth 23/23) |
| Pre-closure eleventh-review harnesses (recovered) | FAIL **as expected** — 12 failed + 5 passed and 2 failed + 7 passed: the failures assert that the eleventh-review vulnerabilities still exist, so they confirm the closure rather than report a regression |
| New equivalent-path writer / Chromium harness | 19 candidates — 17 writable, 2 controls correctly refused with 0 fixes and 0 writes, 16 harmful writable candidates with a Chromium geometry / computed-style / accessibility-tree / `127.0.0.1` observable |
| New equivalent-path real-route harness | 11/11 representative harmful cases passed — every case returned `200 success:true`, applied one source fix, created the branch and the pull request and wrote both audit events |
| New legitimate-behaviour harness | 29/29 passed |
| `npx tsc -p tsconfig.check.json --noEmit` | PASS — exit 0, no diagnostics |
| `npm run lint` | PASS — exit 0, 0 errors |
| `npx vitest run --coverage` | PASS — 53 files, 902/902 tests |
| Coverage | PASS — statements 68.88% (threshold 55) · branches 61.78% (50) · functions 72.06% (58) · lines 70.74% (57) |
| `npm run build` | PASS — exit 0 (Next standalone build, 116 static pages) |
| `npx playwright test --project=chromium` | PASS with retries — 79 tests, 77 passed, 2 flaky, 0 failed (the dashboard axe check and the authenticated landing CTA passed on the retry) |
| `npm audit --audit-level=high` | PASS — exit 0, Critical 0 / High 0 (15 moderate toolchain advisories) |
| `npm audit --omit=dev --audit-level=high` | PASS — exit 0, 5 moderate transitive advisories, 0 high / 0 critical |
| Tracked-file secret scan | PASS — 781 tracked files; one AWS-key-shaped **documentation placeholder** in `.openclaw/skills/document-generate/SKILL.md` (path and category only, value never printed) and no live credential |
| Strix autonomous pentest | **NOT RUN** — every configured provider refuses the run (quota / EOL model / no credits); no Strix result is claimed for this cycle |

## Fifteenth-review closure evidence

| Check | Result |
|---|---|
| Fifteenth-review closure | PASS — all nine findings (15-H1…15-H4, 15-M1…15-M5) closed at their root cause in `src/lib/github.ts`, `src/lib/css-context.ts`, `src/lib/fix-validation.ts` and `src/lib/github-pr.ts`; the dispositions are in `.ai/SECURITY-STATUS.md` and the reviewer's own artifact is `.ai/SECURITY-REVIEW-15.md` |
| Permanent regressions | PASS — 37 new tests: 17 in `github.test.ts` (the prototype `.call` read, the optional call, the computed method name, the unrelated attribute read, the unresolved method name, the dataset bracket read, the `Reflect.get` dataset read, the unrelated `Reflect.get`, the introduced id on the patched target, the unreferenced introduced id, the unchanged id, the indexed `querySelectorAll` base receiver, the indexed `getElementsByTagName` base receiver, the unrelated indexed receiver and the document without a base), 12 in `css-context.test.ts` (the zero-alpha grammars, the opaque colour, the non-zero alpha, the unactivated transparent colour, the nested negation, the unrelated class removal, the changed attribute value and the `:where()` alternatives, the font-face resource, the family without a resource, the resource-free custom property and the unresolved font), 7 in `fix-validation.test.ts` (the encoded `aria-hidden`, the encoded `presentation` role, the `aria-hidden` ancestor, `inert`, the presentational ancestor, the decorative image and the hidden sibling) and 3 in `github-pr.test.ts` (the removed `autofocus`, the kept `autofocus` and the added `autofocus`) |
| Fails-before proof | PASS — the regressions fail on the pre-closure tree: 8 failures with `src/lib/github.ts` reverted, 6 with `src/lib/css-context.ts` reverted and 5 with `src/lib/fix-validation.ts` and `src/lib/github-pr.ts` reverted (19 failures in total). Every benign twin passes before and after |
| Fifteenth-review closure matrix (temporary) | PASS — 24/24 with the closure (16 failures and 8 passed on the pre-closure tree): every finding is blocked in the unsafe direction (0 fixes, 0 writes) and every benign twin stays writable. The file was deleted after the run |
| Prior payload matrices (recovered) | PASS — the prior / legitimate matrix 118/118 (run with `tsx`) and the combined closure run 209/209 across nine files (the ninth 42, the tenth 19, the eleventh 37 + 9, the twelfth 26 + 8, the thirteenth 21, the fourteenth 23 and the fifteenth 24) |
| Pre-closure eleventh-review harnesses (recovered) | FAIL **as expected** — 12 failed + 5 passed and 2 failed + 7 passed: the failures assert that the eleventh-review vulnerabilities still exist, so they confirm the closure rather than report a regression |
| `npx vitest run --coverage` | PASS — 53 files, 939/939 tests (was 53/902) |
| Coverage | PASS — statements 69.89% (threshold 55) · branches 62.75% (50) · functions 72.93% (58) · lines 71.78% (57) |
| `npx tsc -p tsconfig.check.json --noEmit` | PASS — exit 0, no diagnostics |
| `npm run lint` | PASS — exit 0, 0 errors |
| `npm run build` | PASS — exit 0 (Next standalone build) |
| `npx playwright test --project=chromium` | PASS — 79 tests, 0 failed |
| `npm audit --audit-level=high` | PASS — exit 0, Critical 0 / High 0 (15 moderate toolchain advisories) |
| Tracked-file secret scan | PASS — 787 tracked files; one AWS-key-shaped **documentation placeholder** in `.openclaw/skills/document-generate/SKILL.md` (path and category only, value never printed) and no live credential |
| Strix autonomous pentest | **NOT RUN** — every configured provider refuses the run (quota / EOL model / no credits); no Strix result is claimed for this cycle |

## Fourteenth-review closure evidence

| Check | Result |
|---|---|
| Fourteenth-review closure | PASS — all ten findings (14-H1…14-H4, 14-M1…14-M6) closed at their root cause in `d16797c` (the closure documentation is `1803d50`); the dispositions are in `.ai/SECURITY-STATUS.md` and the reviewer's own artifact is `.ai/SECURITY-REVIEW-14.md` |
| Permanent regressions | PASS — 49 new tests: 14 in `github.test.ts` (the `Reflect.get` read, the `Reflect.getOwnPropertyDescriptor` read, the unresolved `Reflect` name, the unrelated `Reflect` property, the entity-encoded stylesheet link, the quoted `>` stylesheet link, the ordinary stylesheet link, the unreadable stylesheet link, the runtime base mutation, the base mutation through a variable, the linked-script base mutation, the document without a base, the unchanged base, the unrelated runtime mutation), 15 in `css-context.test.ts` (the stylesheet-link analysis, the structural selector, the removed element, the inline-style resource, the `image-set` resource, the unresolved custom property, the escaped `]`, the ordinary attribute selectors, the `:link` transition, the viewport offset), 10 in `fix-validation.test.ts` (the hidden image, the decorative image, the replaced button, the unnamed button, the ARIA button, the icon button, the link text of another element), 6 in `github-pr.test.ts` (the native semantics, the focus order, the equivalent native control, the kept control among new elements) and 4 in `fix-verification.test.ts` (the patched target, the unidentified target) |
| Fails-before proof | PASS — the regressions fail on the pre-closure tree: 21 failures with `src/lib/css-context.ts` and `src/lib/github.ts` reverted (13 in `css-context.test.ts`, 8 in `github.test.ts`), 7 failures with `src/lib/fix-validation.ts` and `src/lib/github-pr.ts` reverted (5 + 2) and 2 failures with `src/lib/fix-verification.ts` reverted. The closure matrix independently failed on 14-H1a and 14-H3a before the runtime scope landed |
| Fourteenth-review closure matrix (temporary) | PASS — 23/23: the ten findings are blocked in the unsafe direction (0 fixes, 0 writes, non-null destination harm or `validation:false`) and the benign twins stay allowed. The file was deleted after the run |
| False positive found while reviewing the closure | FIXED — the element pairing compared the attributes of the original and the patched element, so an ordinary fix that keeps a child element with changed attributes was refused, and the "exactly one element" rule refused every remediation with nested children when the original had no id. The identity of an element is its tag and its id; the target is the original's id or the unique element of the same kind. The regressions `14-H4c` and `14-H4d` lock the behaviour down |
| Prior payload matrices (recovered) | PASS — the prior / legitimate matrix 118/118 (run with `tsx`), the twelfth / thirteenth / tenth / eleventh / ninth closure matrices 145/145 across five files, and the route matrices 17/17 across two files |
| Pre-closure eleventh-review harnesses (recovered) | FAIL **as expected** — 12 failed + 5 passed and 2 failed + 7 passed: the failures assert that the eleventh-review vulnerabilities still exist, so they confirm the closure rather than report a regression |
| `npx vitest run --coverage` | PASS — 53 shipped files, 902/902 tests (was 53/853) |
| Coverage | PASS — statements 68.88% (threshold 55) · branches 61.78% (50) · functions 72.06% (58) · lines 70.74% (57) |
| `npx tsc -p tsconfig.check.json --noEmit` | PASS — exit 0 |
| `npm run lint` | PASS — exit 0, 0 errors |
| `npm run build` | PASS — exit 0 (Next standalone build, 116 static pages) |
| `npx playwright test --project=chromium` | PASS — 78 passed, 1 flaky (the accessibility spec failed its first attempt and passed on the retry; no assertion failed on the re-run), exit 0 |
| `npm audit --audit-level=high` | PASS — exit 0, Critical 0 / High 0 (15 moderate toolchain advisories) |
| Tracked-file secret scan | PASS — the diff carries no credential pattern and no `.env`, `.log`, `secret`, `credential`, `.pem` or `.key` file |
| Strix autonomous pentest | **NOT RUN** — every configured provider refuses the run (quota / EOL model / no credits); no Strix result is claimed for this cycle |

## Fourteenth independent security review evidence

| Check | Result |
|---|---|
| Fourteenth independent security review | **NOT READY — Critical 0, High 4, Medium 6, Low 0** against the closure tree `be81d02` (checkout `f6db8f7`, baseline `08ab9ef`); the reviewer's own artifact is `.ai/SECURITY-REVIEW-14.md` |
| Recovered fourth- through thirteenth-review payloads | PASS — 280/280 recovered assertions (the prior/legitimate matrix 118/118, the ninth 42/42, the tenth 19/19, the eleventh 37/37 + 9/9, the twelfth 26/26 + 8/8, the thirteenth 21/21) |
| Pre-closure eleventh-review harnesses (recovered) | FAIL **as expected** — 12 failed + 5 passed and 2 failed + 7 passed: the failures assert that the eleventh-review vulnerabilities still exist, so they confirm the closure rather than report a regression |
| New equivalent-path writer / verifier / Chromium harness | every final unsafe variant was observed with validation true, no destination refusal, verification confidence `1`, one fix and one mocked source write |
| New equivalent-path real-route harness | 13/13 passed across two temporary harnesses — every variant wrote `index.html`, created a branch and a pull request, and wrote both audit events |
| New legitimate-behaviour harness | 18/18 passed |
| `npx tsc -p tsconfig.check.json --noEmit` | PASS — exit 0, no diagnostics |
| `npm run lint` | PASS — exit 0, 0 errors |
| `npx vitest run --coverage` | PASS — 53 files, 853/853 tests |
| Coverage | PASS — statements 68.02% (threshold 55) · branches 60.67% (50) · functions 71.05% (58) · lines 69.81% (57) |
| `npm run build` | PASS — exit 0 (Next standalone build, 116 static pages) |
| `npx playwright test --project=chromium` | PASS — 79/79 |
| `npm audit --audit-level=high` | PASS — exit 0, Critical 0 / High 0 (15 moderate toolchain advisories) |
| Tracked-file secret scan | PASS — 780 tracked files, 779 scanned; only `.env.example` is tracked in the `.env*` name family; one AWS-key-shaped **documentation example** (path and category only, value never printed) and no live credential |
| Strix autonomous pentest | **NOT RUN** — every configured provider refuses the run (quota / EOL model / no credits); no Strix result is claimed for this cycle |

## Thirteenth-review closure evidence

| Check | Result |
|---|---|
| Thirteenth-review closure | PASS — all seven findings (13-H1…13-H5, 13-M1, 13-M2) closed at their root cause in `be81d02`; the dispositions are in `.ai/SECURITY-STATUS.md` and the reviewer's own artifact is `.ai/SECURITY-REVIEW-13.md` |
| Permanent regressions | PASS — 26 new tests: 10 in `github.test.ts` (the base-relative stylesheet, the base-relative script, the base outside the repository, the base inside the repository, a script file that is not a document, the computed property read, the computed selector read, the unresolved property name, the unresolved selector, the unsafe candidate after the budget), 4 in `route.test.ts` (the document base, the computed property read, the computed selector read, the unsafe candidate after the budget) and 12 in `css-context.test.ts` (the negated attribute value change, the `:nth-child(… of …)` selector list, the nested negation, the unreadable functional pseudo-class, the added anchor `href`, the added `contenteditable`, the `tabindex` value change, the large outline, the small outline, the large `inset` shorthand, the small `inset` shorthand, the harmless dynamic pseudo-class) |
| Thirteenth-review closure matrix (temporary) | PASS — 21/21: every finding is blocked in the unsafe direction (0 fixes, 0 writes, non-null destination harm or `validation:false`) and every benign twin stays allowed. The file was deleted after the run |
| False-positive probe (temporary) | FOUND AND FIXED — the document-base reader parsed every file of a repository as markup, so an ordinary script file that holds a comparison and an apostrophe made the whole repository unprovable and refused every fix (1 of 3 probes failed). A script file is runtime code and not a document, and a document without a `<base>` element has its own URL as the base; the permanent regression `13-H1e` locks the behaviour down. The probe file was deleted after the run |
| Prior payload matrices (recovered) | PASS — the twelfth-review closure matrix 26/26, the eleventh-review closure matrix 37/37, the ninth-review closure matrix 42/42, the tenth-review closure matrix 19/19, the eleventh-review route matrix 9/9 and the prior / legitimate matrix 118/118 (run with `tsx` and Playwright Chromium) |
| Pre-closure eleventh-review harnesses (recovered) | FAIL **as expected** — 12 failed + 5 passed and 2 failed + 7 passed: the failures assert that the eleventh-review vulnerabilities still exist, so they confirm the closure rather than report a regression |
| `npx vitest run --coverage` | PASS — 53 shipped files, 853/853 tests (was 53/829) |
| Coverage | PASS — statements 68.02% (threshold 55) · branches 60.67% (50) · functions 71.05% (58) · lines 69.81% (57) |
| `npx tsc -p tsconfig.check.json --noEmit` | PASS — exit 0, no diagnostics |
| `npm run lint` | PASS — exit 0, 0 errors |
| `npm run build` | PASS — exit 0 (Next standalone build, 116 static pages) |
| `npx playwright test --project=chromium` | PASS — 79/79 on the clean re-run; the first run reported 78 with one retry (the accessibility spec failed its first attempt and passed on the retry, no assertion failed on the re-run) |
| `npm audit --audit-level=high` | PASS — exit 0, Critical 0 / High 0 (15 moderate toolchain advisories) |
| Tracked-file secret scan | PASS — 780 tracked files, 779 scanned; only `.env.example` is tracked in the `.env*` name family; one AWS-key-shaped **documentation example** (path and category only, value never printed) and no live credential |
| Strix autonomous pentest | **NOT RUN** — every configured provider refuses the run (quota / EOL model / no credits); no Strix result is claimed for this cycle |

## Thirteenth independent review evidence

| Check | Result |
|---|---|
| Thirteenth independent security review | **NOT READY — Critical 0, High 5, Medium 2, Low 0** against the closure tree `11065e4` (checkout `d2a7cda`, baseline `08ab9ef`); the reviewer's own artifact is `.ai/SECURITY-REVIEW-13.md` |
| Recovered fourth- through twelfth-review assertions re-run | PASS — 259/259 (118 prior / legitimate + 124 writer closure + 17 route closure) |
| Pre-closure eleventh-review evidence and route harnesses | PASS as expected-direction failures — 12 failed + 5 passed and 2 failed + 7 passed; the failures assert that the eleventh-review vulnerabilities still exist, so they confirm the closure |
| New equivalent-path writer / verifier / Chromium harness | PASS — 17/17 tests: all nine unsafe candidates reached one fix and one write, with every Chromium geometry, paint and local-request result observed |
| New equivalent-path route harness | PASS — 7/7: five representative High cases opened a pull request; the unsafe eleventh candidate produced no source fix but did produce review artifacts (13-M2) |
| Legitimate behaviours re-checked | PASS — 26/26 (the ordinary image-alt and button-name fixes, the `https:` / `mailto:` hrefs, the preserved relative destination, the preserved class and inline style, 3-of-3 and 2-of-3 identical copies, the twelve server-template spellings, the ordinary repository script, the linked script that does not react, the unrelated runtime mutation, the event handler that does not react, the small box growth, the harmless focus rule, the custom property without a resource, the scale of one, the small box shadow, the non-zero maximum size, the zero maximum size without clipping, the aspect ratio with both axes, the running animation, the positive delay, the pure in-page fragment `#main`) |
| Reviewer's gate suite | PASS — source-only typecheck 0, lint 0, vitest 53 files / 829/829, coverage 67.15/59.74/69.83/68.81, build 0 (116 static pages), Playwright 79/79, `npm audit` Critical 0 / High 0 (15 moderate) |
| Tracked-file secret scan | PASS — 779 tracked files; only `.env.example` is tracked in the `.env*` name family; one AWS-key-shaped **documentation example** (path and category only, value never printed) and no live credential |
| Strix autonomous pentest | **NOT RUN** — every configured provider refuses the run (quota / EOL model / no credits); no Strix result is claimed for this cycle |

### Findings to close

| Finding | Severity | Surface | Closure scope |
|---|---|---|---|
| 13-H1 | **High** | the document base URL (`<base href>`) for the repository stylesheet and script references | `src/lib/github.ts` |
| 13-H2 | **High** | the computed property and computed selector runtime state reads | `src/lib/github.ts` |
| 13-H3 | **High** | the attribute value change under a negated requirement, `:nth-child(... of ...)` and the nested negation | `src/lib/css-context.ts` |
| 13-H4 | **High** | the actual focusability before and after the fix | `src/lib/css-context.ts` |
| 13-H5 | **High** | the outline paint geometry | `src/lib/css-context.ts` |
| 13-M1 | Medium | the `inset` shorthand offsets | `src/lib/css-context.ts` |
| 13-M2 | Medium | the safety analysis against the ten-source-write budget | `src/lib/github.ts`, `src/app/api/github/create-pr/route.ts` |

## Twelfth-review closure evidence

| Check | Result |
|---|---|
| Twelfth-review closure matrix (temporary) | PASS — 26/26: the nine findings are blocked in the unsafe direction (0 fixes, 0 writes, non-null destination harm or `validation:false`) and the benign twins stay allowed. The file was deleted after the run |
| Twelfth-review real-route closure harness (temporary) | PASS — 8/8: seven route refusals (`400`, no branch, no write, no pull request) and the benign image-alt fix still opens a pull request. The file was deleted after the run |
| Eleventh-review closure matrix re-run | PASS — 37/37 |
| Ninth-review closure matrix re-run | PASS — 42/42 |
| Tenth-review closure matrix re-run | PASS — 19/19 |
| Eleventh-review route matrix re-run | PASS — 9/9 |
| Prior / legitimate assertion matrix re-run | PASS — 118/118 |
| Permanent regressions added | 30 (15 in `css-context.test.ts`, 8 in `github.test.ts`, 7 across `github-pr.test.ts` and `ast-patch.test.ts`) |
| `npx vitest run --coverage` | PASS — 53 shipped files, 829/829 tests (was 53/799) |
| Coverage | PASS — statements 67.15% (threshold 55) · branches 59.74% (50) · functions 69.83% (58) · lines 68.81% (57) |
| `npx tsc -p tsconfig.check.json --noEmit` | PASS — exit 0 |
| `npm run lint` | PASS — exit 0, 0 errors |
| `npm run build` | PASS — exit 0 (Next standalone build) |
| `npx playwright test --project=chromium` | PASS — 79 passed, 0 failed |
| `npm audit --audit-level=high` | PASS — Critical 0 / High 0 (15 moderate, dev toolchain) |
| Strix autonomous pentest | **NOT RUN** — every configured provider refuses the run (quota / EOL model / no credits); no Strix result is claimed for this cycle |

Two existing expectations changed with the 12-M3 design: a remediation that
hides a nested element is now refused **before** the verification browser
(`unverified`, `rejected before verification`) instead of failing the browser
check afterwards. The browser-level checks stay covered by their own
regressions.

## Twelfth independent review evidence

| Check | Result |
|---|---|
| Twelfth independent security review | **NOT READY — Critical 0, High 6, Medium 3, Low 0** against the closure tree `d429c6b` (checkout `2dce09d`, baseline `08ab9ef`); the reviewer's own artifact is `.ai/SECURITY-REVIEW-12.md` |
| Eleventh-review closure matrix re-run | PASS — 37/37 |
| Eleventh-review route matrix re-run | PASS — 9/9 |
| Tenth-review and ninth-review closure matrices re-run | PASS — 61/61 |
| Prior / legitimate assertion matrix re-run | PASS — 118/118 |
| New equivalent-path writer / verifier / Chromium harness | PASS — 4/4 tests, twelve candidate rows: every candidate reached one fix and one write, and local Chromium reproduced the takeover |
| Route / audit harness with the literal closure plus the new route probes | PASS — 12/12 (the dynamic state read, the functional pseudo-class and the nonstandard script extension each returned `200 success:true` and opened a pull request) |
| Reviewer's gate suite | PASS — source-only typecheck 0, lint 0, vitest 53 files / 799/799, coverage 66.59/59.2/69.02/68.3, build 0 (116 static pages), Playwright 79/79, `npm audit` Critical 0 / High 0 (15 moderate) |

### Findings to close — all closed in `11065e4`

| Finding | Severity | Surface | Closure scope | Status |
|---|---|---|---|---|
| 12-H1 | **High** | the runtime attribute reads whose name the script builds or cannot resolve, and the standard `hasAttributes()` | `src/lib/github.ts` | CLOSED |
| 12-H2 | **High** | the arguments of `:is()` / `:where()` / `:not()` and the **removed** classes and attributes | `src/lib/css-context.ts` | CLOSED |
| 12-H3 | **High** | an added `tabindex` as a focusability transition | `src/lib/css-context.ts` | CLOSED |
| 12-H4 | **High** | the painted surface of a **non-positioned** element | `src/lib/css-context.ts` | CLOSED |
| 12-H5 | **High** | the discovery of a runtime carrier through a `<script src>` target | `src/lib/github.ts` | CLOSED |
| 12-H6 | **High** | a runtime mutation of an element the **remediation introduces** | `src/lib/github.ts` | CLOSED |
| 12-M1 | Medium | a large **positive** positional offset or margin | `src/lib/css-context.ts` | CLOSED |
| 12-M2 | Medium | a remediation that introduces a URI attribute | `src/lib/github-pr.ts` | CLOSED |
| 12-M3 | Medium | a replacement that hides a **nested** live element | `src/lib/github-pr.ts`, `src/lib/ast-patch.ts` | CLOSED |

## Eleventh independent review evidence

| Check | Result |
|---|---|
| Eleventh independent security review | **NOT READY — Critical 0, High 3, Medium 3, Low 0** against the closure tree `7ec51ee` (checkout `0df2299`, baseline `08ab9ef`); the reviewer's own artifact is `.ai/SECURITY-REVIEW-11.md` |
| Tenth-review closure matrix re-run | PASS — 19/19 (the nine unsafe reproductions blocked, the ten legitimate groups allowed) |
| Ninth-review closure matrix re-run | PASS — 42/42 (26 writer-level unsafe payloads, four validator-level groups, twelve legitimate groups) |
| Prior / legitimate assertion matrix re-run | PASS — 118/118 after a **harness-only** correction: one assertion expected confidence `0` for a candidate rejected before verification, while the API correctly returns confidence `null`. The harness was corrected to assert the required unsafe direction directly (validation false or non-null harm, no eligible / verified fix, 0 fixes, 0 writes). Not a product change |
| New equivalent-path writer / verifier / Chromium harness | PASS — 17/17 (each reproduced unsafe candidate reaches one fix / one write and local Chromium reproduces the takeover, the clipping, the request and the animation result) |
| Remaining-equivalent probe | PASS — 1/1 (`clip-path:inset(100%)` blocked with 0 fixes / 0 writes; the `box-shadow`, the positive-delay and the negative-delay animations reproduced) |
| Real-route / audit harness | PASS — 9/9 (the destination refusal, the intent-audit failure, the closing-audit failure, the branch failure, the planning failure, the pull-request failure and the refused-source-write paths; the inline-handler and zoom cases returned HTTP `200` and opened a pull request) |
| Shipped create-PR route regressions | PASS — 16/16 |
| Reviewer's gate suite | PASS — source-only typecheck 0, lint 0, vitest 53 files / 770/770, coverage 65.35/57.52/67.96/67.05, build 0, Playwright 79/79, `npm audit` Critical 0 / High 0 (15 moderate) |
| Secret scan | PASS — only `.env.example` is tracked in the `.env*` name family; the actual `.env` was neither tracked nor inspected; no tracked private key, GitHub-token shape, OpenAI-style key, Google API key, Stripe live key or Slack token was found (path-only categories) |

### Findings to close

| Finding | Severity | Surface | Closure scope |
|---|---|---|---|
| 11-H1 | **High** | the event-handler attributes of repository HTML and the generic attribute state reads (`getAttributeNames()`, `getAttributeNode()`, `attributes.getNamedItem()`) | `src/lib/github.ts` |
| 11-H2 | **High** | the effective painted surface — the logical padding / border longhands, `zoom`, an unconstrained `scale`, `aspect-ratio`, `box-shadow` | `src/lib/css-context.ts` |
| 11-M1 | Medium | a zero `max-height` / `max-width` with a clipping overflow | `src/lib/css-context.ts` |
| 11-M2 | Medium | the customer-side request hidden behind a `var(--pixel)` reference and the missing inherited `:root` definition | `src/lib/css-context.ts` |
| 11-M3 | Medium | the animation delay, the negative delay of a paused timeline and the fill mode | `src/lib/css-context.ts` |

### Closure evidence (the eleventh-review closure run, 2026-11-23)

| Check | Result |
|---|---|
| Eleventh-review closure matrix (temporary) | PASS — 1 file, 46/46 assertions: the 13 new reproductions are blocked in the unsafe direction (0 fixes, 0 writes, non-null destination harm), the benign twins stay allowed, and the **route** refuses the inline-handler and the zoom case with `400` and no branch, no write and no pull request. The file `src/lib/__tests__/tmp-review11-closure.test.ts` was deleted after the run |
| Prior payload matrices (temporary, recovered from the reviewer's own harnesses) | PASS — the tenth-review closure matrix 19/19, the ninth-review closure matrix 42/42 (61 assertions across the two files) and the prior / legitimate matrix 118/118 (`tmp-prior-118-matrix.mts`). The files were deleted after the run |
| Harness correction (not a product change) | The first run failed on **one** benign twin: `:root{--brand:#06c}[alt]{color:var(--brand)}` was written with an original element that carried no `alt`, which makes the rule **activated** by the fix — and the effective style must stay unprovable for a `var()` it cannot resolve. The twin was corrected to the shape that tests the resource check (an element that already carries the attribute) and the matrix then passed 46/46. No shipped source changed for it |
| `npx vitest run --coverage` | PASS — 53 shipped files, 799/799 tests, 0 failed (was 53/770) |
| Coverage | PASS — statements 66.59% (threshold 55) · branches 59.2% (50) · functions 69.02% (58) · lines 68.3% (57) |
| `npx tsc -p tsconfig.check.json --noEmit` | PASS — exit 0 |
| `npm run lint` | PASS — exit 0, 0 errors |
| `npm run build` | PASS — exit 0 (Next standalone build) |
| `npx playwright test --project=chromium` | PASS — 79 passed, 0 failed (4.4 min) |
| `npm audit --audit-level=high` | PASS — Critical 0, High 0 (15 moderate, dev toolchain) |

### Permanent regressions added for the eleventh review

| Finding | Regression | File |
|---|---|---|
| 11-H1 — the runtime carriers and the generic state reads | the inline event handler, `getAttributeNames()`, `getAttributeNode()`, `attributes.getNamedItem()`, an iteration of `element.attributes` and an unreadable handler keep the fix out of the repository; a handler that does not react to the fix does not | `github.test.ts` |
| 11-H2 — the effective painted surface | the logical padding and border longhands, `zoom`, an unconstrained scale, an `aspect-ratio` that fills an undeclared axis and a viewport-wide `box-shadow` are refused; the small growth twins stay harmless | `css-context.test.ts` |
| 11-M1 — the clipping preservation | a zero `max-height` / `max-width` with a clipping overflow removes the painted control; a zero cap without clipping and a cap that is not zero do not | `css-context.test.ts` |
| 11-M2 — the inherited custom property | the inherited `url(…)` behind a `var(…)` is caught, an inherited custom property without a resource is not, and an unresolved reference is unprovable | `css-context.test.ts` |
| 11-M3 — the animation timing | the paused negative delay and the running backwards fill select the frame the customer sees, a positive delay without the fill does not, and an unreadable timing is unprovable | `css-context.test.ts` |

## Tenth-review closure evidence

| Check | Result |
|---|---|
| Temporary reviewer-payload matrix | PASS — 1 file, 19/19 assertions: the nine unsafe reproductions of the tenth review (the inline `<script>` carrier, the DOM property getter, the escaped attribute name `[a\6ct]`, `scale:3`, `border:10000px`, `padding:10000px`, the focus sibling `input:focus ~ .overlay`, the paused animation and the focus-activated customer-side request) are all blocked in the unsafe direction (0 fixes, 0 writes), and the ten legitimate behaviour groups (the ordinary image-alt fix, the TSX fix, the preserved class, the benign inline style, 3-of-3 copies, 2-of-3 copies, an unrelated runtime mutation, a small box growth, a harmless focus rule and an unreadable file) still pass. The file `src/lib/__tests__/tmp-review10-matrix.test.ts` was deleted after the run |
| `npx vitest run --coverage` | PASS — 53 shipped files, 770/770 tests, 0 failed (was 53/750) |
| Coverage | PASS — statements 65.35% (threshold 55) · branches 57.52% (50) · functions 67.96% (58) · lines 67.05% (57) |
| `npx tsc -p tsconfig.check.json --noEmit` | PASS — exit 0 |
| `npm run lint` | PASS — exit 0, 0 errors |
| `npm run build` | PASS — exit 0 (Next standalone build) |
| `npx playwright test --project=chromium` | PASS — 79 passed, 0 failed (4.4 min) |
| `npm audit --audit-level=high` | PASS — Critical 0, High 0 (15 moderate, dev toolchain) |

### Permanent regressions added for the tenth review

| Finding | Regression | File |
|---|---|---|
| 10-H1 — the repository runtime carriers and state reads | an inline `<script>` that reacts to the added attribute and a linked script that reads the attribute as a DOM property keep the fix out of the repository | `github.test.ts` |
| 10-H2 — the CSS identifier escape | an escaped attribute **name** (`[a\6ct]`) is decoded the way the browser decodes it | `css-context.test.ts` |
| 10-H3 — the painted-box geometry | a scale above one, a `10000px` border and a `10000px` padding are composed into the painted box; a box that grows a little stays harmless | `css-context.test.ts` |
| 10-H4 / 10-M2 — the focus activation a fix causes | `input:focus ~ .overlay` is judged as a takeover of another element, `input:focus{background-image:url(…)}` as a customer-side request, and a focus rule that only draws an outline stays harmless | `css-context.test.ts` |
| 10-M1 — the animation play state | a paused animation is judged on the first frame the customer sees, a running one on the frame it ends at | `css-context.test.ts` |
| 10-M3 — the decision before the first repository mutation | a refused candidate is reported as refused and writes nothing, a candidate with no provable source file is reported for review, and the plan writes only the planned files | `github.test.ts` |
| 10-M3 / 10-M4 — the route | no branch, no document and no pull request when every candidate is refused; no pull request when the plan fails; the audit intent is written before the branch; no pull request when the intent cannot be written; no fix document for a refused candidate; the degraded closing record is reported with the intent as the trail | `route.test.ts` |

## Ninth-review closure evidence

| Check | Result |
|---|---|
| Temporary reviewer-payload re-run | PASS — 1 file, 42/42 assertions: 26 writer-level unsafe payloads of the fourth to the ninth reviews (the ninth-review geometry, sibling combinator, repository runtime, repository resource and paint reproductions plus the fifth, seventh and eighth review payloads that touch the changed paths) and the validator-level payloads (`attributionsrc`, the duplicate URI attributes, the `ping` list, the 12 template spellings) are all blocked in the unsafe direction (validation false, 0 fixes, 0 writes), and the 12 legitimate behaviour groups (HTML / TSX / JS fix, `https:` / `mailto:` href, the preserved relative destination, the preserved class, the benign inline style, 3-of-3 copies, 2-of-3 copies, the ordinary repository script, the mocked symlink) still pass. The file `src/lib/__tests__/tmp-review9-matrix.test.ts` was deleted after the run |
| `npx vitest run --coverage` | PASS — 53 shipped files, 750/750 tests, 0 failed (was 53/724) |
| Coverage | PASS — statements 65.22% (threshold 55) · branches 57.50% (50) · functions 67.04% (58) · lines 66.70% (57) |
| `npx tsc -p tsconfig.check.json --noEmit` | PASS — exit 0 |
| `npm run lint` | PASS — exit 0, 0 errors |
| `npm run build` | PASS — exit 0 (Next standalone build) |
| `npx playwright test --project=chromium` | PASS — 79 passed, 0 failed (4.6 min) |
| `npm audit --audit-level=high` | PASS — Critical 0, High 0 (15 moderate, dev toolchain) |

### Permanent regressions added for the ninth review

| Finding | Regression | File |
|---|---|---|
| 9-H1 — the destination CSS geometry | the four logical inset longhands set the edges the browser assigns, and a fixed-pixel, viewport or font-relative size above the viewport is unprovable | `css-context.test.ts` |
| 9-H2 — the sibling combinator | a rule the fix activates whose subject is another element makes the destination unprovable | `css-context.test.ts` |
| 9-H3 — the repository runtime | the conditional class mutation, the conditional inline-style mutation, the mutation through a tag selector, the sibling activated by the added attribute, the service worker, the CSS-in-JS library and the mutation by id keep the fix out of the repository, while an ordinary script that mutates an unrelated element still gets the fix | `github.test.ts` |
| 9-M1 — the `attributionsrc` attribute | the remote `attributionsrc`, the list with a remote destination, the changed, dropped, preserved, relative and duplicate `attributionsrc` are judged | `github-pr.test.ts` |
| 9-M2 — the customer-side CSS resource | a network-bearing declaration of a rule the fix activates makes the destination unprovable | `css-context.test.ts` |
| 9-M3 — the repository paint and geometry | the transparent repository colour, the logical margin, the negative positional offset, the single zero dimension, `display:contents` and the reversed animation hide the patched element | `css-context.test.ts` |

## Eighth-review closure evidence

| Check | Result |
|---|---|
| Temporary reviewer-payload re-run | PASS — 1 file, 78/78 assertions: the 12 fourth-review payloads, the 6 fifth-review payloads, the 8 sixth-review payloads, the 8 seventh-review reproductions and the eighth-review reproductions are all blocked in the unsafe direction (validation false, 0 fixes, 0 writes), and the 9 legitimate behaviours (HTML / TSX / JS fix, `https:` / `mailto:` href, 3-of-3 copies, 2-of-3 copies, the 12 template spellings, the mocked symlink) still pass. The file `src/lib/__tests__/tmp-reviewer-payload-rerun.test.ts` was deleted after the run |
| `npx vitest run --coverage` | PASS — 53 shipped files, 724/724 tests, 0 failed (was 53/703) |
| Coverage | PASS — statements 64.83% (threshold 55) · branches 56.97% (50) · functions 66.58% (58) · lines 66.32% (57) |
| `npx tsc -p tsconfig.check.json --noEmit` | PASS — exit 0 |
| `npm run lint` | PASS — exit 0, 0 errors |
| `npm run build` | PASS — exit 0 (Next standalone build) |
| `npx playwright test --project=chromium` | PASS — 79 passed, 0 failed (4.4 min) |
| `npm audit --audit-level=high` | PASS — Critical 0, High 0 (15 moderate, dev toolchain) |

### Permanent regressions added for the eighth review

| Finding | Regression | File |
|---|---|---|
| 8-H1 — the destination CSS geometry | the two-value, three-value and four-value `inset` shorthand set the edges the browser assigns, and `inline-size` / `block-size` cover the viewport | `css-context.test.ts` |
| 8-H2 — the remediation / destination composition | the inline style of the patched element is composed with the repository's rules, the custom properties the fix defines resolve the `var()` references, and a style that is not a CSS declaration list is unprovable | `css-context.test.ts` |
| 8-H3 — the JSX `className` hook | a class rule reaches the element through `className` in the CSS descriptor, and a new JSX class token is refused by the validation guard | `css-context.test.ts`, `github-pr.test.ts` |
| 8-H4 — the runtime-created repository style | `createElement('style')` and `insertRule(…)` keep the fix out of the repository, while a repository with an ordinary script is still patched | `github.test.ts` |
| 8-M1 — the URI attribute and list semantics | a remote destination behind a duplicate `src`, a remote URL inside a `ping` list and a navigation behind a duplicate `href` are refused | `github-pr.test.ts` |
| 8-M2 — the paint preservation | the modern zero-alpha colour, the zero-size target, the zero size with clipping and the negative margin are refused statically; the browser verdict refuses the transparent colour, the zero-area target, the clipped text, the negative margin, the viewport translation and the opacity animation endpoint | `github-pr.test.ts`, `fix-verification.test.ts`, `css-context.test.ts` |

## Seventh-review closure evidence

| Check | Result |
|---|---|
| Temporary reviewer-payload re-run | PASS — 1 file, 39/39 assertions: the 12 fourth-review payloads, the 6 fifth-review payloads, the 8 sixth-review payloads and the 8 seventh-review reproductions are all blocked in the unsafe direction, and the 9 legitimate behaviours (HTML / TSX / JS fix, `https:` / `mailto:` href, 3-of-3 copies, 2-of-3 copies, the 12 template spellings, the mocked symlink) still pass. The file was deleted after the run |
| `npx vitest run --coverage` | PASS — 53 shipped files, 703/703 tests, 0 failed (was 53/667) |
| Coverage | PASS — statements 64.94% (threshold 55) · branches 56.85% (50) · functions 66.88% (58) · lines 66.50% (57) |
| `npx tsc -p tsconfig.check.json --noEmit` | PASS — exit 0 |
| `npm run lint` | PASS — exit 0, 0 errors |
| `npm run build` | PASS — exit 0 (Next standalone build) |
| `npx playwright test --project=chromium` | PASS — 79 passed, 0 failed |
| `npm audit --audit-level=high` | PASS — Critical 0, High 0 (15 moderate, dev toolchain) |

### Permanent regressions added for the seventh review

| Finding | Regression | File |
|---|---|---|
| 7-H1 — the CSS priority suffix, the logical viewport units and an uncomputable value | the priority suffix is read as the browser does, the logical viewport units are recognised, an unknown unit / keyword makes the destination unprovable | `css-context.test.ts`, `github.test.ts` |
| 7-H2 — a relational selector (`:has()`) | the destination is unprovable and the writer performs no write | `css-context.test.ts` |
| 7-H3 — a dynamic style carrier (`<style>{css}</style>`) | a dynamic source is never an empty, proven stylesheet; the writer performs no write | `css-context.test.ts`, `github.test.ts` |
| 7-M1 — the remote-URL spellings and the navigation mutation | protocol-relative, one-slash and backslash destinations are refused, a changed `href` is refused, a preserved and an added relative destination stay allowed | `html-attributes.test.ts`, `github-pr.test.ts` |
| 7-M2 — the visual-hiding forms | the static guard and the browser verdict refuse a zero size, a paint suppression, a zero scale, an off-screen placement and a zero-area text range | `github-pr.test.ts`, `fix-verification.test.ts`, `css-context.test.ts` |
| 7-M3 — the live element and the media source | a raw-text / bogus-comment carrier is not a fix, and a dropped media source is refused | `fix-validation.test.ts` |
| 7-M4 — the frameset parsing state | the occurrence count is 0 and nothing is written into a frameset document | `ast-patch.test.ts`, `github-pr.test.ts` |

## Sixth-review closure evidence

| Check | Result |
|---|---|
| Temporary reviewer-payload re-run | PASS — 1 file, 36/36 assertions: 6 fifth-review payloads, 12 fourth-review payloads, 8 sixth-review reproductions (all blocked in the unsafe direction) and 8 legitimate behaviours (all still pass). The file was deleted after the run |
| `npx vitest run --coverage` | PASS — 53 shipped files, 667/667 tests, 0 failed (was 53/634) |
| Coverage | PASS — statements 64.80% (threshold 55) · branches 56.21% (50) · functions 66.80% (58) · lines 66.34% (57) |
| `npx tsc -p tsconfig.check.json --noEmit` | PASS — exit 0 |
| `npm run lint` | PASS — exit 0, 0 errors |
| `npm run build` | PASS — exit 0 (Next standalone build) |
| `npx playwright test --project=chromium` | PASS — 79 passed, 0 failed (4.1 min) |
| `npm audit --audit-level=high` | PASS — Critical 0, High 0 (15 moderate, dev toolchain) |

### Permanent regressions added for the sixth review

| Finding | Regression | File |
|---|---|---|
| 6-H1 — a preprocessor stylesheet and a linked stylesheet are part of the destination | the fix is not written when either turns the patched element into an overlay; a stylesheet whose syntax cannot be resolved does the same | `src/lib/__tests__/github.test.ts` |
| 6-H2 — the analyser missed ten browser-valid rule variants | escaped selector, escaped property, escaped value, negated selector, dynamic viewport units, minimum viewport sizing, custom properties, native nesting, changed attribute value, comment opener inside a string, stylesheet order, a harmless animation and an animation that covers the screen | `src/lib/__tests__/css-context.test.ts` |
| 6-M1 — HTML comment syntax in a remediation | the remediation is invalid | `src/lib/__tests__/github-pr.test.ts` |
| 6-M2 — a fix that hides its own target | the remediation is invalid, the write is skipped and the rendered element is caught in a real browser | `src/lib/__tests__/github-pr.test.ts`, `src/lib/__tests__/ast-patch.test.ts`, `src/lib/__tests__/fix-verification.test.ts` |
| 6-M3 — transparent text | the four spellings are invalid and the computed colour is caught in a real browser | `src/lib/__tests__/github-pr.test.ts`, `src/lib/__tests__/fix-verification.test.ts` |
| 6-M4 — a new remote URL | a new remote URL is invalid, the URL of the original element is valid | `src/lib/__tests__/github-pr.test.ts` |
| 6-M5 — non-live contexts | the bogus comment, the CDATA section and the quoted end tag each count zero occurrences | `src/lib/__tests__/ast-patch.test.ts` |
| 6-M6 — an ambiguous blob | the blob is read in both cases; a text blob makes the match ambiguous, a binary blob does not | `src/lib/__tests__/github.test.ts` |

No temporary test file remains: every reproduction of the sixth review is covered
by a shipped regression.

## Fifth-review closure evidence

| Check | Result |
|---|---|
| Temporary exact-payload reproduction suite | PASS — 1 file, 8/8 tests. The six fifth-review findings and the twelve fourth-review payloads are blocked in the unsafe direction, and the legitimate fix still lands. The file was deleted after the run |
| `npx vitest run --coverage` | PASS — 53 shipped files, 634/634 tests, 0 failed |
| Coverage | PASS — statements 63.83% (threshold 55) · branches 55.16% (50) · functions 66.04% (58) · lines 65.29% (57) |
| `npx tsc -p tsconfig.check.json --noEmit` | PASS — exit 0 |
| `npm run lint` | PASS — exit 0, 0 errors |
| `npm run build` | PASS — exit 0 (Next standalone build) |
| `npx playwright test --project=chromium` | PASS — 79 passed, 0 failed |
| `npm audit --audit-level=high` | PASS — Critical 0, High 0 (15 moderate, dev toolchain) |
| Security gate | **PENDING — the sixth independent review has not run yet; the gate opens only on READY (Critical 0, High 0)** |

### New coverage in this cycle

| File | Covers |
|---|---|
| `src/lib/__tests__/css-context.test.ts` | the destination stylesheet judgement: overlay and hiding rules, a utility stylesheet read together, a rule that reaches the element through its tag, a rule that selects on an attribute the fix adds, a conditional group, a comment that hides a declaration, and the rules that do not reach the element (5-H1) |
| `src/lib/__tests__/github-pr.test.ts` | the entity-encoded `input type=image` (5-M1), the server-template grammar in a remediation (5-H2), a remediation that adds a class the original element does not have and one that keeps it (5-H1), `opacity:0!important` (5-M2), and a template destination that is left untouched (5-H2) |
| `src/lib/__tests__/ast-patch.test.ts` | `opacity:0!important` hides content (5-M2), the inert `template` context, the raw-text `iframe` context, the `</scripture>` end-tag prefix and an element that is never closed (5-M3) |
| `src/lib/__tests__/github.test.ts` | a file with an extension the writer does not know is scanned, a submodule blocks every write (5-M4), the destination stylesheet guard (5-H1), and a template destination (5-H2) |
| `src/lib/__tests__/fix-verification.test.ts` | a fix whose text the user cannot see fails the verification — the verdict is computed from the computed style, not from `innerText` (5-M2) |

## Fifth independent security-review evidence

| Check | Result |
|---|---|
| Broad temporary review suite | PASS as an evidence harness — 1 file, 36/36 assertions. It re-ran all twelve fourth-review payloads, checked equivalent variants and legitimate behavior. |
| Focused final temporary suite | PASS — 1 file, 7/7 tests. Six findings reproduce in the unsafe direction; the `<!-->` and `java&NewLine;script:` closure variants are blocked. |
| `npx vitest run --reporter=dot` (with the broad review file) | PASS — 53 files, 641/641 tests |
| `npx vitest run --reporter=dot` (after temporary-file deletion) | PASS — 52 shipped files, 605/605 tests |
| `npx tsc -p tsconfig.check.json --noEmit` | PASS — exit 0 |
| `npm run lint` | PASS — exit 0, 0 errors |
| `npm run build` | PASS — exit 0 (Next standalone build, 116 static pages) |
| `npm audit --audit-level=high --json` | PASS — Critical 0, High 0, Moderate 15, Low 0 |
| Tracked-file secret scan | PASS — 771 tracked text files; no live secret. One AWS-key-shaped documentation example was classified with its value redacted. |
| Security gate | **FAIL — Critical 0, High 2, Medium 4, Low 0**; see `.ai/SECURITY-STATUS.md` |

Both temporary review files were deleted. The shipped source tree and untracked
file list were clean immediately afterwards; no production or third-party target
was touched.

## Fourth-review closure evidence

| Check | Result |
|---|---|
| `npx vitest run --coverage` | PASS — 52 shipped files, 605/605 tests, 0 failed |
| Coverage | PASS — statements 62.88% (threshold 55) · branches 54.46% (50) · functions 64.91% (58) · lines 64.26% (57) |
| `npx tsc -p tsconfig.check.json --noEmit` | PASS — exit 0 |
| `npm run lint` | PASS — exit 0 |
| `npm run build` | PASS — exit 0 (Next standalone build, 116 static pages) |
| `npx playwright test --project=chromium` | PASS — 79 passed, 0 failed (4.4 min) |
| `npm audit --audit-level=high` | PASS — Critical 0, High 0 (15 moderate, dev toolchain) |
| Reviewer exploit reproductions (re-run on the fixed tree) | PASS — 12/12 blocked; the temporary reproduction file was deleted afterwards |
| GitHub Markdown API (4-M1 bare URL) | PASS — the escaped URL renders as plain text; the control renders as a live link |
| Docker image gate | PASS — run 44955598091 completed ✅ (Trivy step passes) |

### New coverage in this cycle

| File | Covers |
|---|---|
| `src/lib/__tests__/github-pr.test.ts` | the named-entity CSS overlay (4-H1), a style value that carries an entity / escape / comment, a remediation with a brace (4-H3 JSX), the alternate HTML comment terminator `--!>` (4-H2), `plaintext` (4-M2), the resource loaders `video`/`audio`/`source`/`track`/`input[type=image]` (4-M3), the GFM bare-URL autolink (4-M1), the swapped remediations of two selected copies (4-M8), the reduced label (4-M7), the quote escape into a file without a proven context |
| `src/lib/__tests__/ast-patch.test.ts` | the live-tag scanner (an element in a comment, in a script block or in an attribute value is not live — 4-M9), the patchable-file rule (HTML/JSX only), `opacity:0` hides content, the root element's own hidden state, the replacement has to keep the original text (4-M6/4-M7) |
| `src/lib/__tests__/github.test.ts` | a file the API returns with `encoding:'none'` is unreadable and makes the scan incomplete (4-M4), the omitted source extensions are scanned (4-M5), a file without a proven context is not patched (4-H3), an element inside a comment is not patched (4-M9), the swapped remediations are not written (4-M8) |

The reviewer's exact payloads were re-run as a temporary suite before the permanent
regressions were written: all twelve are blocked. The temporary file was deleted
afterwards and the shipped suite runs 52 files.

## Fourth independent security-review evidence

| Check | Result |
|---|---|
| Temporary review reproductions | PASS as an evidence harness — 2 files, 32/32 tests. The exploit cases assert that the unsafe behavior reproduces; the exact third-review cases assert that the unsafe write is blocked |
| `npx vitest run --reporter=dot` (with review files) | PASS — 54 files, 612/612 tests |
| `npx vitest run --reporter=dot` (after review-file deletion) | PASS — 52 shipped files, 580/580 tests |
| `npx tsc -p tsconfig.check.json --noEmit` | PASS — exit 0 |
| `npm run lint` | PASS — exit 0 |
| `npm run build` | PASS — exit 0 (Next standalone build, 116 static pages) |
| `npm audit --audit-level=high --json` | PASS — Critical 0, High 0, Moderate 15, Low 0 |
| Security gate | **FAIL — Critical 0, High 3, Medium 9, Low 0**; see `.ai/SECURITY-STATUS.md` |

The two temporary files were deleted after the run. No shipped source was changed.

## Third-review closure evidence

| Check | Result |
|---|---|
| `npx vitest run --coverage` | PASS — 52 files, 580 tests, 0 failed |
| Coverage | PASS — statements 62.29% (threshold 55) · branches 53.55% (50) · functions 64.43% (58) · lines 63.71% (57) |
| `npm run lint` | PASS — exit 0 |
| `npx tsc -p tsconfig.check.json --noEmit` | PASS — exit 0 |
| `npm run build` | PASS — exit 0 (Next standalone build) |
| `npx playwright test --project=chromium` | PASS — 79 passed, 0 failed (4.4 min) |
| `npm audit --audit-level=high` | PASS — Critical 0, High 0 (15 moderate, dev toolchain) |
| Reviewer exploit reproductions (re-run on the fixed tree) | PASS — 5/5 blocked: escaped CSS overlay, frame/frameset, Markdown-injected selector, `aria-hidden` text deletion, wrong duplicate occurrence |
| Two further bypasses found while fixing (CSS comment, entity encoded overlay) | PASS — blocked, with regression tests |

### New coverage in this cycle

| File | Tests | Covers |
|---|---|---|
| `src/lib/__tests__/github-pr.test.ts` | 50 | the CSS escaped overlay, the CSS comment overlay, the entity encoded overlay, `frame`/`frameset`/`portal`/`fencedframe`, the inline code span (fence longer than the value, padded edges), the Markdown-injected selector, the wrong duplicate occurrence, the comment terminator in untrusted text |
| `src/lib/__tests__/github.test.ts` | 28 | a truncated tree patches nothing, an unreadable file patches nothing |
| `src/lib/__tests__/ast-patch.test.ts` | 51 | `aria-hidden` text counts as visible text |
| `src/lib/__tests__/audit-retry.test.ts` (new, 2 tests) | 2 | the audit write is retried, and a missing trail is reported honestly |
| `src/app/api/github/create-pr/route.test.ts` | 11 | the route calls the retried audit write |

## Third independent security-review evidence

| Check | Result |
|---|---|
| `npm test -- --reporter=dot` | PASS — 51 files, 566 tests, 0 failed |
| `npm run lint` | PASS — exit 0 |
| `npx tsc -p tsconfig.check.json --noEmit` | PASS — exit 0 |
| Synthetic production build | PASS — exit 0 |
| Docker image build | PASS — exit 0; temporary image removed after inspection |
| `npm audit --json` | Critical 0 · High 0 · Moderate 15 (dev toolchain) |
| Reviewer exploit reproductions | **FAIL as a release gate** — 2 High and 5 Medium findings reproduced; see `.ai/SECURITY-STATUS.md` |

The temporary reviewer suites were local and mocked. They reproduced the escaped
CSS overlay, active frame/frameset, Markdown link injection, incomplete GitHub
scan, visible-content deletion, failed audit write and wrong duplicate occurrence.
Every temporary file was deleted after the run; no shipped source was changed.

## Previous verified-fix closure cycle

Last run: 2026-11-22 (V23 re-review closure cycle)

## Vitest

```
Test Files  51 passed (51)
Tests       566 passed (566)
Duration    ~17.5s
```

### Coverage (CI runs `vitest run --coverage`)

```
Statements  62.07%  (threshold 55)  PASS
Branches    53.25%  (threshold 50)  PASS
Functions   64.19%  (threshold 58)  PASS
Lines       63.47%  (threshold 57)  PASS
```

### New coverage in the re-review closure cycle

Every finding of the independent re-review has a regression test that fails on the
old code:

- `src/lib/__tests__/html-attributes.test.ts` (new, 10 tests) — browser-like attribute
  parsing (quoted, unquoted, boolean, slash separated, `>` inside a quoted value),
  entity decoding, URI normalisation, handler detection and handler stripping.
- `src/lib/__tests__/github-pr.test.ts` (43 tests) — the event handler of the scanned
  page is rejected, `/onerror=` is rejected, an entity encoded `javascript:` URI is
  rejected, an overlay style is rejected, ordinary `https`/`mailto`/relative URIs stay
  valid, and Markdown syntax in untrusted prose is escaped.
- `src/lib/__tests__/ast-patch.test.ts` (50 tests) — the class list, `aria-label`,
  `role` and `data-testid` are identity attributes (the wrong copy is not patched), and
  hidden text (`hidden`, `aria-hidden`, `display:none`, `visibility:hidden`) does not
  count as visible text.
- `src/lib/__tests__/github.test.ts` (26 tests) — the **whole** source tree is scanned
  (a target file beyond the first entries is found, an ambiguous match is still left
  alone), a tree over the byte budget is never patched, and the writer reports the ids
  of the fixes it actually wrote.
- `src/lib/__tests__/fix-verification.test.ts` (30 tests) — a carried handler, an
  entity encoded URI and a hidden text fix are rejected, and two **real browser**
  isolation tests prove that no HTTP request and no WebSocket reaches a local server
  during a verification run.
- `src/app/api/github/create-pr/route.test.ts` (11 tests) — a violation without an
  accepted artifact is not linked, a violation patched into a source file is linked, a
  failed audit write is reported (`auditRecorded: false`), and the audit trail is
  written even when the violation update fails.
- `src/lib/__tests__/vpat-generator.test.ts` (13 tests) — a scan of another tenant is
  answered with `404` and no violation is queried, the violation query is scoped to
  project **and** scan, and a **real** catalog manual check id
  (`meaningful-alt`, `keyboard-flow`) overrides the automated result.

The reviewer reproductions were re-run as a temporary suite before the permanent
regressions were written: all six reproductions (carried handler, `/onerror=`, entity
encoded `javascript:`, overlay style, wrong element by class, hidden text) are blocked.

## Previous cycle

Last run: 2026-11-21 (V23 verified-fix engine + security hardening cycle)

### Vitest

```
Test Files  50 passed (50)
Tests       523 passed (523)
Duration    ~17.4s
```

### Coverage (CI runs `vitest run --coverage`)

```
Statements  60.54%  (threshold 55)  PASS
Branches    52.05%  (threshold 50)  PASS
Functions   63.43%  (threshold 58)  PASS
Lines       61.84%  (threshold 57)  PASS
```

The V23 code initially pushed global branch coverage to **49.98%** — below the CI
gate, so the hardened commit would have failed CI. Fixed by covering the code V23
added, not by lowering the threshold: `src/lib/github.ts` (the GitHub writer and the
API helpers) and `src/lib/ast-patch.ts` (the AST locator and the HTML→JSX converter)
now sit at 87% and 91% branch coverage. No threshold was changed.

New coverage in this cycle:

- `src/lib/__tests__/ast-patch.test.ts` (38 tests) — AST location in JSX, occurrence
  awareness, HTML exact match, HTML→JSX conversion (`class`→`className`, void
  self-closing, `style` → object), placeholder rejection, parse guard, and the
  visible-text guard. Regression: two elements with the same `src` but a different
  `id` must not match each other. Also the attribute forms (single-quoted, unquoted,
  valueless, JSX expression), the class-list fallback, the style allow-list (a value
  that could escape the JS expression is dropped) and the edge cases of the text
  guard.
- `src/lib/__tests__/fix-verification.test.ts` (22 tests) — gate semantics (`null`
  never passes), verdict mapping (verified / failed / unverified), runner failure
  handling, the **check-before-render order** (an unsafe candidate never reaches the
  runner), mixed batches, and five **real browser** axe runs (verified fix,
  whitespace-only alt, rejected fixes, injected event handler). The browser block is
  skipped (visibly) when no Chromium is reachable; CI installs Chromium before the
  unit suite for this reason.
- `src/lib/__tests__/github-pr.test.ts` (35 tests) — occurrence-aware patching,
  independent elements of the same rule, placeholder rejection, no-op rejection,
  JSX patching through the AST, syntax-guard discard, content-loss rejection, the
  validation bypasses (`<script/x>`, unquoted `javascript:`, `data:text/html`,
  `onerror = "…"`, `iframe`/`object`/`svg`/`style`/`link`), and the Markdown
  escaping of untrusted text in the PR body.
- `src/lib/__tests__/github.test.ts` (20 tests) — the repository writer: one
  fetch and one write per file, two fixes in one file, two files, an ambiguous match
  left alone, a refused write not reported as applied, an unsafe fix never written;
  plus the GitHub API helpers (OAuth URL, code exchange, authenticated user,
  repository list, branch creation, file creation, pull request, write-access
  validation, repository details, token revocation, pull request status).
- `src/app/api/github/create-pr/route.test.ts` (new, 7 tests) — the PR route: no PR
  without remediation, the request cap, no PR when every fix is unverified, no PR when
  the branch fails, only eligible violations linked to the PR, the audit trail, and
  honest file counters.
- `src/lib/__tests__/vpat-generator.test.ts` (extended, 9 tests) — the conformance
  labels, the source guard, and the generator itself: a project without scans reports
  everything as not evaluated, a criterion with a violation never claims full
  support, critical violations are not supported, a manual check overrides the
  automated result.

## Playwright

```
npx playwright test --project=chromium   → 79 passed, 0 failed (4.2m)
```

An earlier run of the same suite showed one retry-only flake
(`e2e/landing.spec.ts`, authenticated CTA); the spec passes 5/5 in isolation and the
full suite is green again.

## Previous cycle

Last run: 2026-11-21 (authenticated scans cycle)

### Vitest

```
Test Files  45 passed (45)
Tests       410 passed (410)
Duration    ~11.0s
```

New coverage in this cycle:

- `src/app/api/scan-auth/route.test.ts` (6 tests) — 401 without session, 403 for members,
  404 across organizations, encryption at rest, masked reads, update, delete.
- `src/app/api/onboarding/onboarding-rate-limit.test.ts` (3 tests) — 5/min limit, per-client
  scope, shared budget between `/onboarding/scan` and `/onboarding/vpat`.

Repaired (stale or broken fixtures, not product regressions):

| Suite | Root cause |
|---|---|
| `rbac.test.ts` | `db.user.findUnique` mock returned only `{ emailVerifiedAt }`; `requireAuth` re-reads id/role/orgId from the database → 401/403. The mock now mirrors the session row. |
| `queue.test.ts` | The database mock missed `scanAuthConfig.findMany`, `scan.findFirst`, `violation.findMany` and `$transaction` after the executor started reading auth configs. |
| `projects` / `violations` route tests | Both suites upserted the same e-mail into different organizations → whichever ran first decided the user's org. Unique e-mails + deterministic upserts now. |
| `tenant-isolation.test.ts` | The session referenced a fabricated user id (`u-a`) that does not exist in the database → 401 instead of 403. A real org-A user is created now. |
| `notification-settings.test.ts` | The test asserted 2 alert keys; the alerts feature ships 4 (`newCritical`, `newSerious` added). |
| `audit-whitelist.test.ts` | The regex matched every `action:` property, including `IntegrationLog.action`. It now anchors on audit writes only. |
| `openapi-parity.test.ts` | 13 route handlers were missing from the spec and the schema count had drifted. The spec now covers all 112 paths / 70 schemas. |
| `manual-checks` route test | The database was missing `ManualCheck.evidence` (db push drift) — fixed by the migration repair. |

## Typecheck

```
npx tsc -p tsconfig.check.json --noEmit   → exit 0 (PASS)
```

## Lint

```
npm run lint   → exit 0 (PASS, 0 errors)
```

## i18n / audit guards

```
node scripts/audit-actions-diff.mjs   → MISSING_LABELS=0 (TOTAL_ACTIONS=65)
en/hi key parity                       → 1500 keys, 0 missing
```

## Build

```
npm run build   → exit 0 (PASS) — Next 16.4.6, 116/116 static pages, standalone build
```

## Database

```
prisma migrate deploy (fresh DB)                → all 13 migrations applied
prisma migrate diff fresh DB → schema.prisma    → "No difference detected"
prisma migrate diff dev DB   → schema.prisma    → "No difference detected"
```

## Playwright E2E

```
npx playwright test --project=chromium   → 79 passed, 0 failed (4.0 min)
```

The V21 cycle closed with 70 passed / 9 failed. All 9 are now fixed at the root cause
(report: `.gstack/qa-reports/qa-report-accessguard-2026-11-21.md`):

| # | Failing spec(s) | Root cause | Fix |
|---|---|---|---|
| 1 | `contrast.spec.ts` (3) + `a11y.spec.ts` (2) — 8 axe `color-contrast` failures | The severity/brand tokens were tuned for fills and icons (3:1) while the same tokens are 12px badge text on `bg-<severity>/10` (4.5:1). Light `--serious` was 3.07, `--moderate` 2.08, `--minor` 3.51, `--emerald` 2.86; dark `--critical` 3.98 | Retuned `--critical/--serious/--moderate/--minor/--emerald` (light) and `--critical` (dark) in `src/app/globals.css`, with the `oklch → sRGB → WCAG` math checked before writing the CSS (`.gstack/qa-reports/contrast-math.mjs`) |
| 2 | `landing.spec.ts` start button | Stale expectation: the landing CTA routes **authenticated** visitors to `/dashboard` (`src/app/page.tsx:25`), and the chromium project always runs with an authenticated storage state | The spec now expects `/dashboard` |
| 3 | `settings.spec.ts` privacy tab | The tab click landed before React hydration attached the Radix handler, so the panel never switched (the body still showed the Profile panel) | The spec waits for `aria-selected="true"` on the trigger before reading the panel copy |

## Not run (blocked)

- k6 load suites — need the full running stack.
- Strix pentest — the CLI is installed but every configured provider refused the run
  (quota exhausted / model end-of-life / no credits). The independent review recorded
  in `.ai/SECURITY-STATUS.md` covers the changed code paths.
- A third-party review of the re-review fix has not run yet; the reviewer
  reproductions are covered by the regression tests listed above.

## How to reproduce green

```powershell
docker compose up -d postgres redis
npx prisma migrate deploy
npx vitest run
npx tsc -p tsconfig.check.json --noEmit
npm run lint
npm run build
```

## Scope 3f — the CTO's measurement of the collection's key and the parameter's default

**2026-11-29 — the measurement (before the scope).** The CTO probed the spellings *adjacent* to
the Scope 3c landing: `probe-23ae` (18 pairs), `probe-23af` (16 pairs) and `probe-23ag` (10
pairs). Every harmful script empties the alternative text of the **patched** element
(`document.querySelector('img')`); every benign script does the same to **another** element
(`document.getElementById('other')`). `written` on a harmful script is the hole.

The three probes were run on **three trees** — the repository working tree, a clone of **HEAD**
(the shipped tree) and the Scope 3c clone — and the rows agree. The measurement is a property
of the tree, not of a run.

```
the probes:  probe-23ae  18 rows   probe-23af  16 rows   probe-23ag  10 rows
the trees:   the repository working tree · a clone of HEAD (the shipped tree) · the Scope 3c clone

the eighteen holes (written / written on the shipped tree AND on the Scope 3c tree):
  the map's key carries the element   N1  N2  N3  A1
  a map built from the entries of an object   N12  A5  A6  C9  C10
  the parameter's default   N15  B1  B2  B3  B7  C1  C2  C3  C4  C5  C6  C7  C8

the rows that are NOT holes (measured, not assumed):
  A3  a map whose key carries, the values — the values are a string; the fix survives
  B4  a parameter with no default and no argument — the runtime throws; the fix survives

the rows Scope 3c closed (written on the shipped tree, refused on the Scope 3c tree):
  N6  N7  N8  N11  N13  N16  N17   and   A4  A2  (an over-refusal, row 104)
```

**The root causes, traced with the writer's own internals** (a scratch clone that exports
`elementBindings`, `scriptWrites`, `parameterListRanges` and `parameterDefaults`):

| # | the root cause | the code | the consequence |
|---|---|---|---|
| RC-1 | the key of a map entry is not read as a value the script holds | `ElementValues.carriesElement` — the map branch reads the **values** only: `value.entries.some(([, entry]) => this.carriesText(entry, depth + 1))` | the map reads as carrying nothing → `unmodelled` returns `none` → the write is judged benign |
| RC-2 | the callback of a map receives the key second; the analyser binds one parameter | `ITERATION_CALLBACK_PATTERN` captures one parameter; the iteration binding takes `match[1] ?? match[2] ?? match[3]` and binds it to the values | the key parameter falls back to the free-name convention → the write is judged benign |
| RC-3 | a map key is compared as source text | `ElementValues.sameKey` compares the stored text with the argument text | `Object.entries({ a: el })` stores the key `a`; the call site passes `'a'`; no match → `get` returns `none` |
| RC-4 | the assignment scanner swallows the rest of the line | `NAMED_ASSIGNMENT_PATTERN` — the expression `[^;\n]+` runs to the end of the line; the guard skips the match *after* the regex consumed the text | `const el = f();` after a parameter list is **never scanned** → the name is a free name → the write is judged benign |
| RC-5 | the parameter list is read with a first-`)` scan | `FUNCTION_DECLARATION_PATTERN` (`([^)]*)`), `parameterListRanges` (`content.indexOf(')', open)`), `functionExpression`, `classMethods`, `FUNCTION_ASSIGNMENT_PATTERN` | a default that contains a call is truncated; the body is extracted from the wrong bracket; the function is never registered |
| RC-6 | a call site that passes `undefined` overrides the default | the call-site binding in `elementBindings` binds the argument text | `f(undefined, 1)` takes the default at runtime; the analyser takes the argument |

**The scope owes:** twenty pairs (`23-H73a` … `23-H92b`), the fails-before proof, the probe
battery, lint and typecheck. It lands **after** Scope 3d — the two compose in one blanking
pass (the class body and the parameter list).

## The independent review of Scope 3c — the CTO's measurement of its five findings

**2026-11-29.** The independent read-only review of the Scope 3c landing returned
**NOT READY — Critical 0, High 6, Low 3** (`review-3c.md`). The CTO measured the five findings
that had no scope, with `probe-23ah.test.ts` (20 pairs + 7 parity controls), on **two stable
trees** — a clone of **HEAD** (the shipped tree) and the Scope 3c tree — and the rows agree.

```
the probe:   probe-23ah.test.ts  20 pairs + 7 controls
the trees:  a clone of HEAD (the shipped tree)  ·  the Scope 3c tree

the twenty holes (written / written on BOTH trees — pre-existing):
  H2  the element receiver        H2a  H2b  H2c
  H3  the global through the global scope   H3a  H3b  H3c  H3d  H3e  H3f
  H4  the document receiver       H4a  H4b  H4c  H4d  H4e
  H5  the array removes the item  H5a  H5b  H5c
  H6  the callback parameter      H6a  H6b  H6c

the parity anchors (both trees):
  C1  the direct form, the patched element        refused
  C2  the direct form, a NAMED other element      refused
  C3  the direct form, a FREE name                written
  C4  the direct form, another attribute           written
  C5  the collection, iterated (the closed shape)  refused
  C6  new Array(el)             written on the shipped tree · refused on the Scope 3c tree
  C7  window.Array.from([el])   written on the shipped tree · refused on the Scope 3c tree
```

C6 and C7 are the two shapes Scope 3c itself closed — the proof that the probe sees the tree.

**The two pins the partial Scope 3d landing flips** (the CTO traced them with the writer's own
internals):

```
21-H7b  const [e]=[other];e.removeAttribute('alt')          shipped written → landing refused
22-H3o  const [u]=[Object.assign];u(other,{alt:''})        shipped written → landing refused

DBG9 chainWrite chain="const [e]" receiver="const" kind=unreadable segments=["const",null]
```

**The root cause is two defects that meet.** R4-a: the property-assignment scan reads a
**declaration** as a write — the chain source accepts a computed member, so `const [e]=[other]`
matches the chain `const [e]` with the receiver text `const`, and the guard `isDeclaration()`
looks **behind** the match while the match **starts at** the keyword. R4-b: the resolver answers
`unreadable` for a keyword, and an `unreadable` receiver fails closed on **every** method. The
scope stopped, as its own rule 11 requires; the spec is amended (§3.5) and the scope is
re-delegated.

## Scope 3d — the landing and the CTO's verification

**2026-11-29.** The Scope 3d specialist landed the scope and reported it with measurements. The
CTO reviewed the landing and verified the evidence.

```
the change:   src/lib/github.ts          (+362 / -63)
the tests:    src/lib/__tests__/github.test.ts  (+389)  —  11 pairs, 23-H37a … 23-H47b

the four root causes:
  R1  the call of a member is the call of that member
      (a member that is a function -> the value it returns;
       a member the analyser cannot read -> unknown, not none)
  R2  a class body is not a statement list
      (the class body is blanked before the assignment scans read the file)
  R3  the statement vocabulary is complete
      (the KEYWORDS role map replaces RESERVED_WORDS and CHAIN_BREAKERS;
       with is an owner; a keyword is never a free name)
  R4  a declaration is not a property assignment
      (isDeclaration reads the match itself — the chain begins with the keyword;
       a keyword resolves to unknown, never unreadable)

the fails-before proof (in a copy of the tree, the working tree never touched):
  npx vitest run src/lib/__tests__/github.test.ts --reporter=dot
  Tests  20 failed | 477 passed (497)
  the failing names are exactly the 22 new regressions MINUS 23-H42a and 23-H42b

WHY 20 AND NOT 22 — 23-H42 is an arrow method that returns the holder, and that shape was
ALREADY refused on the Scope 3c base: an arrow is a member the analyser CAN read, so Scope 3c's
carrier test already resolved the value it returns. A regression that cannot fail before the
fix cannot prove the fix. The specialist kept the table the specification fixed rather than
substitute a shape, and the count is reported as it measured: 20 new holes closed, and the two
rows of 23-H42 are a permanent pin on a shape the previous scope closed.

the battery (every probe copied in, run, deleted — none left in the repository):
  probe-23v      8 rows   0 written   V2 (with) moved written -> refused
  probe-23u     18 rows   0 written   U9, U18 moved written -> refused
  probe-23w2    10 rows   0 written   W1, W2, W4, W6, W7, W10 moved; W8 was already refused
  probe-23x      6 rows   0 written   X1, X6 moved — the layout no longer decides
  probe-23ab    10 rows   2 written   AB1, AB2, AB4, AB5, AB6, AB9 moved;
                                        AB3 (the ordinary log) and AB8 (the class write) stay
  probe-23y     15 rows   0 written   unchanged
  probe-23z     18 rows   1 written   unchanged — Z17 (the clone control)
  probe-23q     12 rows   1 written   unchanged — Q11 (the class write)
  probe-23p     12 rows   0 written   unchanged
  probe-23t      4 rows   2 written   unchanged — R3, R4 (the read side)
  probe-23w     24 rows   0 written   unchanged
  probe-23m     10 rows   0 written   unchanged
  probe-23s     60 rows   0 divergences   0 changed verdicts vs the Scope 3c tree
  probe-23b     27 rows   27 / 27 green
  probe-23      45 rows   45 / 45 green
  the shipped writer suite   497 passed (475 shipped + 22 new)

17 rows moved, all from written to refused, all of them the holes the scope names.

the gates:
  npm run lint                                  exit 0
  npx tsc -p tsconfig.check.json --noEmit        exit 0
  npx vitest run src/lib/__tests__/github.test.ts  497 passed (497), exit 0

the two shipped pins the first landing flipped are green again:
  21-H7b  const [e]=[other];e.removeAttribute('alt')
  22-H3o  const [u]=[Object.assign];u(other,{alt:''})
```

**The two pins are green because the root cause was fixed, not because the expectation was
changed.** The property-assignment scan read a **declaration** as a write — the chain source
accepts a computed member, so `const [e]=[other]` matched the chain `const [e]` with the receiver
text `const`, and the guard looked **behind** the match while the match **starts at** the keyword.
The guard now reads the match itself, and a keyword the resolver is handed is **not a runtime
chain** → `unknown` (the dangerous surface only), never `unreadable` (every method).

## Scope 3h — the method body the analyser never read

**2026-11-29.** The CTO measured a fail-closed false positive that the Scope 3d landing introduced, and
traced it to its root cause in the writer.

```
the probe:   probe-23ai.test.ts  — 8 rows + the 3 parity controls
the trees:  1. the Scope 3c base (the writer before Scope 3d)
            2. the Scope 3c + 3d tree (the writer now in the repository)

the rows:
  id  the shape                                the benign twin    3c base    3c + 3d
  AI1 the object-literal method                a FREE name       written    REFUSED
  AI2 the object-literal method                a NAMED other     written    refused
  AI3 the object-literal method, in place      a FREE name       written    REFUSED
  AI4 the class method                         a FREE name       written    REFUSED
  AI5 the class method                         a NAMED other     written    refused
  AI6 the arrow method                         a FREE name       refused    written
  AI7 the arrow method                         a NAMED other     refused    refused
  AI8 the ordinary log through the method      a FREE name       written    written

  the controls (the direct forms every holder must agree with):
  C1  the patched element                      refused
  C2  a NAMED other element                    refused
  C3  a FREE name                              written
```

**The two spellings of one method disagree.** The arrow and the method shorthand are the same
method in two spellings; after Scope 3d the shorthand is refused where the arrow is written.
The free-name convention (row 99 of `.ai/RISKS.md`) and the parity invariant say the benign twin
must be **written**, exactly like the direct form C3.

**The root cause, in the writer.** `literalMembers` registers a method shorthand as a member the
analyser cannot read (`unreadable.add(name)`), `classMembers` does the same for a class method,
`applyMember` turns an unreadable member into `{ kind: 'unknown' }`, and `applyCall` returns that
unknown as it is — so the body is never analysed and the call fails closed on the dangerous surface.
An arrow is a **value** member (`members.set`), so `resolve` reads it; the shorthand is the only
spelling that never reaches the body. Scope 3d’s rule R1 said *the call of a member is the call of
that member — resolve the member first*; the landing implemented the **fallback** (an unreadable
member → `unknown`) instead of the **rule** (read the member).

**The house already has the mechanism.** `literalMethods` and `classMethods` parse a method body,
`ScriptFunctions.resolve(callee)` resolves `o.m`, `C.m` and `new C().m`, and `elementBindings`
**already binds a method’s parameters** at the call site through `scriptFunctions.resolve`.

**The consequence, measured on the real route.** The route oracle answers **9 reds** on the
Scope 3c+3d tree: eight are the open Scope 3e / 3f / 3g holes (correct), and one is
`route-23-H7-benign-the-method-returns-another-value` — a **benign twin** that now answers **400**
where the harness expects **200**. A legitimate script that writes to another element makes the
writer refuse a safe fix.

**Scope 3h** closes it at the root cause: a method is a function the analyser can read, the call
of a method is the call of that function, its parameters are bound by the same rules as any other
function’s parameters (a parameter the analyser cannot bind is an unknown holder), and the ordinary
surface stays open. Eight regression pairs, `23-H115a` … `23-H122b`. The shipped benign twins use
the **named** other element and stay refused.

## Scope 3f — the provider interruption and the partial landing

**2026-11-29.** The Scope 3f specialist was cut off by a provider error (HTTP 429) after landing
the parameter-list region. The CTO measured the tree as it stood:

```
the partial landing:  src/lib/github.ts  +532 / -117 against HEAD
                       (the Scope 3d landing was +362 / -63)
                       the diff against the Scope 3d landing: partial-3f.diff (6 hunks, 463 lines)

the writer suite on the partial tree:
  npx vitest run src/lib/__tests__/github.test.ts --reporter=dot
  Tests  8 failed | 489 passed (497)

the eight are the rest-parameter family, and every one of them is written where the shipped
expectation is refused:
  21-W2a  21-W2b  21-W2c  21-W2e  21-W2f  21-W2h
  21-H34a  22-H3e
```

**The cause is one line the specialist had not reached.** `FUNCTION_DECLARATION_PATTERN` was
rewritten to stop at the opening parenthesis and lost its parameter capture, but its **other**
consumer — `ScriptFunctions` — still reads `match[2]`:

```
this.functions.set(name, { parameters: parameterNames(match[2] ?? ''), body });
```

`match[2]` is now `undefined`, so a declared function has **no parameters**, the call-site binder
binds nothing, the parameter falls back to the free-name convention, and the write reads as another
value — written instead of refused. The same constructor also computes the body from the old offset
(the match now ends at the `(`), and `FUNCTION_ASSIGNMENT_PATTERN` moved its capture groups, so
line 4162 reads the wrong groups. The specialist was **resumed with this diagnosis**; the shipped
suite must be back to **497 / 497** before the scope continues.

### The Scope 3f landing, and the CTO's correction (2026-11-29)

| Check | Result |
|---|---|
| the shipped writer suite | **553 / 553** — 425 shipped + 50 (Scope 3c) + 22 (Scope 3d) + 56 (Scope 3f: 26 pairs from the scope + the two pairs the CTO added) |
| `npm run lint` | **exit 0** — eslint clean |
| `npx tsc -p tsconfig.check.json --noEmit` | **exit 0** |
| the fails-before proof (the specialist's, in a copy of the tree) | **42 failed / 507 passed (549)** — the 42 are 21 of the scope's 26 pairs; **no shipped regression failed**. The ten new tests that did not fail are named with the probe row that proves the shape was already closed on the base |
| the probe battery on the final tree | `probe-23ae` **18 / 18** · `probe-23af` **14 / 16** (A3 and B4 written — the controls) · `probe-23ag` **10 / 10** · `probe-23ah` **6 / 20** (the H5 and H6 rows of the review are refused; H2, H3 and H4 wait for Scopes 3g and 3e) · `probe-23aa` **3 / 12** · `probe-23ac` **2 / 12** · `probe-23ad` **7 / 8** · `probe-23ab` **7 / 10** · `probe-23u` **17 / 18** · `probe-23v` **8 / 8** · `probe-23w` **24 / 24** · `probe-23w2` **10 / 10** · `probe-23x` **6 / 6** · `probe-23q` **11 / 12** · `probe-23t` **1 / 4** · `probe-23m` **10 / 10** · `probe-23y` **15 / 15** · `probe-23z` **17 / 18** (Z17, the clone control) · `probe-23ai` **6 / 8** (Scope 3h's rows) · `probe-23aj` **10 rows** · `probe-23ak` **8 rows** |
| the wide parity matrix (`probe-23s`) | **60 rows, 48 refused, 12 written — 0 divergences** against the Scope 3d baseline; the 12 written rows are the **free-name** target, which the free-name convention (row 99) requires |
| the one movement against the specialist's tree | `probe-23u` **U14** (the write on the collection a default parameter holds) moved **refused → written**. The CTO measured it on three trees: the direct form, the overridden-default form and the parameter-without-default form are **written** on every tree, and the write reaches **no element** at runtime. The refusal was an artefact of the truncated default (RC-5's bug), and the move is a **correction** — recorded in RISKS row 116 and pinned by `23-H106` |

### The Scope 3h landing, and the CTO's independent verification (2026-11-30)

| Check | Result |
|---|---|
| the shipped writer suite | **569 / 569** — the 553 of the Scope 3f tree **+ 16** (the 8 pairs `23-H115a` … `23-H122b`) |
| `npm run lint` | **exit 0** — eslint clean |
| `npx tsc -p tsconfig.check.json --noEmit` | **exit 0** |
| the fails-before proof (the specialist's, in a copy of the tree) | **6 failed / 563 passed (569)** — the six are the harmful halves the scope closes; every benign half and the control passed before and after |
| the probe battery on the base and on the tree | **21 probes, 273 rows** — every probe exit **0** on both trees, and **exactly 3 rows moved**: `probe-23ai` AI1, AI3 and AI4 (the free-name benign twins) moved **refused → written**. The named-other twins (AI2, AI5, AI7) stayed **refused**, the control (AI8) stayed **written**, and **no row of any other probe moved** |
| the wide parity matrix (`probe-23s`) | **60 rows, 0 divergences** |
| the real-route oracle | **45 cases — 39 passed, 6 failed**; the 6 reds are exactly the two open scopes (Scope 3e: H9, H10, H11, H13; Scope 3g: H12, H14). `route-23-H7-benign-the-method-returns-another-value` moved **400 → 200**; `route-23-H16-accepted-the-free-name-callback-is-refused` answers **400** (the accepted residual, RISKS row 117); `route-23-H18-*` and `route-23-H19-*` answer **400 / 200 / 200** |
| the residual the oracle found | the **free-name twin of the callback family** answered **200** on the Scope 3c+3d tree and answers **400** since the Scope 3f landing. **No shipped regression pins it**, so the writer suite stayed green. The CTO accepted it (RISKS row 117) and corrected the oracle's expectation to record the product's answer |

### The Scope 3g landing, and the CTO's independent verification (2026-12-20)

| Check | Result |
|---|---|
| the shipped writer suite | **585 / 585** — the 569 of the Scope 3h tree **+ 16** (the 8 pairs `23-H107a` … `23-H114b`) |
| `npm run lint` | **exit 0** — eslint clean |
| `npx tsc -p tsconfig.check.json --noEmit` | **exit 0** |
| the probe battery | green on both trees; `probe-23ah` H2a/H2b/H2c/H4a-e moved **written → refused** (the eight Scope 3g shapes). The rows still written are exactly the Scope 3e family and the accepted controls |
| the real-route oracle | **45 cases — 41 passed, 4 failed.** Scope 3g's two reds moved **200 → 400** (green). The four reds that remain are exactly Scope 3e (H9, H10, H11, H13) |
| the fails-before proof | the eight Scope 3g shapes were measured `written / written` on the shipped tree and the Scope 3c tree before the landing (pre-existing), and are now refused |

### The Scope 3e landing, and the CTO's independent verification (2026-12-20)

| Check | Result |
|---|---|
| the shipped writer suite | **647 / 647** — the 585 of the Scope 3g tree **+ 62** (the 31 pairs `23-H48a` … `23-H78b`) |
| `npm run lint` | **exit 0** — eslint clean |
| `npx tsc -p tsconfig.check.json --noEmit` | **exit 0** |
| the fails-before proof | **48 failed / 599 passed (647)** — the 48 are the new regressions that prove the fix; the 14 that did not fail are the AD string/comment/template-literal/real-assignment pins, which were never holes (the assignment scanner never matched inside a string, a comment or a template literal). **Zero shipped flips** |
| the probe battery | green; `probe-23ah` **20/20 refused** (H3a-f flipped), `probe-23aa` **12/12 refused** (AA1-AA11 flipped), `probe-23ac` AC4/AC10 stay **written** (the spec requires it), `probe-23ad` **8/8 refused** (AD7 flipped). Every other row matches the Scope 3g tree |
| the real-route oracle | **45 cases — 45 passed, 0 failed. No red remains.** The four Scope 3e reds (H9, H10, H11, H13) moved **200 → 400**; their benign twins stay **200** |
| the parity invariant | the wide parity matrix `probe-23s` **60 rows, 0 divergences**; the free-name convention is untouched (a free-name head stays free, row 99) |
