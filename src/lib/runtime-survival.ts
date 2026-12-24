// The runtime survival check — the second gate of the create-PR flow, and the
// structural answer to the whack-a-mole loop: instead of *predicting* statically
// whether a repository script will destroy the fix, this *measures* it. The
// repository's own scripts are run against the patched element in the sandboxed
// verification browser, and the browser's own DOM is read back: does the fix
// still hold?
//
// A script executes here exactly as it would in the customer's browser, so no
// spelling of "obtain a function" — a factory, a getter, a subclass, a bound
// method, a comma alias, an iteration — can hide from it. The read-back is the
// fix's own effect (the attributes the remediation adds or changes on the
// patched element), so a script that touches an unrelated attribute does not
// over-refuse.
//
// This is measure-don't-predict. The static writer (`src/lib/github.ts`) stays
// as the fast first line; this gate is the authority for what survives it.

import type { Browser, Page } from 'playwright';
import {
  buildVerificationDocument,
  createVerificationContext,
  targetElementId,
  targetElementTag,
  type VerificationAudit,
} from '@/lib/fix-verification';
import { parseHtmlTags, decodeHtmlEntities } from '@/lib/html-attributes';
import { visibleTextContent } from '@/lib/ast-patch';

export type RuntimeSurvivalStatus = 'survived' | 'destroyed' | 'unverified';

export interface RuntimeSurvivalVerdict {
  status: RuntimeSurvivalStatus;
  reason: string;
  /** The attributes a script removed or changed away from the fix's effect. */
  destroyedAttributes: string[];
}

export interface RuntimeSurvivalInput {
  id: string;
  ruleId: string;
  /** The element the fix targets, as it was before the fix. */
  elementHtml: string | null;
  /** The remediation — the patched element. Null or empty is unmeasurable. */
  remediationCode: string | null;
}

/**
 * One runtime script of the repository: the path it lives at and its content.
 * The path lets the check serve the repository's own modules so an ES module's
 * relative `import` resolves to the file it names (SR27-H1) — a script the
 * planner collected but could not place at a URL would not execute, and a module
 * that does not execute is a module whose mutation is never measured.
 */
export interface RuntimeScriptFile {
  path: string;
  content: string;
}

/**
 * The repository's real page for the full-page reproduction (structural fix
 * phase 2): the file the fix lands in, with the fix applied, plus the
 * repository's files the check may serve so the page's own `<script>` tags —
 * inline, classic, `type="module"`, and linked `src` — load and run the way the
 * customer's browser runs them. Rendering the real page, not a fragment, is what
 * closes the four fail-open edges the twenty-eighth review measured: a module is
 * a module the page loads (correct form), its imports resolve against the page's
 * own URLs, the settle waits for the graph, and a mutation sees the real page
 * context.
 */
export interface RuntimeSurvivalPage {
  /** The repository path of the page file (e.g. `index.html`). */
  path: string;
  /** The page's content with the fix applied. */
  content: string;
  /** The repository files the check may serve, by path — the linked scripts and
   *  module graph the page loads. Everything not named is still aborted. */
  files: Map<string, string>;
}

/**
 * A script that carries ES module syntax. `import` / `export` is a parse error
 * as a classic script, so such a script must be injected as a module and served
 * from a URL for its imports to resolve. The test is deliberately broad (the
 * words `import` / `export` anywhere): a classic script that merely mentions
 * them is still valid as a module, so the broad test never sends a real module
 * down the classic path — the only direction that loses a fix.
 */
const MODULE_SYNTAX = /\b(?:import|export)\b/;

/** The origin the module path serves the page and the repository's scripts from. */
const VERIFICATION_BASE_URL = 'http://accessguard-verification.invalid/';

/** How long the scripts are given to settle after the page loads. */
const DEFAULT_SETTLE_MS = 500;

/**
 * The hard bound on one fix's measurement (SR27-M1). A repository whose scripts
 * block — a busy-wait, a long synchronous loop — must not hold the one-of-two
 * verification semaphore for `scripts × candidates × the per-page timeout`. The
 * injection loop stops at this deadline and the fix is refused (`unverified`,
 * the safe direction), so the planning phase stays bounded.
 */
const FIX_DEADLINE_MS = 20_000;

/** The attribute map a single tag carries, lower-cased names, decoded values. */
function attributeMap(
  attributes: Array<{ name: string; value: string }>
): Map<string, string> {
  const map = new Map<string, string>();
  for (const attribute of attributes) {
    map.set(attribute.name.toLowerCase(), decodeHtmlEntities(attribute.value));
  }
  return map;
}

/** Normalise a text for comparison: collapse whitespace, trim. */
function normalizeText(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/**
 * The fix's effect: the attributes the patched element carries that the original
 * element did not, or carried with a different value. A script that undoes any
 * of these undoes the fix; a script that touches an unrelated attribute does not.
 */
function fixEffect(
  original: Map<string, string>,
  patched: Map<string, string>
): Map<string, string> {
  const effect = new Map<string, string>();
  for (const [name, value] of patched) {
    if (!original.has(name) || original.get(name) !== value) effect.set(name, value);
  }
  return effect;
}

/**
 * The files the module path serves (SR27-H1): the page under test — the
 * remediation, with the sandbox CSP — at the origin root, and every collected
 * script at its repository path, so a module's relative `import` resolves to the
 * repository's own file. An inline script's collected path carries a
 * `#fragment` marker; the fragment is dropped so the key is a pathname the route
 * handler can match. Everything the map does not name is still aborted.
 */
function moduleFileMap(remediationCode: string, scripts: RuntimeScriptFile[]): Map<string, string> {
  const files = new Map<string, string>();
  // The page under test carries the module CSP so the module's own-origin
  // imports load (SR27-H1); the sandbox still aborts every external request.
  files.set('', buildVerificationDocument(remediationCode, true));
  for (const script of scripts) {
    const pathname = (script.path.replace(/^\/+/, '').split('#')[0] ?? '').trim();
    if (pathname) files.set(pathname, script.content);
  }
  return files;
}

/**
 * The fix's effect, computed from the input alone: the attributes and text the
 * remediation establishes on the patched element over the original. The
 * full-page path reads this back after the page's own scripts have run — the
 * scripts execute during the page load, so there is no "before scripts" snapshot
 * to take; the expected values come from the remediation, not the browser.
 */
function fixEffectFromInput(input: RuntimeSurvivalInput): {
  attrs: Map<string, string>;
  text: string | null;
} {
  const original = input.elementHtml
    ? attributeMap(parseHtmlTags(input.elementHtml)[0]?.attributes ?? [])
    : new Map<string, string>();
  const patched = input.remediationCode
    ? attributeMap(parseHtmlTags(input.remediationCode)[0]?.attributes ?? [])
    : new Map<string, string>();
  const originalText = normalizeText(visibleTextContent(input.elementHtml ?? ''));
  const patchedText = normalizeText(visibleTextContent(input.remediationCode ?? ''));
  return {
    attrs: fixEffect(original, patched),
    text: patchedText !== originalText ? patchedText : null,
  };
}

/** The patched element's live attributes and text, by id then by kind. */
async function readTargetElement(
  page: Page,
  id: string | null,
  tag: string | null
): Promise<{ found: boolean; attrs: Map<string, string>; text: string }> {
  const result = await page.evaluate(
    ({ id, tag }: { id: string | null; tag: string | null }) => {
      const elements = Array.from(document.body.querySelectorAll('*')).filter(
        element => !['META', 'LINK', 'STYLE', 'SCRIPT', 'TITLE'].includes(element.tagName)
      );
      const topLevel = elements.filter(
        element => !elements.some(other => other !== element && other.contains(element))
      );
      let target: Element | null = null;
      if (id) {
        target = document.getElementById(id);
      } else {
        const sameKind = tag
          ? topLevel.filter(element => element.tagName.toLowerCase() === tag)
          : topLevel;
        target = sameKind.length === 1 ? (sameKind[0] ?? null) : null;
      }
      if (!target) return { found: false, attributes: {} as Record<string, string>, text: '' };
      const attributes: Record<string, string> = {};
      for (const attribute of Array.from(target.attributes)) {
        attributes[attribute.name.toLowerCase()] = attribute.value;
      }
      return { found: true, attributes, text: target.textContent ?? '' };
    },
    { id, tag }
  );
  return { found: result.found, attrs: new Map(Object.entries(result.attributes)), text: result.text };
}

/**
 * The pending-callback proxy (SR29-H4, SR30-M1). Installed in the page before its
 * scripts run (the full page via `addInitScript`, the synthetic path via
 * `evaluate`), it wraps the one-shot scheduling APIs (`setTimeout`,
 * `requestAnimationFrame`, `requestIdleCallback`) and `setInterval`, counting the
 * callbacks still pending and the intervals that have not fired even once. A
 * mutation deferred past the settle window has not landed at the read-back; a
 * pending callback or an unfired interval is unlanded work, so before reporting
 * `survived` the check fails closed (`measurementDivergence`). A string callback
 * cannot be wrapped, so it is left pending / unfired — the measurement fails
 * closed rather than miss a deferred mutation spelled as a string. The function is
 * self-contained (it reads only `window`) so the browser serialises it cleanly.
 */
function pendingCallbackProxy(): void {
  const w = window as any;
  w.__agPendingOneShots = 0;
  const nativeSetTimeout = w.setTimeout;
  w.setTimeout = function (handler: any, ...rest: any[]) {
    w.__agPendingOneShots += 1;
    if (typeof handler !== 'function') {
      return nativeSetTimeout(handler, ...rest);
    }
    return nativeSetTimeout(function (this: any, ...args: any[]) {
      w.__agPendingOneShots -= 1;
      return handler.apply(this, args);
    }, ...rest);
  };
  if (w.requestAnimationFrame) {
    const nativeRaf = w.requestAnimationFrame;
    w.requestAnimationFrame = function (callback: any) {
      w.__agPendingOneShots += 1;
      return nativeRaf.call(w, function (this: any, time: number) {
        w.__agPendingOneShots -= 1;
        return callback.call(this, time);
      });
    };
  }
  if (w.requestIdleCallback) {
    const nativeRic = w.requestIdleCallback;
    w.requestIdleCallback = function (callback: any, options?: any) {
      w.__agPendingOneShots += 1;
      return nativeRic.call(
        w,
        function (this: any, ...args: any[]) {
          w.__agPendingOneShots -= 1;
          return callback.apply(this, args);
        },
        options
      );
    };
  }
  w.__agUnfiredIntervals = 0;
  if (w.setInterval) {
    const nativeSetInterval = w.setInterval;
    w.setInterval = function (handler: any, ...rest: any[]) {
      w.__agUnfiredIntervals += 1;
      if (typeof handler !== 'function') {
        return nativeSetInterval(handler, ...rest);
      }
      let fired = false;
      return nativeSetInterval(function (this: any, ...args: any[]) {
        if (!fired) {
          fired = true;
          w.__agUnfiredIntervals -= 1;
        }
        return handler.apply(this, args);
      }, ...rest);
    };
  }
}

/**
 * The full-page reproduction: render the repository's real page (the file the fix
 * lands in, with the fix applied) from the in-sandbox origin, serve the
 * repository's files so the page's own scripts load, let the browser run them the
 * way it runs the customer's page, and read back whether the fix survives. The
 * page's scripts — inline, classic, module, linked — execute on load, so a
 * mutation lands in the real page context and a deferred module mutation is
 * waited for (network idle + a bounded drain) before the read-back.
 */
async function verifyFullPage(
  browser: Browser,
  input: RuntimeSurvivalInput,
  page: RuntimeSurvivalPage,
  targetId: string | null,
  targetTag: string | null,
  settleMs: number
): Promise<RuntimeSurvivalVerdict> {
  const expected = fixEffectFromInput(input);
  const pagePath = page.path.replace(/^\/+/, '');

  // SR29-H1: the sandbox's `base-uri 'none'` CSP makes Chromium ignore the page's
  // <base href>, while the customer's browser honours it — a script the page loads
  // through a base-relative URL resolves to a different path here than there, so
  // it may not run in the probe although it runs at the customer, and the read-back
  // would see an untouched fix and report `survived`. The measurement cannot
  // faithfully reproduce a page that declares a <base>, so it fails closed. The
  // character class matches the static predictor's (`[\s/>]`): the HTML tokenizer
  // also treats `<base` followed by `/` as a base element (SR30-L1).
  if (/<base[\s/>]/i.test(page.content)) {
    return {
      status: 'unverified',
      reason: 'the page declares a <base>, whose URL resolution the sandbox cannot faithfully reproduce',
      destroyedAttributes: [],
    };
  }

  const fileMap = new Map(page.files);
  // The page under test carries the module CSP so the page's own-origin module
  // imports load; the sandbox still aborts every request the map does not serve.
  fileMap.set(pagePath, buildVerificationDocument(page.content, true));

  // SR29-H1/H3 and SR29-M1: record the script requests the sandbox aborts. A
  // script the page tried to load but the check could not serve did not run, so a
  // read-back of an untouched fix is an incomplete measurement, not survival.
  const audit: VerificationAudit = { abortedScripts: [] };
  const context = await createVerificationContext(browser, fileMap, audit);
  try {
    const obj = await context.newPage();
    obj.setDefaultTimeout(15_000);
    // SR29-H4 / SR30-M1: install the pending-callback proxy before the page's own
    // scripts run, so a mutation deferred past the settle window is unlanded work
    // and the check fails closed instead of reporting `survived`.
    await obj.addInitScript(pendingCallbackProxy);
    await obj.goto(VERIFICATION_BASE_URL + pagePath, { waitUntil: 'load' });
    // Wait for the script graph: network idle drains the module fetches, then a
    // bounded drain lets a deferred mutation land before the read-back (SR28-H1).
    await obj.waitForLoadState('networkidle').catch(() => {});
    await obj.evaluate(
      (cap: number) =>
        new Promise(resolve => {
          let done = false;
          const finish = () => {
            if (done) return;
            done = true;
            resolve(undefined);
          };
          setTimeout(finish, cap);
        }),
      settleMs
    );

    const readBack = await readTargetElement(obj, targetId, targetTag);
    if (!readBack.found) {
      // With an id the lookup is exact, so a missing element means a script
      // removed it. Without one the kind heuristic is ambiguous in a full page
      // (many elements of the same kind), so "missing" is not evidence — fail
      // closed rather than accuse the fix of being destroyed.
      if (targetId) {
        return {
          status: 'destroyed',
          reason: 'a repository script removed the patched element',
          destroyedAttributes: Array.from(expected.attrs.keys()),
        };
      }
      return {
        status: 'unverified',
        reason: 'the patched element could not be identified in the full page',
        destroyedAttributes: [],
      };
    }

    const destroyed: string[] = [];
    for (const [name, value] of expected.attrs) {
      if (readBack.attrs.get(name) !== value) destroyed.push(name);
    }
    const textDestroyed = expected.text !== null && normalizeText(readBack.text) !== expected.text;

    if (destroyed.length > 0 || textDestroyed) {
      const what = [
        destroyed.length > 0 ? `attribute(s) ${destroyed.join(', ')}` : '',
        textDestroyed ? 'the text the fix establishes' : '',
      ]
        .filter(part => part !== '')
        .join(' and ');
      return {
        status: 'destroyed',
        reason: `a repository script changed the fix's own ${what}`,
        destroyedAttributes: destroyed,
      };
    }

    // SR29-H1/H3/H4 and SR29-M1: before reporting survival, confirm the
    // measurement ran the page's script graph to completion — no same-origin
    // script was aborted (it would not have run) and no one-shot callback is
    // still pending (a deferred mutation has not landed). A read-back of an
    // untouched fix under either condition is an incomplete measurement, and the
    // check fails closed instead of reporting `survived`.
    const divergence = await measurementDivergence(obj, audit);
    if (divergence) {
      return { status: 'unverified', reason: divergence, destroyedAttributes: [] };
    }

    if (expected.attrs.size === 0 && expected.text === null) {
      return {
        status: 'survived',
        reason: 'the fix establishes no measurable difference',
        destroyedAttributes: [],
      };
    }

    return {
      status: 'survived',
      reason: "the fix survives the repository's page and its scripts",
      destroyedAttributes: [],
    };
  } catch (error) {
    return {
      status: 'unverified',
      reason: `the runtime survival check could not run: ${
        error instanceof Error ? error.message : String(error)
      }`,
      destroyedAttributes: [],
    };
  } finally {
    await context.close().catch(() => {});
  }
}

/**
 * The reason the full-page measurement did not run the page's script graph to
 * completion, or `null` when it did (SR29-H1/H3/H4, SR29-M1). Two conditions fail
 * the measurement closed before a `survived` is reported:
 *
 * - a **same-origin script request the sandbox aborted** — the page tried to load
 *   a script the check could not serve (a `<base>`-relative, percent-encoded or
 *   otherwise unservable URL), so that script did not run although the customer's
 *   browser runs it;
 * - a **one-shot callback still pending at the read-back** — a mutation deferred
 *   past the settle window (a `setTimeout` of any larger delay) has not landed, so
 *   the read-back of an untouched fix is not evidence of survival;
 * - an **animation or transition still running at the read-back** (SR30-M2) — its
 *   `animationend` / `transitionend` (or a Web-Animations `onfinish`) has not fired,
 *   so a mutation deferred through that event has not landed. A finite animation
 *   ending in the future is counted; an infinite one (its end event never fires) is
 *   not.
 *
 * Cross-origin script requests (a CDN, an analytics tag) are the documented
 * fidelity limit of a network-less sandbox, not a divergence: they are not counted.
 */
async function measurementDivergence(obj: Page, audit: VerificationAudit): Promise<string | null> {
  const origin = new URL(VERIFICATION_BASE_URL).origin;
  const abortedSameOrigin = audit.abortedScripts.some(url => {
    try {
      return new URL(url).origin === origin;
    } catch {
      return false;
    }
  });
  if (abortedSameOrigin) {
    return 'the page tried to load a script the sandbox could not serve, so the script graph did not run to completion';
  }
  const pending = await obj.evaluate(
    () => ((window as any).__agPendingOneShots ?? 0) + ((window as any).__agUnfiredIntervals ?? 0)
  );
  if (pending > 0) {
    return 'the page still has a scheduled callback or an interval that has not fired at the read-back, so a deferred mutation may not have landed';
  }
  // SR30-M2: an animation or transition still running at the read-back is unlanded
  // work — its end event (and any mutation deferred through it) has not fired. A
  // finite animation ending in the future counts; an infinite one never ends, so
  // its end event never fires and it is not counted.
  const runningAnimations = await obj.evaluate(() => {
    try {
      const now = Number(document.timeline && document.timeline.currentTime) || 0;
      const anims = typeof document.getAnimations === 'function' ? document.getAnimations() : [];
      return anims.filter((anim: any) => {
        if (anim.playState !== 'running') return false;
        // `endTime` is a CSS number-ish (a number, a numeric string, or Infinity);
        // `Number(...)` normalises it, and a non-finite result (an infinite
        // animation, or a non-numeric value) is not counted.
        const end = Number(
          anim.effect && typeof anim.effect.getComputedTiming === 'function'
            ? anim.effect.getComputedTiming().endTime
            : NaN
        );
        return Number.isFinite(end) && end > now;
      }).length;
    } catch {
      return 0;
    }
  });
  if (runningAnimations > 0) {
    return 'the page still has an animation or transition running at the read-back, so an event-driven mutation may not have landed';
  }
  return null;
}

/**
 * Run the repository's scripts against the patched element and read back whether
 * the fix survives.
 *
 * `survived` — every script ran and the fix's attributes still hold.
 * `destroyed` — a script removed or changed one of the fix's attributes (or
 * removed the patched element), so the fix would be lost in the customer's
 * browser.
 * `unverified` — the measurement could not run (no target, a render or settle
 * failure). Never a pass: the gate fails closed.
 */
export async function verifyRuntimeSurvival(
  browser: Browser,
  input: RuntimeSurvivalInput,
  scripts: RuntimeScriptFile[],
  settleMs: number = DEFAULT_SETTLE_MS,
  page?: RuntimeSurvivalPage
): Promise<RuntimeSurvivalVerdict> {
  const targetId = targetElementId(input.elementHtml);
  const targetTag = targetElementTag(input.elementHtml);

  if (!input.remediationCode || !input.remediationCode.trim()) {
    return { status: 'unverified', reason: 'the remediation is empty', destroyedAttributes: [] };
  }

  // Full-page reproduction (structural fix phase 2): when the planner hands the
  // page the fix lands in, measure against the real page — its own scripts run
  // the way the customer's browser runs them. This replaces the synthetic-target
  // module path, whose four edges (settle race, import resolution, injection
  // form, fidelity) the twenty-eighth review measured as fail-open.
  if (page) {
    return verifyFullPage(browser, input, page, targetId, targetTag, settleMs);
  }

  // The original element's attributes, to diff the patched element against.
  const original = input.elementHtml
    ? attributeMap(parseHtmlTags(input.elementHtml)[0]?.attributes ?? [])
    : new Map<string, string>();

  // The module path (SR27-H1): when a script carries ES module syntax, the page
  // and the repository's own scripts are served from an in-sandbox origin so a
  // module's relative `import` resolves, and the module is injected as a module.
  // `import` / `export` is a parse error as a classic script — its code never
  // runs and the read-back would judge an unexecuted module `survived`. A
  // repository without module syntax keeps the classic path (setContent, every
  // route aborted) exactly as it was.
  const hasModuleSyntax = scripts.some(script => MODULE_SYNTAX.test(script.content));
  // SR29-M1: record the script requests the sandbox aborts. A module whose import
  // the sandbox could not serve (a subdirectory import resolving against the
  // origin root) did not run, so a read-back of an untouched fix must fail closed
  // (`unverified`) instead of reporting `survived` — the non-HTML residual's
  // fail-open direction.
  const audit: VerificationAudit = { abortedScripts: [] };
  const context = await createVerificationContext(
    browser,
    hasModuleSyntax ? moduleFileMap(input.remediationCode, scripts) : undefined,
    audit
  );
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(15_000);
    if (hasModuleSyntax) {
      await page.goto(VERIFICATION_BASE_URL, { waitUntil: 'load' });
    } else {
      await page.setContent(buildVerificationDocument(input.remediationCode), {
        waitUntil: 'domcontentloaded',
      });
    }
    // SR30-M1: install the pending-callback proxy on the synthetic path too, so a
    // deferred mutation (a `setTimeout` / unfired `setInterval` past the settle)
    // is unlanded work and the check fails closed instead of reporting `survived`.
    // The page carries no scripts of its own (the remediation fragment), so the
    // proxy is installed here — before the collection's scripts are injected — and
    // every script the check injects runs against the wrapped timers.
    await page.evaluate(pendingCallbackProxy);

    // Identify the patched element and snapshot the fix's effect before any
    // script runs. The id names it when the original carries one; otherwise the
    // outermost element of the original's kind is the patched one. An element
    // that cannot be identified cannot be measured, so the fix stays unverified.
    const before = await page.evaluate(
      ({ id, tag }: { id: string | null; tag: string | null }) => {
        const elements = Array.from(document.body.querySelectorAll('*')).filter(
          element => !['META', 'LINK', 'STYLE', 'SCRIPT', 'TITLE'].includes(element.tagName)
        );
        const topLevel = elements.filter(
          element => !elements.some(other => other !== element && other.contains(element))
        );
        let target: Element | null = null;
        if (id) {
          target = document.getElementById(id);
        } else {
          const sameKind = tag
            ? topLevel.filter(element => element.tagName.toLowerCase() === tag)
            : topLevel;
          target = sameKind.length === 1 ? (sameKind[0] ?? null) : null;
        }
        if (!target) return { found: false, attributes: {} as Record<string, string>, text: '' };
        const attributes: Record<string, string> = {};
        for (const attribute of Array.from(target.attributes)) {
          attributes[attribute.name.toLowerCase()] = attribute.value;
        }
        return { found: true, attributes, text: target.textContent ?? '' };
      },
      { id: targetId, tag: targetTag }
    );

    if (!before.found) {
      return {
        status: 'unverified',
        reason: 'the patched element cannot be identified in the rendered remediation',
        destroyedAttributes: [],
      };
    }

    const patched = new Map(Object.entries(before.attributes));
    const effect = fixEffect(original, patched);
    // The text the fix establishes: a `link-name` / `button-name` remediation's
    // effect is the element's text, not an attribute (SR27-H2), so the read-back
    // measures the text too — a script that empties it destroys the fix.
    const originalText = normalizeText(visibleTextContent(input.elementHtml ?? ''));
    const beforeText = normalizeText(before.text);
    const textEffect = beforeText !== originalText ? beforeText : null;

    // Run the repository's scripts the way the page would: inline scripts the
    // parser executes. The sandbox (CSP, aborted routes, closed WebSockets,
    // blocked service workers) bounds what a script can reach. The injection
    // loop is bounded by the per-fix deadline: a blocking script must not hold
    // the verification semaphore, so the loop stops and the fix is refused.
    const fixDeadline = Date.now() + FIX_DEADLINE_MS;
    for (const script of scripts) {
      if (!script.content.trim()) continue;
      if (Date.now() > fixDeadline) {
        return {
          status: 'unverified',
          reason:
            'the runtime survival check exceeded its per-fix deadline — a repository script is blocking',
          destroyedAttributes: [],
        };
      }
      try {
        // A script carrying ES module syntax is injected as a module — its
        // relative imports resolve against the served origin — and a classic
        // script stays classic.
        if (MODULE_SYNTAX.test(script.content)) {
          await page.addScriptTag({ content: script.content, type: 'module' });
        } else {
          await page.addScriptTag({ content: script.content });
        }
      } catch {
        // A script that fails to parse or install cannot mutate the element; the
        // read-back below is the authority on what survived.
      }
    }

    // Settle: wait out the settle window so an asynchronous mutation lands before
    // the element is read back. Bounded — a script that schedules a mutation
    // beyond this window is unlanded work the pending-callback proxy (SR30-M1)
    // fails closed on, and the static predictor is the fail-closed residual for
    // the rest. The window's own timer *is* the finish timer — it fires and
    // drains — so unlike a drain-plus-backstop settle it leaves nothing pending
    // for the proxy to miscount as an unlanded mutation.
    await page.evaluate(
      (cap: number) =>
        new Promise(resolve => {
          let done = false;
          const finish = () => {
            if (done) return;
            done = true;
            resolve(undefined);
          };
          setTimeout(finish, cap);
        }),
      settleMs
    );

    // Read the patched element back after the scripts ran.
    const after = await page.evaluate(
      ({ id, tag }: { id: string | null; tag: string | null }) => {
        const elements = Array.from(document.body.querySelectorAll('*')).filter(
          element => !['META', 'LINK', 'STYLE', 'SCRIPT', 'TITLE'].includes(element.tagName)
        );
        const topLevel = elements.filter(
          element => !elements.some(other => other !== element && other.contains(element))
        );
        let target: Element | null = null;
        if (id) {
          target = document.getElementById(id);
        } else {
          const sameKind = tag
            ? topLevel.filter(element => element.tagName.toLowerCase() === tag)
            : topLevel;
          target = sameKind.length === 1 ? (sameKind[0] ?? null) : null;
        }
        if (!target) return { found: false, attributes: {} as Record<string, string>, text: '' };
        const attributes: Record<string, string> = {};
        for (const attribute of Array.from(target.attributes)) {
          attributes[attribute.name.toLowerCase()] = attribute.value;
        }
        return { found: true, attributes, text: target.textContent ?? '' };
      },
      { id: targetId, tag: targetTag }
    );

    if (!after.found) {
      return {
        status: 'destroyed',
        reason: 'a repository script removed the patched element',
        destroyedAttributes: Array.from(effect.keys()),
      };
    }

    const afterMap = new Map(Object.entries(after.attributes));
    const destroyed: string[] = [];
    for (const [name, value] of effect) {
      if (afterMap.get(name) !== value) destroyed.push(name);
    }
    const textDestroyed = textEffect !== null && normalizeText(after.text) !== textEffect;

    if (destroyed.length > 0 || textDestroyed) {
      const what = [
        destroyed.length > 0 ? `attribute(s) ${destroyed.join(', ')}` : '',
        textDestroyed ? 'the text the fix establishes' : '',
      ]
        .filter(part => part !== '')
        .join(' and ');
      return {
        status: 'destroyed',
        reason: `a repository script changed the fix's own ${what}`,
        destroyedAttributes: destroyed,
      };
    }

    // SR29-M1: before reporting survival, confirm the measurement ran the module
    // graph to completion — a module whose import the sandbox aborted did not run,
    // so a read-back of an untouched fix is an incomplete measurement, not
    // survival. The non-HTML residual's fail-open direction fails closed here.
    const divergence = await measurementDivergence(page, audit);
    if (divergence) {
      return { status: 'unverified', reason: divergence, destroyedAttributes: [] };
    }

    if (effect.size === 0 && textEffect === null) {
      // The remediation carries no attribute or text difference from the
      // original — a no-op the upstream checks reject. Nothing was destroyed;
      // report it as survived rather than unverified so the gate does not mask
      // the real issue.
      return {
        status: 'survived',
        reason: 'the fix establishes no measurable difference to check',
        destroyedAttributes: [],
      };
    }

    return {
      status: 'survived',
      reason: `the fix survives the repository's scripts (${effect.size} attribute(s)${
        textEffect !== null ? ' and its text' : ''
      } held)`,
      destroyedAttributes: [],
    };
  } catch (error) {
    return {
      status: 'unverified',
      reason: `the runtime survival check could not run: ${
        error instanceof Error ? error.message : String(error)
      }`,
      destroyedAttributes: [],
    };
  } finally {
    await context.close().catch(() => {});
  }
}