// Verification of a proposed fix: re-run axe on the patched element and let the
// result decide whether the fix may reach a customer repository.
//
// The rule is evaluated in isolation, which proves that the remediation resolves the
// rule it claims to fix for that element. It is not a full page re-scan: the
// customer's build is not available here. When the rule cannot be evaluated (no
// browser, unknown rule, incomplete result) the fix stays unverified and is skipped.

import fs from 'node:fs';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import * as axeCore from 'axe-core';
import { validateFixCandidate } from '@/lib/github-pr';
import { visibleTextContent } from '@/lib/ast-patch';
import { decodeHtmlEntities, parseHtmlAttributes } from '@/lib/html-attributes';

export const MIN_FIX_CONFIDENCE = 0.7;
export const VERIFIED_FIX_CONFIDENCE = 1;

/** Upper bound of fixes processed in one PR request (one axe run and one patch each). */
export const MAX_FIXES_PER_PR = 25;

export type VerificationStatus = 'verified' | 'failed' | 'unverified';

export interface FixVerificationResult {
  status: VerificationStatus;
  /** Verification derived confidence: 1 when verified, 0 when failed, null when unknown. */
  confidence: number | null;
  reason: string;
}

export interface VerifiableFix {
  id: string;
  ruleId: string;
  remediationCode: string;
  /** The element the fix targets; used by the safety checks before rendering. */
  elementHtml?: string | null;
}

export interface RuleVerdict {
  /** The rule reported a violation on the patched element. */
  fired: boolean;
  /** The rule was actually evaluated (not skipped, not incomplete, not unknown). */
  evaluated: boolean;
  detail?: string;
}

export type RuleRunner = (remediationCode: string, ruleId: string) => Promise<RuleVerdict>;

const AXE_SOURCE =
  (axeCore as unknown as { source?: string }).source ??
  (axeCore as unknown as { default?: { source?: string } }).default?.source;

/**
 * The verification document is untrusted markup rendered by the service. The CSP
 * is the browser's own enforcement: no connection (WebSocket, fetch, beacon),
 * no worker, no frame, no plugin, no base URI. `script-src 'unsafe-inline'` is
 * needed for the axe-core bundle that is injected into the page; the safety
 * checks reject every script tag and event handler before anything is rendered.
 */
const VERIFICATION_CSP =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; " +
  "connect-src 'none'; img-src 'none'; font-src 'none'; media-src 'none'; " +
  "frame-src 'none'; child-src 'none'; object-src 'none'; base-uri 'none'; " +
  "form-action 'none'; worker-src 'none'; manifest-src 'none'";

/**
 * The CSP for the runtime survival check's module path (SR27-H1). An ES module's
 * `import` is a script fetch from the page's own origin, so `script-src` must
 * allow `'self'` for the module graph to load — `'unsafe-inline'` alone blocks
 * the import and the module never runs. This widens nothing that reaches the
 * network: the sandbox route handler still aborts every request that is not a
 * repository file the check itself serves, and `connect-src 'none'` still blocks
 * fetch / WebSocket / beacon, so a script can load the repository's own modules
 * and nothing else.
 */
const MODULE_VERIFICATION_CSP =
  "default-src 'none'; script-src 'unsafe-inline' 'self'; style-src 'unsafe-inline'; " +
  "connect-src 'none'; img-src 'none'; font-src 'none'; media-src 'none'; " +
  "frame-src 'none'; child-src 'none'; object-src 'none'; base-uri 'none'; " +
  "form-action 'none'; worker-src 'none'; manifest-src 'none'";

/** The document the verification browser renders. */
export function buildVerificationDocument(remediationCode: string, moduleMode = false): string {
  const csp = `<meta http-equiv="Content-Security-Policy" content="${
    moduleMode ? MODULE_VERIFICATION_CSP : VERIFICATION_CSP
  }">`;

  if (/<head[\s>]/i.test(remediationCode)) {
    return remediationCode.replace(/<head([^>]*)>/i, `<head$1>${csp}`);
  }
  if (/<html[\s>]/i.test(remediationCode)) {
    return remediationCode.replace(/<html([^>]*)>/i, `<html$1><head>${csp}</head>`);
  }
  if (/<(body|title)[\s>]/i.test(remediationCode)) {
    return `<!doctype html><html lang="en"><head><meta charset="utf-8">${csp}<title>Fix verification</title></head><body>${remediationCode}</body></html>`;
  }
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">${csp}<title>Fix verification</title></head><body>${remediationCode}</body></html>`;
}

/**
 * The record of script requests the sandbox aborted (SR29-H1/H3, SR29-M1). A
 * script the page tried to load but the check could not serve did **not run**, so
 * a read-back of an untouched fix is not evidence of survival — it is an
 * incomplete measurement. The caller filters the recorded URLs to the same
 * origin it serves and fails closed (`unverified`) when one is found: the
 * measurement could not run the page's script graph to completion.
 */
export interface VerificationAudit {
  /** The full URLs of every script-type request the sandbox aborted. */
  abortedScripts: string[];
}

/**
 * A browser context that untrusted markup cannot use to reach the network:
 * every HTTP request is aborted, every WebSocket is closed and service workers
 * are blocked.
 *
 * `serveFiles` widens the route handler for the runtime survival check's module
 * path (SR27-H1): a request whose pathname is a key of the map is fulfilled with
 * its content — the repository's own scripts and the page under test, served so
 * an ES module's relative `import` resolves — and **every other request is still
 * aborted**. The sandbox keeps its property that matters: nothing reaches the
 * network, so a repository script cannot exfiltrate or load a remote resource;
 * it can only read the files the check itself serves. With no `serveFiles`, the
 * context aborts every route, exactly as before.
 *
 * `audit` records every script-type request the sandbox aborts (SR29-H1/H3,
 * SR29-M1): the request pathname is percent-decoded before the map lookup (a
 * space- or non-ASCII-named script must match its raw repository-path key), and
 * the JavaScript MIME gate is case-insensitive (an upper-case `.JS` module must
 * be served `text/javascript`, or Chromium MIME-refuses it and it never runs).
 * An aborted script means the page's script graph did not run to completion, so
 * the caller fails closed rather than reading an untouched fix as `survived`.
 */
export async function createVerificationContext(
  browser: Browser,
  serveFiles?: Map<string, string>,
  audit?: VerificationAudit
): Promise<BrowserContext> {
  const context = await browser.newContext({ serviceWorkers: 'block' });
  const recordAbortedScript = (url: string, resourceType: string) => {
    if (audit && resourceType === 'script') audit.abortedScripts.push(url);
  };
  if (serveFiles) {
    await context.route('**/*', route => {
      const requestUrl = new URL(route.request().url());
      const rawPathname = requestUrl.pathname.replace(/^\//, '');
      // SR29-H3: the request pathname is percent-encoded; the map is keyed by the
      // raw repository path. Decode before the lookup so a script whose name
      // needs encoding (a space, a non-ASCII character) matches its key. A
      // malformed encoding leaves the raw pathname (it will not match, aborts).
      let pathname = rawPathname;
      try {
        pathname = decodeURIComponent(rawPathname);
      } catch {
        pathname = rawPathname;
      }
      const body = serveFiles.get(pathname) ?? serveFiles.get(rawPathname);
      if (body !== undefined) {
        void route.fulfill({
          // SR29-H2: the MIME gate is case-insensitive — an upper-case `.JS` /
          // `.MJS` module must be served `text/javascript`, or Chromium's strict
          // module MIME check refuses it and it never runs.
          contentType: /\.m?js$/i.test(pathname) ? 'text/javascript' : 'text/html',
          body,
        });
        return;
      }
      recordAbortedScript(requestUrl.href, route.request().resourceType());
      void route.abort();
    });
  } else {
    await context.route('**/*', route => {
      recordAbortedScript(route.request().url(), route.request().resourceType());
      void route.abort();
    });
  }
  // WebSocket traffic does not go through the HTTP route interception: it needs
  // its own handler, otherwise untrusted markup can open a socket to an internal
  // endpoint.
  await context.routeWebSocket('**/*', ws => {
    ws.close();
  });
  return context;
}

/** Chromium locations that are usable when Playwright's own browser is not installed. */
export function resolveChromiumExecutable(): string | undefined {
  const candidates = [
    process.env.PUPPETEER_EXECUTABLE_PATH,
    process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    '/usr/bin/chromium-browser',
    '/usr/bin/chromium',
    '/usr/bin/google-chrome-stable',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  ].filter((c): c is string => !!c);

  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) return candidate;
    } catch {
      // Unreadable path, try the next candidate.
    }
  }
  return undefined;
}

/** Hard deadline for one verification run (render + axe). */
const VERIFICATION_TIMEOUT_MS = 15_000;

/** Deadline for a whole verification batch (all fixes of one request). */
const VERIFICATION_BATCH_DEADLINE_MS = 60_000;

/**
 * How many verification batches (Chromium instances) may run at the same time.
 * The per-request cap and the per-user rate limit bound one request; this
 * bounds the service, because every member of an organization may open a PR.
 */
const MAX_CONCURRENT_VERIFICATIONS = 2;

/** How long a request may wait for a free verification slot. */
const VERIFICATION_QUEUE_TIMEOUT_MS = 30_000;

let activeVerifications = 0;
const verificationQueue: Array<() => void> = [];

/** Take a verification slot. False when the queue stayed full for too long. */
async function acquireVerificationSlot(): Promise<boolean> {
  if (activeVerifications < MAX_CONCURRENT_VERIFICATIONS) {
    activeVerifications++;
    return true;
  }
  // Wait for a free slot. The slot is handed over by releaseVerificationSlot.
  return new Promise<boolean>(resolve => {
    const grant = () => {
      clearTimeout(timer);
      resolve(true);
    };
    const timer = setTimeout(() => {
      const index = verificationQueue.indexOf(grant);
      if (index !== -1) verificationQueue.splice(index, 1);
      resolve(false);
    }, VERIFICATION_QUEUE_TIMEOUT_MS);
    verificationQueue.push(grant);
  });
}

function releaseVerificationSlot(): void {
  const next = verificationQueue.shift();
  if (next) next(); // hand the slot over, the count stays the same
  else activeVerifications--;
}

async function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * The id of the element a fix patches.
 *
 * The id names the patched element in the rendered snippet: a remediation may
 * hold more than one element, and the first one is not necessarily the element
 * the fix is about.
 */
export function targetElementId(elementHtml: string | null | undefined): string | null {
  if (!elementHtml) return null;
  const id = parseHtmlAttributes(elementHtml).find(attribute => attribute.name === 'id')?.value;
  if (!id) return null;
  const decoded = decodeHtmlEntities(id).trim();
  return decoded || null;
}

/** The tag of the element a fix patches. */
export function targetElementTag(elementHtml: string | null | undefined): string | null {
  if (!elementHtml) return null;
  const match = /^\s*<([a-zA-Z][^\s/>]*)/.exec(elementHtml);
  return match ? (match[1] ?? '').toLowerCase() : null;
}

/**
 * Check the rendered patched element.
 *
 * The patched element has to stay visible: a fix that hides it (`hidden`,
 * `display:none`, `visibility:hidden`) or makes its text transparent passes the
 * rule check while the user loses what the element shows. The computed style is
 * the browser's own answer, so the check does not depend on how the hiding was
 * written: a zero-size text, an unpainted element (`content-visibility`,
 * `filter: opacity(0)`, `scale: 0`) and an element moved off-screen are all
 * invisible to the user.
 *
 * Returns the reason the element may not be written, or null.
 */
export async function checkRenderedElement(
  page: Page,
  targetId: string | null = null,
  targetTag: string | null = null
): Promise<string | null> {
  const inspection = await inspectRenderedElement(page, targetId, targetTag);
  return inspection.problem;
}

/**
 * The rendered state of the patched element.
 *
 * `unidentified` says that the patched element could not be found at all: the
 * snippet was never judged, so the fix stays unverified instead of being
 * reported as a pass.
 */
export async function inspectRenderedElement(
  page: Page,
  targetId: string | null = null,
  targetTag: string | null = null
): Promise<{ problem: string | null; unidentified: boolean }> {
  const rendering = await page.evaluate(async ({ id, tag }: { id: string | null; tag: string | null }) => {
    // The end state of an animation is what the user sees after it runs, so the
    // animations of the snippet reach their end before the page is judged.
    const animations = document.getAnimations();
    await Promise.all(
      animations.map(animation =>
        Promise.race([
          animation.finished.catch(() => undefined),
          new Promise(resolve => setTimeout(resolve, 1000)),
        ])
      )
    );

    const alphaCache = new Map<string, number>();
    const alpha = (value: string): number => {
      const cached = alphaCache.get(value);
      if (cached !== undefined) return cached;
      let resolved = 1;
      const canvas = document.createElement('canvas');
      canvas.width = 1;
      canvas.height = 1;
      const context = canvas.getContext('2d');
      if (context) {
        // The canvas parses every colour syntax the browser knows, so the
        // alpha is the browser's own answer — not a guess about the syntax.
        context.fillStyle = 'rgba(1, 2, 3, 0.5)';
        const sentinel = context.fillStyle;
        context.fillStyle = value;
        if (context.fillStyle === sentinel) {
          // The browser did not understand the colour: the alpha is unknown, so
          // the paint is not proven.
          resolved = 0;
        } else {
          context.clearRect(0, 0, 1, 1);
          context.fillRect(0, 0, 1, 1);
          resolved = (context.getImageData(0, 0, 1, 1).data[3] ?? 255) / 255;
        }
      }
      alphaCache.set(value, resolved);
      return resolved;
    };

    // A transform that scales the element to nothing, or moves it far away.
    const transformHides = (transform: string): boolean => {
      const match = /matrix(?:3d)?\(([^)]+)\)/.exec(transform);
      if (match) {
        const parts = (match[1] ?? '').split(',').map(part => Number.parseFloat(part.trim()));
        if (parts.every(part => Number.isFinite(part))) {
          const [a, b, c, d, e, f] = parts;
          if (Math.abs(a) < 0.0001 && Math.abs(d) < 0.0001) return true;
          if (Math.abs(e) >= 1000 || Math.abs(f) >= 1000) return true;
        }
      }
      const offset = /(-?\d+(?:\.\d+)?)(px|em|rem|pt|%)?/g;
      let found: RegExpExecArray | null;
      while ((found = offset.exec(transform)) !== null) {
        const amount = Number.parseFloat(found[1] ?? '');
        const unit = found[2] ?? 'px';
        if (!Number.isFinite(amount)) continue;
        if (unit === '%' ? amount <= -100 : amount <= -1000) return true;
      }
      return false;
    };

    // The standalone `translate` property moves the element without touching
    // `transform`.
    const translateHides = (value: string): boolean => {
      if (!value || value === 'none') return false;
      return value.split(/\s+/).some(part => {
        const match = /^(-?\d+(?:\.\d+)?)(px|em|rem|pt|%)?$/.exec(part);
        if (!match) return false;
        const amount = Number.parseFloat(match[1] ?? '');
        if (!Number.isFinite(amount) || amount >= 0) return false;
        const unit = match[2] ?? 'px';
        return unit === '%' ? amount <= -100 : amount <= -1000;
      });
    };

    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;

    // A rect without an area is not painted, and a rect outside the viewport
    // is not seen by the user.
    const isPainted = (rect: DOMRect): boolean =>
      rect.width > 0 &&
      rect.height > 0 &&
      rect.bottom > 0 &&
      rect.right > 0 &&
      rect.top < viewportHeight &&
      rect.left < viewportWidth;

    const textRect = (node: Node): DOMRect | null => {
      const range = document.createRange();
      range.selectNodeContents(node);
      const rect = range.getBoundingClientRect();
      range.detach();
      return rect;
    };

    // The client box of an element: the padding box, after the border. It is
    // the area the element paints its own content into.
    const clientBoxOf = (element: Element): { top: number; left: number; right: number; bottom: number } | null => {
      const rect = element.getBoundingClientRect();
      const style = window.getComputedStyle(element);
      const borderLeft = Number.parseFloat(style.borderLeftWidth || '0') || 0;
      const borderTop = Number.parseFloat(style.borderTopWidth || '0') || 0;
      const width = element.clientWidth;
      const height = element.clientHeight;
      if (width <= 0 || height <= 0) return null;
      return {
        top: rect.top + borderTop,
        left: rect.left + borderLeft,
        right: rect.left + borderLeft + width,
        bottom: rect.top + borderTop + height,
      };
    };

    // An element that clips its content paints only what fits into its client
    // box. An inline box has no client box and clips nothing.
    const clipsItsContent = (element: Element): boolean => {
      const style = window.getComputedStyle(element);
      const display = style.display;
      if (display === 'inline' || display === 'inline flow' || display.startsWith('ruby')) return false;
      return style.overflowX !== 'visible' || style.overflowY !== 'visible';
    };

    const elements = Array.from(document.body.querySelectorAll('*')).filter(
      element => !['META', 'LINK', 'STYLE', 'SCRIPT', 'TITLE'].includes(element.tagName)
    );

    // The patched element is the element the fix is about, not the first one
    // the snippet happens to render: a remediation may introduce elements of
    // its own. The id of the original element names it; without an id the
    // outermost element of the same kind is the patched one. An ambiguous
    // snippet cannot be judged, so it fails closed.
    const topLevel = elements.filter(
      element => !elements.some(other => other !== element && other.contains(element))
    );
    let target: Element | null = null;
    let unidentified = false;
    if (id) {
      target = document.getElementById(id);
      if (!target) unidentified = true;
    } else if (topLevel.length === 1) {
      target = topLevel[0] ?? null;
    } else {
      const sameKind = tag ? topLevel.filter(element => element.tagName.toLowerCase() === tag) : [];
      target = sameKind.length === 1 ? (sameKind[0] ?? null) : null;
      if (!target) unidentified = true;
    }

    let hidden = false;
    if (target) {
      const style = window.getComputedStyle(target);
      const rect = target.getBoundingClientRect();
      hidden =
        style.display === 'none' ||
        style.visibility === 'hidden' ||
        style.visibility === 'collapse' ||
        Number.parseFloat(style.opacity || '1') === 0 ||
        style.getPropertyValue('content-visibility') === 'hidden' ||
        /opacity\(\s*0(?:\.0+)?\s*\)/.test(style.filter || '') ||
        style.getPropertyValue('scale').trim() === '0' ||
        transformHides(style.transform || 'none') ||
        translateHides(style.getPropertyValue('translate')) ||
        // The element itself has no area, or sits outside the viewport: the
        // user cannot see it.
        !isPainted(rect);
    }

    // Transparent text is invisible text: it stays in the document, so the
    // rendered-text check does not catch it.
    let transparentText = false;
    // A text without an area, or one that sits outside the viewport, is not
    // readable either.
    let invisibleText = false;
    for (const element of elements) {
      const textNodes = Array.from(element.childNodes).filter(
        node => node.nodeType === 3 && (node.textContent ?? '').trim().length > 0
      );
      if (textNodes.length === 0) continue;
      const style = window.getComputedStyle(element);
      const fill = style.getPropertyValue('-webkit-text-fill-color') || 'rgb(0, 0, 0)';
      if (alpha(style.color) === 0 || alpha(fill) === 0) {
        transparentText = true;
        break;
      }
      const painted = textNodes.some(node => {
        const rect = textRect(node);
        if (!rect || !isPainted(rect)) return false;
        if (!clipsItsContent(element)) return true;
        // The element clips its content away: a range that reports an area
        // outside the client box is not painted.
        const box = clientBoxOf(element);
        if (!box) return false;
        return (
          rect.bottom > box.top &&
          rect.top < box.bottom &&
          rect.right > box.left &&
          rect.left < box.right
        );
      });
      if (!painted) {
        invisibleText = true;
        break;
      }
    }

    return { hidden, transparentText, invisibleText, unidentified };
  }, { id: targetId, tag: targetTag });

  if (rendering.unidentified) {
    return {
      problem: 'the patched element cannot be identified in the rendered page',
      unidentified: true,
    };
  }
  if (rendering.hidden) {
    return { problem: 'the patched element is hidden in the rendered page', unidentified: false };
  }
  if (rendering.transparentText) {
    return { problem: 'the patched element shows transparent text', unidentified: false };
  }
  if (rendering.invisibleText) {
    return { problem: 'the patched element shows text the user cannot read', unidentified: false };
  }
  return { problem: null, unidentified: false };
}

/**
 * Chromium flags. The OS sandbox is only disabled where it cannot be used (the
 * Docker image runs Chromium as root); everywhere else the sandbox stays on.
 */
function chromiumArgs(): string[] {
  const args = ['--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-gpu'];
  const getuid = (process as { getuid?: () => number }).getuid;
  const runningAsRoot = typeof getuid === 'function' && getuid() === 0;
  if (runningAsRoot || process.env.CHROMIUM_NO_SANDBOX === '1') args.unshift('--no-sandbox');
  return args;
}

async function runRuleInBrowser(
  browser: Browser,
  remediationCode: string,
  ruleId: string,
  originalVisibleText: string,
  targetId: string | null = null,
  targetTag: string | null = null
): Promise<RuleVerdict> {
  if (!AXE_SOURCE) throw new Error('axe-core source unavailable');

  const context = await createVerificationContext(browser);
  const page = await context.newPage();
  page.setDefaultTimeout(VERIFICATION_TIMEOUT_MS);
  try {
    await withTimeout(
      page.setContent(buildVerificationDocument(remediationCode), { waitUntil: 'domcontentloaded' }),
      VERIFICATION_TIMEOUT_MS,
      'rendering the fix'
    );
    await page.addScriptTag({ content: AXE_SOURCE });

    // The rendered text is what the user sees. When the original element showed
    // text, the patched element has to show the same text: a fix that moves the
    // text into a hidden element passes axe and deletes what the user reads.
    // The text is read from the computed style, not from `innerText`: a text
    // that is transparent (`opacity:0`) is still in `innerText` but the user
    // cannot see it.
    if (originalVisibleText) {
      const renderedText = await page.evaluate(async () => {
        // The end state of an animation is what the user sees after it runs.
        const animations = document.getAnimations();
        await Promise.all(
          animations.map(animation =>
            Promise.race([
              animation.finished.catch(() => undefined),
              new Promise(resolve => setTimeout(resolve, 1000)),
            ])
          )
        );

        const viewportWidth = window.innerWidth;
        const viewportHeight = window.innerHeight;

        // A text without an area, or one outside the viewport, is not read by
        // the user: a zero-size text and an off-screen text are invisible.
        const textIsPainted = (node: Node): boolean => {
          const range = document.createRange();
          range.selectNodeContents(node);
          const rect = range.getBoundingClientRect();
          range.detach();
          return (
            rect.width > 0 &&
            rect.height > 0 &&
            rect.bottom > 0 &&
            rect.right > 0 &&
            rect.top < viewportHeight &&
            rect.left < viewportWidth
          );
        };

        const isVisible = (element: Element | null): boolean => {
          if (!element) return false;
          const style = window.getComputedStyle(element);
          if (style.display === 'none') return false;
          if (style.visibility === 'hidden' || style.visibility === 'collapse') return false;
          if (Number.parseFloat(style.opacity || '1') === 0) return false;
          if (style.getPropertyValue('content-visibility') === 'hidden') return false;
          if (/opacity\(\s*0(?:\.0+)?\s*\)/.test(style.filter || '')) return false;
          return element.getClientRects().length > 0;
        };

        // An element that clips its content paints only what fits into its
        // client box: a range that reports an area outside the box is not
        // painted.
        const isClippedAway = (node: Node): boolean => {
          const element = node.parentElement;
          if (!element) return false;
          const style = window.getComputedStyle(element);
          const display = style.display;
          if (display === 'inline' || display === 'inline flow' || display.startsWith('ruby')) return false;
          if (style.overflowX === 'visible' && style.overflowY === 'visible') return false;
          if (element.clientWidth <= 0 || element.clientHeight <= 0) return true;
          const rect = element.getBoundingClientRect();
          const range = document.createRange();
          range.selectNodeContents(node);
          const textRect = range.getBoundingClientRect();
          range.detach();
          const borderLeft = Number.parseFloat(style.borderLeftWidth || '0') || 0;
          const borderTop = Number.parseFloat(style.borderTopWidth || '0') || 0;
          const left = rect.left + borderLeft;
          const top = rect.top + borderTop;
          return !(
            textRect.bottom > top &&
            textRect.top < top + element.clientHeight &&
            textRect.right > left &&
            textRect.left < left + element.clientWidth
          );
        };

        let text = '';
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        let node = walker.nextNode();
        while (node) {
          if (isVisible(node.parentElement) && textIsPainted(node) && !isClippedAway(node)) {
            text += node.textContent ?? '';
          }
          node = walker.nextNode();
        }
        return text.replace(/\s+/g, ' ').trim();
      });

      const wanted = decodeHtmlEntities(originalVisibleText).replace(/\s+/g, ' ').trim().toLowerCase();
      if (!wanted || !renderedText.toLowerCase().includes(wanted)) {
        return {
          fired: true,
          evaluated: true,
          detail: 'the patched element no longer shows the original visible text',
        };
      }
    }

    // The patched element itself has to stay visible: a fix that hides it or
    // makes its text transparent passes the rule check while the user loses
    // what the element shows.
    const rendering = await inspectRenderedElement(page, targetId, targetTag);
    if (rendering.unidentified) {
      // The snippet was never judged, so the fix has no confidence at all.
      return {
        fired: false,
        evaluated: false,
        detail: rendering.problem ?? 'the patched element cannot be identified in the rendered page',
      };
    }
    if (rendering.problem) {
      return { fired: true, evaluated: true, detail: rendering.problem };
    }

    const summary = await withTimeout(
      page.evaluate(async (rule: string) => {
        const axe = (
          window as unknown as {
            axe: {
              run: (
                context: Document,
                options: unknown
              ) => Promise<{ violations: Array<{ id: string }>; incomplete: Array<{ id: string }> }>;
            };
          }
        ).axe;
        const result = await axe.run(document, { runOnly: { type: 'rule', values: [rule] } });
        return {
          violations: result.violations.map(v => v.id),
          incomplete: result.incomplete.map(v => v.id),
        };
      }, ruleId),
      VERIFICATION_TIMEOUT_MS,
      `running axe for ${ruleId}`
    );

    if (summary.violations.includes(ruleId)) {
      return { fired: true, evaluated: true, detail: `axe still reports ${ruleId} on the patched element` };
    }
    if (summary.incomplete.includes(ruleId)) {
      return {
        fired: false,
        evaluated: false,
        detail: `axe could not evaluate ${ruleId} on the patched element in isolation`,
      };
    }
    return {
      fired: false,
      evaluated: true,
      detail: `axe confirms ${ruleId} no longer fires on the patched element`,
    };
  } finally {
    await context.close().catch(() => {});
  }
}

/** Map an axe verdict onto the confidence the PR gate reads. */
export function verdictToResult(verdict: RuleVerdict): FixVerificationResult {
  if (verdict.fired) {
    return {
      status: 'failed',
      confidence: 0,
      reason: verdict.detail ?? 'the rule still fires on the patched element',
    };
  }
  if (!verdict.evaluated) {
    return {
      status: 'unverified',
      confidence: null,
      reason: verdict.detail ?? 'the rule could not be evaluated on the patched element',
    };
  }
  return {
    status: 'verified',
    confidence: VERIFIED_FIX_CONFIDENCE,
    reason: verdict.detail ?? 'axe confirms the rule no longer fires on the patched element',
  };
}

/** The gate: an unknown confidence never passes. */
export function passesConfidenceGate(
  confidence: number | null,
  min: number = MIN_FIX_CONFIDENCE
): boolean {
  return confidence !== null && Number.isFinite(confidence) && confidence >= min;
}

export interface FixCandidate {
  id: string;
  ruleId: string;
  elementHtml: string | null;
  remediationCode: string | null;
}

export interface FixSelection {
  /** Ids of the fixes that may be written to the repository. */
  eligibleIds: string[];
  /** Fixes rejected by the safety, rule or placeholder checks. */
  skippedInvalid: number;
  /** Valid fixes beyond the per-request limit. */
  skippedOverLimit: number;
  /** Fixes whose verification failed (axe still reports the rule). */
  skippedLowConfidence: number;
  /** Fixes that could not be verified (no browser, rule not evaluable). */
  skippedUnverified: number;
}

/**
 * Decide what may reach a repository: a fix has to pass the safety checks, fit in the
 * request budget and be verified. Everything else is reported, never silently dropped.
 */
export function selectVerifiedFixes(
  candidates: FixCandidate[],
  verification: Map<string, FixVerificationResult>,
  max: number = MAX_FIXES_PER_PR
): FixSelection {
  const valid: FixCandidate[] = [];
  let skippedInvalid = 0;

  for (const candidate of candidates) {
    if (!candidate.remediationCode) continue;
    if (validateFixCandidate(candidate).valid) valid.push(candidate);
    else skippedInvalid++;
  }

  const batch = valid.slice(0, max);
  const eligibleIds: string[] = [];
  let skippedLowConfidence = 0;
  let skippedUnverified = 0;

  for (const candidate of batch) {
    const confidence = verification.get(candidate.id)?.confidence ?? null;
    if (passesConfidenceGate(confidence)) {
      eligibleIds.push(candidate.id);
    } else if (confidence === null) {
      skippedUnverified++;
    } else {
      skippedLowConfidence++;
    }
  }

  return {
    eligibleIds,
    skippedInvalid,
    skippedOverLimit: valid.length - batch.length,
    skippedLowConfidence,
    skippedUnverified,
  };
}

async function launchBrowser(): Promise<{ browser: Browser | null; error: string | null }> {
  try {
    const executablePath = resolveChromiumExecutable();
    const browser = await chromium.launch({
      headless: true,
      ...(executablePath ? { executablePath } : {}),
      args: chromiumArgs(),
    });
    return { browser, error: null };
  } catch (error) {
    return { browser: null, error: error instanceof Error ? error.message : String(error) };
  }
}

/**
 * Run a callback with a verification browser, holding one slot of the global
 * concurrency semaphore for the whole run.
 *
 * The runtime survival check needs a browser for the duration of a repository
 * plan (it measures every candidate against the repository's scripts), so it
 * shares the same bounded resource as the snippet verification: at most
 * MAX_CONCURRENT_VERIFICATIONS browsers run at the same time, whatever the
 * request load. The callback receives `null` when no browser could be taken or
 * launched — the caller then falls back to its static decision instead of
 * failing the whole request.
 */
export async function withVerificationBrowser<T>(
  fn: (browser: Browser | null) => Promise<T>
): Promise<T> {
  const slot = await acquireVerificationSlot();
  if (!slot) return fn(null);
  try {
    const { browser } = await launchBrowser();
    try {
      return await fn(browser);
    } finally {
      await browser?.close().catch(() => {});
    }
  } finally {
    releaseVerificationSlot();
  }
}

/**
 * Verify fixes by re-running axe on each patched element.
 * One browser is used for the whole batch and closed afterwards.
 *
 * Safety comes first: a candidate that fails the injection, placeholder or rule
 * checks is never rendered, so unsafe markup cannot execute in the verification
 * browser and cannot fake an axe pass.
 */
export async function verifyFixes(
  fixes: VerifiableFix[],
  runner?: RuleRunner
): Promise<Map<string, FixVerificationResult>> {
  const results = new Map<string, FixVerificationResult>();
  if (fixes.length === 0) return results;

  const record = (fix: VerifiableFix, result: FixVerificationResult) => {
    results.set(fix.id, result);
  };

  const safe: VerifiableFix[] = [];
  for (const fix of fixes) {
    const validation = validateFixCandidate({
      ruleId: fix.ruleId,
      elementHtml: fix.elementHtml ?? null,
      remediationCode: fix.remediationCode,
    });
    if (!validation.valid) {
      record(fix, {
        status: 'unverified',
        confidence: null,
        reason: `rejected before verification: ${validation.reason}`,
      });
      continue;
    }
    safe.push(fix);
  }

  if (safe.length === 0) return results;

  if (runner) {
    for (const fix of safe) {
      try {
        record(fix, verdictToResult(await runner(fix.remediationCode, fix.ruleId)));
      } catch (error) {
        record(fix, {
          status: 'unverified',
          confidence: null,
          reason: `verification could not run: ${error instanceof Error ? error.message : String(error)}`,
        });
      }
    }
    return results;
  }

  // The whole browser phase holds one slot of the global verification
  // semaphore: at most MAX_CONCURRENT_VERIFICATIONS batches (Chromium
  // instances) run at the same time, however many requests arrive.
  const slot = await acquireVerificationSlot();
  if (!slot) {
    for (const fix of safe) {
      record(fix, {
        status: 'unverified',
        confidence: null,
        reason: `verification queue stayed full for ${VERIFICATION_QUEUE_TIMEOUT_MS}ms`,
      });
    }
    return results;
  }
  try {
    const { browser, error } = await launchBrowser();
    if (!browser) {
      const reason = `verification browser unavailable: ${error}`;
      for (const fix of safe) {
        record(fix, { status: 'unverified', confidence: null, reason });
      }
      return results;
    }

    const deadline = Date.now() + VERIFICATION_BATCH_DEADLINE_MS;

    try {
      for (const fix of safe) {
        if (Date.now() > deadline) {
          record(fix, {
            status: 'unverified',
            confidence: null,
            reason: `verification batch exceeded its ${VERIFICATION_BATCH_DEADLINE_MS}ms budget`,
          });
          continue;
        }
        try {
          const verdict = await runRuleInBrowser(
            browser,
            fix.remediationCode,
            fix.ruleId,
            visibleTextContent(fix.elementHtml ?? ''),
            targetElementId(fix.elementHtml),
            targetElementTag(fix.elementHtml)
          );
          record(fix, verdictToResult(verdict));
        } catch (err) {
          record(fix, {
            status: 'unverified',
            confidence: null,
            reason: `verification could not run: ${err instanceof Error ? err.message : String(err)}`,
          });
        }
      }
    } finally {
      await browser.close().catch(() => {});
    }
  } finally {
    releaseVerificationSlot();
  }

  return results;
}
