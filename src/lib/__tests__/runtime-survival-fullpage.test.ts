// Tests for the full-page reproduction (structural fix phase 2). The check
// renders the repository's real page — the file the fix lands in, with the fix
// applied — and runs its own scripts the way the customer's browser does. These
// prove the four edges the twenty-eighth review measured on the synthetic-target
// module path are closed here: a linked module with a subdirectory import runs
// (SR28-H2), a deferred mutation is waited for (SR28-H1), a classic script is not
// misrouted as a module (SR28-H3), and a mutation gated on page context fires
// (SR28-H4). A benign twin proves the read-back does not over-refuse.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'node:fs';
import type { Browser } from 'playwright';
import { chromium } from 'playwright';
import { resolveChromiumExecutable } from '@/lib/fix-verification';
import { verifyRuntimeSurvival, type RuntimeSurvivalPage } from '@/lib/runtime-survival';

function browserAvailable(): boolean {
  try {
    const bundled = chromium.executablePath();
    if (bundled && fs.existsSync(bundled)) return true;
  } catch {
    // fall through to the system browser
  }
  return !!resolveChromiumExecutable();
}

// The original element and the fix (image-alt: the fix adds alt="Photo").
const ELEMENT = '<img id="target" class="card" src="x">';
const FIX = '<img id="target" class="card" src="x" alt="Photo">';

const input = {
  id: 'v1',
  ruleId: 'image-alt',
  elementHtml: ELEMENT,
  remediationCode: FIX,
};

// The patched page the check renders: the fixed element plus a linked module that
// imports a subdirectory file (the shape SR28-H2 measured).
function pageWith(moduleBody: string): RuntimeSurvivalPage {
  return {
    path: 'index.html',
    content:
      '<!doctype html><html><head><meta charset="utf-8"></head><body>' +
      FIX +
      '<script type="module" src="./assets/app.js"></script>' +
      '</body></html>',
    files: new Map<string, string>([
      ['assets/app.js', "import { mutate } from '../lib/mutate.js';\n" + moduleBody],
      ['lib/mutate.js', 'export function mutate(img){ if (img) { /* set by the test */ } }'],
    ]),
  };
}

describe.skipIf(!browserAvailable())('verifyRuntimeSurvival: full-page reproduction', () => {
  let browser: Browser;

  beforeAll(async () => {
    browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-gpu'] });
  }, 60_000);

  afterAll(async () => {
    await Promise.race([
      Promise.resolve(browser?.close()).catch(() => {}),
      new Promise(resolve => setTimeout(resolve, 8_000)),
    ]);
  }, 12_000);

  it('a linked module with a subdirectory import that removes the fix is measured destroyed', async () => {
    const page = pageWith("mutate(document.querySelector('#target'));");
    // The imported file performs the removal.
    page.files.set('lib/mutate.js', "export function mutate(img){ if (img) img.removeAttribute('alt'); }");
    const verdict = await verifyRuntimeSurvival(browser, input, [], 500, page);
    expect(verdict.status).toBe('destroyed');
    expect(verdict.destroyedAttributes).toContain('alt');
  }, 30_000);

  it('a benign module that leaves the fix alone is measured survived', async () => {
    const page = pageWith("mutate(document.querySelector('#target'));");
    // The imported file touches an unrelated attribute, not the fix's alt.
    page.files.set('lib/mutate.js', "export function mutate(img){ if (img) img.setAttribute('loading','lazy'); }");
    const verdict = await verifyRuntimeSurvival(browser, input, [], 500, page);
    expect(verdict.status).toBe('survived');
  }, 30_000);

  it('a mutation gated on page context (a sibling) fires in the full page (SR28-H4)', async () => {
    const page: RuntimeSurvivalPage = {
      path: 'index.html',
      content:
        '<!doctype html><html><head><meta charset="utf-8"></head><body>' +
        '<div id="gate"></div>' +
        FIX +
        '<script type="module" src="./assets/app.js"></script>' +
        '</body></html>',
      files: new Map<string, string>([
        [
          'assets/app.js',
          "const gate = document.querySelector('#gate');" +
            "if (gate) { gate.textContent = 'x'; document.querySelector('#target').removeAttribute('alt'); }",
        ],
      ]),
    };
    const verdict = await verifyRuntimeSurvival(browser, input, [], 500, page);
    expect(verdict.status).toBe('destroyed');
  }, 30_000);

  it('a classic script that removes the fix is measured destroyed (not misrouted as a module)', async () => {
    const page: RuntimeSurvivalPage = {
      path: 'index.html',
      content:
        '<!doctype html><html><head><meta charset="utf-8"></head><body>' +
        FIX +
        // A classic script that merely mentions the word "import" in a string —
        // the broad syntax test would misroute it as a module (SR28-H3). In the
        // full page it runs as a classic script and removes the fix.
        "<script>var note = 'import export'; document.querySelector('#target').removeAttribute('alt');</script>" +
        '</body></html>',
      files: new Map(),
    };
    const verdict = await verifyRuntimeSurvival(browser, input, [], 500, page);
    expect(verdict.status).toBe('destroyed');
  }, 30_000);

  it('a page whose scripts do not touch the fix survives', async () => {
    const page: RuntimeSurvivalPage = {
      path: 'index.html',
      content:
        '<!doctype html><html><head><meta charset="utf-8"></head><body>' +
        FIX +
        "<script>document.querySelector('#target').setAttribute('loading','lazy');</script>" +
        '</body></html>',
      files: new Map(),
    };
    const verdict = await verifyRuntimeSurvival(browser, input, [], 500, page);
    expect(verdict.status).toBe('survived');
  }, 30_000);

  // The SR27-H1 module pins (p13 static-import, p15 dynamic-import) re-aimed at
  // the page: the synthetic-target module path's settle did not wait for a module
  // to evaluate (SR28-H1), so those pins were flaky under load. The full page's
  // settle (network idle + a bounded drain) waits for the module graph, so the
  // module runs and the read-back sees the loss — deterministically.
  const MODULE_DESTROY = "export function destroy(img){ img.removeAttribute('alt'); }";

  it('destroys the fix via a static-import module in the page (SR27-H1 p13)', async () => {
    const page: RuntimeSurvivalPage = {
      path: 'index.html',
      content:
        '<!doctype html><html><head><meta charset="utf-8"></head><body>' +
        FIX +
        '<script type="module">import { destroy } from "./mod.js"; destroy(document.querySelector("#target"));</script>' +
        '</body></html>',
      files: new Map([['mod.js', MODULE_DESTROY]]),
    };
    const verdict = await verifyRuntimeSurvival(browser, input, [], 500, page);
    expect(verdict.status, `expected destroyed, got ${verdict.status} (${verdict.reason})`).toBe('destroyed');
  }, 30_000);

  it('destroys the fix via a dynamic-import module in the page (SR27-H1 p15)', async () => {
    const page: RuntimeSurvivalPage = {
      path: 'index.html',
      content:
        '<!doctype html><html><head><meta charset="utf-8"></head><body>' +
        FIX +
        '<script type="module">import("./mod.js").then(function(m){ m.destroy(document.querySelector("#target")); });</script>' +
        '</body></html>',
      files: new Map([['mod.js', MODULE_DESTROY]]),
    };
    const verdict = await verifyRuntimeSurvival(browser, input, [], 500, page);
    expect(verdict.status, `expected destroyed, got ${verdict.status} (${verdict.reason})`).toBe('destroyed');
  }, 30_000);

  // The twenty-ninth review's four fail-opens, all one theme: when the page's
  // script does not run in the probe (or the wrong element is read), the read-back
  // must not report `survived`. Each is pinned harmful + a benign twin.

  it('fails closed when the page declares a <base> the sandbox cannot reproduce (SR29-H1)', async () => {
    const page: RuntimeSurvivalPage = {
      path: 'index.html',
      content:
        '<!doctype html><html><head><base href="sub/"><meta charset="utf-8"></head><body>' +
        FIX +
        '<script type="module" src="app.js"></script>' +
        '</body></html>',
      files: new Map([
        ['sub/app.js', "import { mutate } from './lib/mut.js';\nmutate(document.querySelector('#target'));"],
        ['sub/lib/mut.js', "export function mutate(img){ if (img) img.removeAttribute('alt'); }"],
      ]),
    };
    const verdict = await verifyRuntimeSurvival(browser, input, [], 500, page);
    expect(verdict.status, `expected unverified, got ${verdict.status} (${verdict.reason})`).toBe('unverified');
  }, 30_000);

  it('fails closed when the page declares a <base> spelled with a slash (SR30-L1)', async () => {
    const page: RuntimeSurvivalPage = {
      path: 'index.html',
      content:
        '<!doctype html><html><head><base/x href="sub/"><meta charset="utf-8"></head><body>' +
        FIX +
        '<script type="module" src="app.js"></script>' +
        '</body></html>',
      files: new Map([
        // A benign root `app.js` is what the sandbox loads — the ignored base makes
        // `app.js` resolve to the root, so the abort filter does not fire and only
        // the `<base>` detection can catch the slash spelling. At the customer the
        // honoured base loads the malicious `sub/app.js` instead (the fix lost).
        ['app.js', 'export const rootApp = true;'],
        ['sub/app.js', "import { mutate } from './lib/mut.js';\nmutate(document.querySelector('#target'));"],
        ['sub/lib/mut.js', "export function mutate(img){ if (img) img.removeAttribute('alt'); }"],
      ]),
    };
    const verdict = await verifyRuntimeSurvival(browser, input, [], 500, page);
    // The HTML tokenizer treats `<base` followed by `/` as a base element, so the
    // runtime detection's character class includes `/` (aligned with the static
    // predictor's `/<base[\s/>]/i`).
    expect(verdict.status, `expected unverified, got ${verdict.status} (${verdict.reason})`).toBe('unverified');
  }, 30_000);

  it('serves an upper-case .JS module as JavaScript and measures it destroyed (SR29-H2)', async () => {
    const page: RuntimeSurvivalPage = {
      path: 'index.html',
      content:
        '<!doctype html><html><head><meta charset="utf-8"></head><body>' +
        FIX +
        '<script type="module" src="./App.JS"></script>' +
        '</body></html>',
      files: new Map([
        ['App.JS', "import { mutate } from './lib/mut.js';\nmutate(document.querySelector('#target'));"],
        ['lib/mut.js', "export function mutate(img){ if (img) img.removeAttribute('alt'); }"],
      ]),
    };
    const verdict = await verifyRuntimeSurvival(browser, input, [], 500, page);
    expect(verdict.status, `expected destroyed, got ${verdict.status} (${verdict.reason})`).toBe('destroyed');
  }, 30_000);

  it('keeps the fix for a benign upper-case .JS module (SR29-H2 twin)', async () => {
    const page: RuntimeSurvivalPage = {
      path: 'index.html',
      content:
        '<!doctype html><html><head><meta charset="utf-8"></head><body>' +
        FIX +
        '<script type="module" src="./App.JS"></script>' +
        '</body></html>',
      files: new Map([
        ['App.JS', "import { tag } from './lib/tag.js';\ntag(document.querySelector('#target'));"],
        ['lib/tag.js', "export function tag(img){ if (img) img.setAttribute('loading','lazy'); }"],
      ]),
    };
    const verdict = await verifyRuntimeSurvival(browser, input, [], 500, page);
    expect(verdict.status, `expected survived, got ${verdict.status} (${verdict.reason})`).toBe('survived');
  }, 30_000);

  it('decodes a percent-encoded script name and measures it destroyed (SR29-H3)', async () => {
    const page: RuntimeSurvivalPage = {
      path: 'index.html',
      content:
        '<!doctype html><html><head><meta charset="utf-8"></head><body>' +
        FIX +
        '<script type="module" src="./my app.js"></script>' +
        '</body></html>',
      files: new Map([
        ['my app.js', "import { mutate } from './my lib/mut.js';\nmutate(document.querySelector('#target'));"],
        ['my lib/mut.js', "export function mutate(img){ if (img) img.removeAttribute('alt'); }"],
      ]),
    };
    const verdict = await verifyRuntimeSurvival(browser, input, [], 500, page);
    expect(verdict.status, `expected destroyed, got ${verdict.status} (${verdict.reason})`).toBe('destroyed');
  }, 30_000);

  it('keeps the fix for a benign percent-encoded script name (SR29-H3 twin)', async () => {
    const page: RuntimeSurvivalPage = {
      path: 'index.html',
      content:
        '<!doctype html><html><head><meta charset="utf-8"></head><body>' +
        FIX +
        '<script type="module" src="./my app.js"></script>' +
        '</body></html>',
      files: new Map([
        ['my app.js', "import { tag } from './my lib/tag.js';\ntag(document.querySelector('#target'));"],
        ['my lib/tag.js', "export function tag(img){ if (img) img.setAttribute('loading','lazy'); }"],
      ]),
    };
    const verdict = await verifyRuntimeSurvival(browser, input, [], 500, page);
    expect(verdict.status, `expected survived, got ${verdict.status} (${verdict.reason})`).toBe('survived');
  }, 30_000);

  it('fails closed when a mutation is deferred past the settle window (SR29-H4)', async () => {
    const page: RuntimeSurvivalPage = {
      path: 'index.html',
      content:
        '<!doctype html><html><head><meta charset="utf-8"></head><body>' +
        FIX +
        '<script type="module">import { arm } from "./lib/mut.js"; arm(document.querySelector("#target"));</script>' +
        '</body></html>',
      files: new Map([
        ['lib/mut.js', 'export function arm(img){ setTimeout(function(){ img.removeAttribute("alt"); }, 2500); }'],
      ]),
    };
    const verdict = await verifyRuntimeSurvival(browser, input, [], 500, page);
    // The security property is "not survived": the deferred mutation is either
    // still pending at the read-back (`unverified`, the settle window shorter than
    // 2500 ms) or it landed during a slow settle and the read-back sees the loss
    // (`destroyed`). Both refuse the fix; only `survived` would be the hole.
    expect(verdict.status, `expected not survived, got ${verdict.status} (${verdict.reason})`).not.toBe('survived');
  }, 30_000);

  it('fails closed when a recurring interval has not fired at the read-back (SR29-H4 interval family)', async () => {
    const page: RuntimeSurvivalPage = {
      path: 'index.html',
      content:
        '<!doctype html><html><head><meta charset="utf-8"></head><body>' +
        FIX +
        '<script type="module">import { arm } from "./lib/mut.js"; arm(document.querySelector("#target"));</script>' +
        '</body></html>',
      files: new Map([
        ['lib/mut.js', 'export function arm(img){ setInterval(function(){ img.removeAttribute("alt"); }, 5000); }'],
      ]),
    };
    const verdict = await verifyRuntimeSurvival(browser, input, [], 500, page);
    // The interval's first tick (5000 ms) is past the settle window, so it has not
    // fired at the read-back: unlanded work, fail closed (not `survived`).
    expect(verdict.status, `expected not survived, got ${verdict.status} (${verdict.reason})`).not.toBe('survived');
  }, 30_000);

  it('keeps the fix for a benign interval that fires inside the settle window (SR29-H4 interval twin)', async () => {
    const page: RuntimeSurvivalPage = {
      path: 'index.html',
      content:
        '<!doctype html><html><head><meta charset="utf-8"></head><body>' +
        FIX +
        '<script type="module">import { arm } from "./lib/mut.js"; arm(document.querySelector("#target"));</script>' +
        '</body></html>',
      files: new Map([
        ['lib/mut.js', 'export function arm(img){ setInterval(function(){ img.setAttribute("loading","lazy"); }, 150); }'],
      ]),
    };
    const verdict = await verifyRuntimeSurvival(browser, input, [], 500, page);
    expect(verdict.status, `expected survived, got ${verdict.status} (${verdict.reason})`).toBe('survived');
  }, 30_000);

  it('keeps the fix when a deferred mutation lands inside the settle window and is benign (SR29-H4 twin)', async () => {
    const page: RuntimeSurvivalPage = {
      path: 'index.html',
      content:
        '<!doctype html><html><head><meta charset="utf-8"></head><body>' +
        FIX +
        '<script type="module">import { arm } from "./lib/mut.js"; arm(document.querySelector("#target"));</script>' +
        '</body></html>',
      files: new Map([
        ['lib/mut.js', 'export function arm(img){ setTimeout(function(){ img.setAttribute("loading","lazy"); }, 200); }'],
      ]),
    };
    const verdict = await verifyRuntimeSurvival(browser, input, [], 500, page);
    expect(verdict.status, `expected survived, got ${verdict.status} (${verdict.reason})`).toBe('survived');
  }, 30_000);

  // SR30-M2: the pending-callback proxy counts timers, but a mutation deferred
  // through an `animationend` / `transitionend` / Web-Animations `onfinish` event
  // fires on the document timeline, not through a wrapped timer. The divergence
  // check now also counts a finite animation or transition still running at the
  // read-back — its end event (and any mutation deferred through it) has not fired.
  it('fails closed when a mutation is deferred through a running animation (SR30-M2)', async () => {
    const page: RuntimeSurvivalPage = {
      path: 'index.html',
      content:
        '<!doctype html><html><head><meta charset="utf-8">' +
        '<style>@keyframes ag { from { opacity: 1; } to { opacity: 0.9; } } #target { animation: ag 2500ms linear; }</style>' +
        '</head><body>' +
        FIX +
        '<script type="module">import { arm } from "./lib/mut.js"; arm(document.querySelector("#target"));</script>' +
        '</body></html>',
      files: new Map([
        [
          'lib/mut.js',
          'export function arm(img){ if (img) img.addEventListener("animationend", function(){ img.removeAttribute("alt"); }); }',
        ],
      ]),
    };
    const verdict = await verifyRuntimeSurvival(browser, input, [], 500, page);
    // The 2500 ms animation is still running at the ~1.5 s read-back, so its
    // `animationend` (and the mutation through it) has not landed: not `survived`.
    expect(verdict.status, `expected not survived, got ${verdict.status} (${verdict.reason})`).not.toBe('survived');
  }, 30_000);

  it('keeps the fix when an animation finished inside the settle window is benign (SR30-M2 twin)', async () => {
    const page: RuntimeSurvivalPage = {
      path: 'index.html',
      content:
        '<!doctype html><html><head><meta charset="utf-8">' +
        '<style>@keyframes ag2 { from { opacity: 1; } to { opacity: 0.9; } } #target { animation: ag2 200ms linear; }</style>' +
        '</head><body>' +
        FIX +
        '<script type="module">import { arm } from "./lib/mut.js"; arm(document.querySelector("#target"));</script>' +
        '</body></html>',
      files: new Map([
        [
          'lib/mut.js',
          'export function arm(img){ if (img) img.addEventListener("animationend", function(){ img.setAttribute("loading","lazy"); }); }',
        ],
      ]),
    };
    const verdict = await verifyRuntimeSurvival(browser, input, [], 500, page);
    // The 200 ms animation finished inside the settle window (its `animationend`
    // fired, benignly), so nothing is running at the read-back: `survived`.
    expect(verdict.status, `expected survived, got ${verdict.status} (${verdict.reason})`).toBe('survived');
  }, 30_000);
});