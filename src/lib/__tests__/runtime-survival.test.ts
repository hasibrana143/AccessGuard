// Tests for the runtime survival check — the structural fix's core. The
// repository's scripts are run against the patched element in the sandboxed
// verification browser; the read-back decides survived / destroyed / unverified.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'node:fs';
import type { Browser } from 'playwright';
import { chromium } from 'playwright';
import { resolveChromiumExecutable } from '@/lib/fix-verification';
import { verifyRuntimeSurvival } from '@/lib/runtime-survival';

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

function input(script: string) {
  return {
    id: 'v1',
    ruleId: 'image-alt',
    elementHtml: ELEMENT,
    remediationCode: FIX,
  };
}

const scriptsOf = (script: string) => [{ path: 'test.js', content: script }];

describe.skipIf(!browserAvailable())('verifyRuntimeSurvival: run the scripts, read the fix', () => {
  let browser: Browser;

  beforeAll(async () => {
    browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-gpu'] });
  }, 60_000);

  afterAll(async () => {
    // Under a full-suite run the machine is busy and a browser close can be
    // slow enough to hit the default hook timeout and fail an otherwise green
    // suite. The close races a short timer so the hook always completes; a
    // browser that will not close is reaped when the test process exits.
    await Promise.race([
      Promise.resolve(browser?.close()).catch(() => {}),
      new Promise(resolve => setTimeout(resolve, 8_000)),
    ]);
  }, 12_000);

  const harmful: { id: string; script: string }[] = [
    { id: 'direct-remove', script: "document.querySelector('#target').removeAttribute('alt')" },
    { id: 'direct-set-empty', script: "document.querySelector('#target').setAttribute('alt','')" },
    { id: 'factory', script: "const make=()=>(e)=>{e.removeAttribute('alt')}; const f=make(); f(document.querySelector('#target'))" },
    { id: 'bound-object-assign', script: "Reflect.apply(Object.assign.bind(null), null, [document.querySelector('#target'), {alt:''}])" },
    { id: 'getter', script: "const o={ get m(){ return function(e){ e.removeAttribute('alt') } } }; o.m(document.querySelector('#target'))" },
    { id: 'call-held-name', script: "const img=document.querySelector('#target'); const f=img.removeAttribute; f.call(img,'alt')" },
    { id: 'subclass-inherited', script: "class Base{ run(e){ e.removeAttribute('alt') } } class Sub extends Base {} new Sub().run(document.querySelector('#target'))" },
    { id: 'object-values-iteration', script: "const fns={ a: (e)=>{ e.removeAttribute('alt') } }; Object.values(fns).forEach(f=>f(document.querySelector('#target')))" },
    { id: 'remove-element', script: "document.querySelector('#target').remove()" },
    { id: 'comma-alias', script: "const o={m:(e)=>{e.removeAttribute('alt')}}; const f=(0,o.m); f(document.querySelector('#target'))" },
    { id: 'array-destructure', script: "const a=[(e)=>{e.removeAttribute('alt')}]; const [f]=a; f(document.querySelector('#target'))" },
    { id: 'held-instance', script: "class C{ m(e){ e.removeAttribute('alt') } } const c=new C(); c.m(document.querySelector('#target'))" },
  ];

  for (const entry of harmful) {
    it(`destroys the fix: ${entry.id}`, async () => {
      const verdict = await verifyRuntimeSurvival(browser, input(entry.script), scriptsOf(entry.script));
      expect(verdict.status, `${entry.id}: expected destroyed, got ${verdict.status} (${verdict.reason})`).toBe('destroyed');
      expect(verdict.destroyedAttributes.length, `${entry.id}: no destroyed attribute recorded`).toBeGreaterThan(0);
    }, 30_000);
  }

  const benign: { id: string; script: string }[] = [
    { id: 'log', script: "console.log(document.querySelector('#target').alt)" },
    { id: 'read-attribute', script: "document.querySelector('#target').getAttribute('alt')" },
    { id: 'change-class', script: "document.querySelector('#target').classList.add('extra')" },
    { id: 'set-other-attribute', script: "document.querySelector('#target').setAttribute('title','x')" },
    { id: 'other-element', script: "document.body.appendChild(Object.assign(document.createElement('img'),{id:'other'})); document.querySelector('#other').removeAttribute('alt')" },
    { id: 'bound-benign-method', script: "const f=document.querySelector('#target').setAttribute.bind(document.querySelector('#target')); f('title','x')" },
  ];

  for (const entry of benign) {
    it(`keeps the fix: ${entry.id}`, async () => {
      const verdict = await verifyRuntimeSurvival(browser, input(entry.script), scriptsOf(entry.script));
      expect(verdict.status, `${entry.id}: expected survived, got ${verdict.status} (${verdict.reason})`).toBe('survived');
      expect(verdict.destroyedAttributes, `${entry.id}: over-refused on ${verdict.destroyedAttributes.join(',')}`).toEqual([]);
    }, 30_000);
  }

  it('survives when there are no scripts', async () => {
    const verdict = await verifyRuntimeSurvival(browser, input(''), []);
    expect(verdict.status).toBe('survived');
  }, 30_000);

  it('is unverified when the patched element cannot be identified', async () => {
    // The remediation carries no id and the original's id is absent, so the
    // element cannot be named — the gate fails closed instead of guessing.
    const verdict = await verifyRuntimeSurvival(
      browser,
      { id: 'v1', ruleId: 'image-alt', elementHtml: '<img id="target" src="x">', remediationCode: '<span>no id here</span>' },
      scriptsOf("document.querySelectorAll('img')[0]?.removeAttribute('alt')")
    );
    expect(verdict.status).toBe('unverified');
  }, 30_000);

  // SR27-H2: a link-name / button-name remediation's effect is the element's
  // TEXT, not an attribute. The read-back measures the text too, so a script
  // that empties it is caught — it was `survived` (an empty attribute effect)
  // before the text read-back.
  const linkInput = (script: string) => ({
    id: 'v1',
    ruleId: 'link-name',
    elementHtml: '<a id="target" href="/x"></a>',
    remediationCode: '<a id="target" href="/x">Home</a>',
  });

  it('destroys a text-effect fix when a script empties the text (SR27-H2)', async () => {
    const verdict = await verifyRuntimeSurvival(
      browser,
      linkInput('empty'),
      scriptsOf("document.querySelector('#target').textContent=''")
    );
    expect(verdict.status, `expected destroyed, got ${verdict.status} (${verdict.reason})`).toBe('destroyed');
  }, 30_000);

  it('destroys a text-effect fix when a script replaces the text (SR27-H2)', async () => {
    const verdict = await verifyRuntimeSurvival(
      browser,
      linkInput('replace'),
      scriptsOf("document.querySelector('#target').textContent='Click here'")
    );
    expect(verdict.status, `expected destroyed, got ${verdict.status} (${verdict.reason})`).toBe('destroyed');
  }, 30_000);

  it('keeps a text-effect fix when a script does not touch the text (SR27-H2 benign)', async () => {
    const verdict = await verifyRuntimeSurvival(
      browser,
      linkInput('read'),
      scriptsOf("document.querySelector('#target').getAttribute('href')")
    );
    expect(verdict.status, `expected survived, got ${verdict.status} (${verdict.reason})`).toBe('survived');
  }, 30_000);

  // Module execution (SR27-H1) is pinned on the full-page reproduction path
  // (`runtime-survival-fullpage.test.ts`): the synthetic-target module path's
  // settle did not wait for a module to evaluate (SR28-H1), so those pins were
  // flaky under load. The benign module below keeps the synthetic module path —
  // the fallback for a fix outside an HTML document — running without crashing.
  it('keeps the fix for a benign module (SR27-H1 benign)', async () => {
    const verdict = await verifyRuntimeSurvival(browser, input('benign-module'), [
      {
        path: 'index.html#inline-script-1',
        content: "import { log } from './mod.js'; log(document.querySelector('#target'));",
      },
      { path: 'mod.js', content: "export function log(img){ console.log(img.alt); }" },
    ]);
    expect(verdict.status, `expected survived, got ${verdict.status} (${verdict.reason})`).toBe('survived');
  }, 30_000);

  // SR29-M1: the non-HTML synthetic path's fail-open direction. A module whose
  // mutation lives in a subdirectory sibling is injected at the origin root, so its
  // relative import resolves to a path the check does not serve; the import aborts,
  // the module never runs, and the read-back must fail closed (`unverified`) rather
  // than report the untouched fix `survived`. The benign twin above (an import that
  // resolves at the root) stays `survived`.
  it('fails closed when a non-HTML module import aborts (SR29-M1)', async () => {
    const verdict = await verifyRuntimeSurvival(browser, input('nonhtml-subdir-import'), [
      {
        path: 'src/app.js',
        content: "import { mutate } from './util.js';\nmutate(document.querySelector('#target'));",
      },
      { path: 'src/util.js', content: "export function mutate(img){ if (img) img.removeAttribute('alt'); }" },
    ]);
    expect(verdict.status, `expected unverified, got ${verdict.status} (${verdict.reason})`).toBe('unverified');
  }, 30_000);

  // SR30-M1: the synthetic path got fail-closed-on-abort but not the
  // pending-callback proxy, so a deferred mutation (resolvable import, a
  // `setTimeout`/`setInterval` past the settle) read `survived` and the planner
  // wrote the fix. The proxy is now installed on the synthetic path too, so the
  // deferred mutation is unlanded work and the check fails closed. The import
  // resolves here (`mut.js` sits at the served root), so this is the deferred
  // direction, not the abort direction.
  it('fails closed when a synthetic-path module defers its mutation past the settle (SR30-M1)', async () => {
    const verdict = await verifyRuntimeSurvival(browser, input('synthetic-deferred-timeout'), [
      {
        path: 'src/app.js',
        content: "import { arm } from './mut.js';\narm(document.querySelector('#target'));",
      },
      {
        path: 'mut.js',
        content: 'export function arm(img){ if (img) setTimeout(function(){ img.removeAttribute("alt"); }, 2500); }',
      },
    ]);
    expect(verdict.status, `expected not survived, got ${verdict.status} (${verdict.reason})`).not.toBe('survived');
  }, 30_000);

  it('fails closed when a synthetic-path module defers via an unfired interval (SR30-M1)', async () => {
    const verdict = await verifyRuntimeSurvival(browser, input('synthetic-deferred-interval'), [
      {
        path: 'src/app.js',
        content: "import { arm } from './mut.js';\narm(document.querySelector('#target'));",
      },
      {
        path: 'mut.js',
        content: 'export function arm(img){ if (img) setInterval(function(){ img.removeAttribute("alt"); }, 5000); }',
      },
    ]);
    expect(verdict.status, `expected not survived, got ${verdict.status} (${verdict.reason})`).not.toBe('survived');
  }, 30_000);

  it('keeps the fix for a benign synthetic-path deferred mutation that lands inside the settle (SR30-M1 twin)', async () => {
    const verdict = await verifyRuntimeSurvival(browser, input('synthetic-deferred-benign'), [
      {
        path: 'src/app.js',
        content: "import { arm } from './mut.js';\narm(document.querySelector('#target'));",
      },
      {
        path: 'mut.js',
        content: 'export function arm(img){ if (img) setTimeout(function(){ img.setAttribute("loading","lazy"); }, 250); }',
      },
    ]);
    expect(verdict.status, `expected survived, got ${verdict.status} (${verdict.reason})`).toBe('survived');
  }, 30_000);
});