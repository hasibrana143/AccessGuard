// GitHub integration for AccessGuard
import { Octokit } from '@octokit/rest';
import { decodeHtmlEntities, parseTagAttributes, URI_BASE } from '@/lib/html-attributes';
import type { ElementContext } from '@/lib/element-ancestors';
import type { CssContext } from '@/lib/css-context';
import type { RuntimeScriptFile } from '@/lib/runtime-survival';

const REPOSITORY_ORIGIN = new URL(URI_BASE).origin;

// Check if GitHub is configured
export function isGitHubConfigured(): boolean {
  return !!(process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET);
}

// Get OAuth URL
export function getGitHubOAuthUrl(state: string): string {
  const clientId = process.env.GITHUB_CLIENT_ID;
  const redirectUri = process.env.GITHUB_REDIRECT_URI || 'http://localhost:3000/api/github/callback';
  const scope = 'repo user:email';
  return `https://github.com/login/oauth/authorize?client_id=${clientId}&redirect_uri=${encodeURIComponent(redirectUri)}&scope=${encodeURIComponent(scope)}&state=${state}`;
}

// Exchange code for token
export async function exchangeCodeForToken(code: string): Promise<{ access_token: string; error?: string }> {
  const clientId = process.env.GITHUB_CLIENT_ID;
  const clientSecret = process.env.GITHUB_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    return { access_token: '', error: 'GitHub not configured' };
  }

  try {
    const response = await fetch('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
      body: JSON.stringify({
        client_id: clientId,
        client_secret: clientSecret,
        code,
      }),
    });

    const data = await response.json();
    if (data.error) {
      return { access_token: '', error: data.error_description || data.error };
    }
    return { access_token: data.access_token };
  } catch (error) {
    return { access_token: '', error: String(error) };
  }
}

// Get Octokit client
function getOctokit(token: string): Octokit {
  return new Octokit({ auth: token });
}

// Get authenticated user
export async function getGitHubUser(token: string): Promise<{ login: string; avatar_url: string; name: string } | null> {
  try {
    const octokit = getOctokit(token);
    const { data } = await octokit.users.getAuthenticated();
    return { login: data.login, avatar_url: data.avatar_url, name: data.name || data.login };
  } catch {
    return null;
  }
}

// Get user repositories
export async function getUserRepositories(token: string): Promise<Array<{ full_name: string; name: string; private: boolean }>> {
  try {
    const octokit = getOctokit(token);
    const { data } = await octokit.repos.listForAuthenticatedUser({ per_page: 100, sort: 'updated' });
    return data.map(repo => ({ full_name: repo.full_name, name: repo.name, private: repo.private }));
  } catch {
    return [];
  }
}

// Create branch
export async function createBranch(token: string, owner: string, repo: string, branchName: string, baseBranch = 'main'): Promise<boolean> {
  try {
    const octokit = getOctokit(token);
    // Get base branch ref
    const { data: ref } = await octokit.git.getRef({ owner, repo, ref: `heads/${baseBranch}` });
    // Create new branch
    await octokit.git.createRef({ owner, repo, ref: `refs/heads/${branchName}`, sha: ref.object.sha });
    return true;
  } catch {
    return false;
  }
}

// Create or update file
export async function createFile(token: string, owner: string, repo: string, path: string, content: string, message: string, branch: string): Promise<boolean> {
  try {
    const octokit = getOctokit(token);
    const contentEncoded = Buffer.from(content).toString('base64');
    await octokit.repos.createOrUpdateFileContents({ owner, repo, path, message, content: contentEncoded, branch });
    return true;
  } catch {
    return false;
  }
}

// Create pull request
export async function createPullRequest(token: string, owner: string, repo: string, title: string, body: string, head: string, base = 'main'): Promise<{ url: string } | null> {
  try {
    const octokit = getOctokit(token);
    const { data } = await octokit.pulls.create({ owner, repo, title, body, head, base });
    return { url: data.html_url };
  } catch {
    return null;
  }
}

// Generate branch name for fixes
export function generateFixBranchName(ruleId: string): string {
  const timestamp = Date.now();
  return `accessguard/fix-${ruleId}-${timestamp}`;
}

// Generate PR title
export function generatePRTitle(violations: Array<{ ruleId: string }>): string {
  if (violations.length === 1) {
    return `Fix accessibility issue: ${violations[0].ruleId}`;
  }
  return `Fix ${violations.length} accessibility issues`;
}

// Generate PR body
export function generatePRBody(violations: Array<{ ruleId: string; description: string; wcagCriteria?: string }>, projectUrl: string): string {
  const violationsList = violations.map(v => 
    `- **${v.ruleId}**${v.wcagCriteria ? ` (WCAG ${v.wcagCriteria})` : ''}: ${v.description}`
  ).join('\n');

  return `
## Accessibility Fixes

This PR fixes ${violations.length} accessibility violation(s) found on ${projectUrl}.

### Violations Fixed
${violationsList}

---
*Generated by [AccessGuard](https://accessguard.io)*
`;
}

// Validate write access to repository
export async function validateWriteAccess(token: string, owner: string, repo: string): Promise<boolean> {
  try {
    const octokit = getOctokit(token);
    // Try to get repository permissions
    const { data } = await octokit.repos.get({ owner, repo });
    return data.permissions?.push === true || data.permissions?.admin === true;
  } catch {
    return false;
  }
}

// Get repository details with default branch
export async function getRepositoryDetails(token: string, owner: string, repo: string): Promise<{
  fullName: string;
  name: string;
  defaultBranch: string;
  private: boolean;
} | null> {
  try {
    const octokit = getOctokit(token);
    const { data } = await octokit.repos.get({ owner, repo });
    return {
      fullName: data.full_name,
      name: data.name,
      defaultBranch: data.default_branch || 'main',
      private: data.private,
    };
  } catch {
    return null;
  }
}

/**
 * Upper bound of source content the writer reads for one pull request. The whole
 * source tree has to be scanned to prove that a match is unique, so a tree that
 * does not fit is never patched: an incomplete scan cannot prove uniqueness.
 */
const MAX_SOURCE_SCAN_BYTES = 5 * 1024 * 1024;

/**
 * Files that cannot hold markup and are not read: images, fonts, media,
 * archives and other binaries in a format that is known. Every other file of
 * the tree is read, because a file with an extension the writer does not know
 * (a template, a partial, a content file) can hold the same element as the
 * file that is patched. An ambiguous suffix (`.dat`, `.bin`) is not proof that
 * a blob is binary, so those are read as well.
 */
const BINARY_FILE_PATTERN =
  /\.(png|jpe?g|gif|webp|bmp|ico|tiff?|avif|heic|svgz|woff2?|ttf|otf|eot|mp3|mp4|m4a|mov|avi|webm|wav|ogg|flac|aac|zip|gz|tgz|bz2|xz|7z|rar|tar|pdf|docx?|xlsx?|pptx?|exe|dll|so|dylib|class|jar|wasm|pyc)$/i;

/**
 * Files that hold stylesheet source. A preprocessor stylesheet is included:
 * the destination is judged from the stylesheet the repository owns, not from
 * the subset of it the writer understands.
 */
const CSS_FILE_PATTERN = /\.(css|scss|sass|less|pcss|styl|stylus|sss|postcss)$/i;

/** Preprocessor stylesheets: their `//` comments are not CSS comments. */
const PREPROCESSOR_FILE_PATTERN = /\.(scss|sass|less|styl|stylus)$/i;

/**
 * The script files of the repository: they can create a style at runtime.
 */
const SCRIPT_FILE_PATTERN = /\.(js|jsx|mjs|cjs|ts|tsx|cts|mts)$/i;

/**
 * Inline scripts are runtime code too; an unclosed block cannot be followed
 * safely.
 */
function extractInlineScripts(content: string): { scripts: string[]; incomplete: boolean; markup: string } {
  const scripts: string[] = [];
  const bodyRanges: Array<{ start: number; end: number }> = [];
  let cursor = 0;

  while (cursor < content.length) {
    const opening = /<script(?=[\s/>])(?:"[^"]*"|'[^']*'|[^'">])*>/gi;
    opening.lastIndex = cursor;
    const open = opening.exec(content);
    if (!open) break;

    const bodyStart = open.index + open[0].length;
    const closing = /<\/script\s*>/gi;
    closing.lastIndex = bodyStart;
    const close = closing.exec(content);
    if (!close) {
      bodyRanges.push({ start: bodyStart, end: content.length });
      return { scripts, incomplete: true, markup: blankRanges(content, bodyRanges) };
    }

    scripts.push(content.slice(bodyStart, close.index));
    bodyRanges.push({ start: bodyStart, end: close.index });
    cursor = close.index + close[0].length;
  }

  return { scripts, incomplete: false, markup: blankRanges(content, bodyRanges) };
}

/** Hide inline script bodies from the markup reader without joining tokens. */
function blankRanges(content: string, ranges: Array<{ start: number; end: number }>): string {
  let result = '';
  let cursor = 0;
  for (const range of ranges) {
    result += content.slice(cursor, range.start);
    result += content.slice(range.start, range.end).replace(/[^\r\n]/g, ' ');
    cursor = range.end;
  }
  return result + content.slice(cursor);
}

/**
 * The script sources of a file.
 *
 * A browser executes the response of a `<script src>` by its MIME type, not by
 * its name, so the target of a script source is runtime code whatever its
 * suffix is.
 */
function extractScriptSources(content: string): string[] {
  const sources: string[] = [];
  const pattern = /<script\b((?:[^>"']|"[^"]*"|'[^']*')*)/gi;

  let match: RegExpExecArray | null;
  while ((match = pattern.exec(content)) !== null) {
    for (const attribute of parseTagAttributes(match[1] ?? '')) {
      if (attribute.name === 'src' && attribute.value) {
        sources.push(decodeHtmlEntities(attribute.value));
      }
    }
  }

  return sources;
}

/** Elements whose content the browser does not parse as live markup. */
const RAW_TEXT_TAGS = new Set([
  'iframe',
  'noembed',
  'noframes',
  'noscript',
  'plaintext',
  'script',
  'style',
  'textarea',
  'title',
  'xmp',
]);

interface DocumentBase {
  url: URL | null;
  problem: string | null;
}

/** The effective base URL of a document, or why it cannot be proved. */
function resolveDocumentBase(documentPath: string, content: string | null): DocumentBase {
  let documentUrl: URL;
  try {
    documentUrl = new URL(documentPath, URI_BASE);
  } catch {
    return { url: null, problem: 'the document URL cannot be resolved' };
  }

  // A script file is runtime code, not a document, and a document without a
  // <base> element has its own URL as the base. Neither is read as markup:
  // a file that is not a document may hold anything.
  if (content === null || !/<base[\s/>]/i.test(content)) {
    return { url: documentUrl, problem: null };
  }

  const extracted = extractEventHandlerAttributes(content);
  if (extracted.incomplete) {
    return { url: null, problem: 'the document base cannot be read' };
  }
  if (extracted.baseHref === null) return { url: documentUrl, problem: null };

  const href = extracted.baseHref.trim();
  if (/^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith('//')) {
    return { url: null, problem: 'the document base points outside the repository' };
  }

  try {
    const baseUrl = new URL(href, documentUrl);
    if (baseUrl.origin !== REPOSITORY_ORIGIN) {
      return { url: null, problem: 'the document base points outside the repository' };
    }
    return { url: baseUrl, problem: null };
  } catch {
    return { url: null, problem: 'the document base cannot be resolved' };
  }
}

/**
 * The live base and event-handler attributes of a document.
 *
 * Markup whose attribute value cannot be read cannot be followed safely.
 */
function extractEventHandlerAttributes(markup: string): {
  handlers: string[];
  baseHref: string | null;
  baseIds: string[];
  hasBase: boolean;
  incomplete: boolean;
} {
  const handlers: string[] = [];
  let baseHref: string | null = null;
  const baseIds: string[] = [];
  let hasBase = false;
  let templateDepth = 0;
  let cursor = 0;

  while (cursor < markup.length) {
    const open = markup.indexOf('<', cursor);
    if (open < 0) break;

    if (markup.startsWith('<!--', open)) {
      const close = markup.indexOf('-->', open + 4);
      if (close < 0) return { handlers, baseHref, baseIds, hasBase, incomplete: true };
      cursor = close + 3;
      continue;
    }

    if (markup.startsWith('<!', open) || markup.startsWith('<?', open)) {
      const close = markup.indexOf('>', open + 2);
      if (close < 0) return { handlers, baseHref, baseIds, hasBase, incomplete: true };
      cursor = close + 1;
      continue;
    }

    if (markup.startsWith('</', open)) {
      const end = markup.indexOf('>', open + 2);
      if (end < 0) return { handlers, baseHref, baseIds, hasBase, incomplete: true };
      const name = markup.slice(open + 2, end).trim().split(/[\s/]/)[0]?.toLowerCase();
      if (name === 'template' && templateDepth > 0) templateDepth--;
      cursor = end + 1;
      continue;
    }

    const nameStart = open + 1;
    if (!/[a-z]/i.test(markup[nameStart] ?? '')) {
      cursor = open + 1;
      continue;
    }

    let sectionStart = nameStart;
    while (sectionStart < markup.length && !/[\s/>]/.test(markup[sectionStart])) sectionStart++;
    const tagName = markup.slice(nameStart, sectionStart).toLowerCase();

    let index = sectionStart;
    let quote: string | null = null;
    let end = -1;
    while (index < markup.length) {
      const character = markup[index];
      if (quote) {
        if (character === quote) quote = null;
        index++;
        continue;
      }
      if (character === '"' || character === "'") {
        quote = character;
        index++;
        continue;
      }
      if (character === '>') {
        end = index;
        break;
      }
      index++;
    }
    if (end < 0 || quote) return { handlers, baseHref, baseIds, hasBase, incomplete: true };

    const attributes = parseTagAttributes(markup.slice(sectionStart, end));
    if (tagName === 'base' && templateDepth === 0) {
      hasBase = true;
      const id = attributes.find(attribute => attribute.name === 'id')?.value;
      if (id) baseIds.push(decodeHtmlEntities(id));
    }
    for (const attribute of attributes) {
      if (/^on/i.test(attribute.name) && attribute.value) {
        handlers.push(decodeHtmlEntities(attribute.value));
      }
      if (
        tagName === 'base' &&
        templateDepth === 0 &&
        baseHref === null &&
        attribute.name === 'href'
      ) {
        baseHref = decodeHtmlEntities(attribute.value);
      }
    }
    cursor = end + 1;

    if (tagName === 'template') {
      templateDepth++;
      continue;
    }
    if (RAW_TEXT_TAGS.has(tagName)) {
      if (tagName === 'plaintext') break;
      const closing = new RegExp(`</${tagName}\\s*>`, 'ig');
      closing.lastIndex = cursor;
      const close = closing.exec(markup);
      if (!close) return { handlers, baseHref, baseIds, hasBase, incomplete: true };
      cursor = close.index + close[0].length;
    }
  }

  return { handlers, baseHref, baseIds, hasBase, incomplete: false };
}

/**
 * The paths that create a style element at runtime.
 *
 * The CSS of such a style is built at runtime, so the analyser cannot read it
 * and the destination is unprovable. A style that the repository creates this
 * way can activate a rule as soon as the fix changes the selector match.
 */
const RUNTIME_STYLE_PATTERN =
  /createElement\s*\(\s*['"`]style['"`]|insertRule\s*\(|adoptedStyleSheets|\w*style\w*\s*\.\s*(?:textContent|innerHTML|innerText|cssText)\s*=|['"`][^'"`]*<style/i;

/** Reads that can gate an element mutation at runtime. */
const RUNTIME_STATE_READ_PATTERN =
  /\bgetAttributeNames\s*\(|\bgetNamedItem\s*\(|\bmatches\s*\(|\bclosest\s*\(\s*['"`][^'"`]*\[|\b(?:querySelector|querySelectorAll)\s*\(\s*['"`][^'"`]*\[/i;

/**
 * Reads of every attribute, which can react to any attribute the fix adds.
 *
 * The markup of the element carries its attributes, so a read of it is a read
 * of the attribute the fix adds. The markup of a container carries the
 * attributes of the elements it holds, so a read of it is a read of them too.
 * The text content of a container does not carry the attributes, so it is not
 * a part of this family.
 *
 * The markup of a container is read through the member `innerHTML`, in every
 * spelling the analyser can read: `body.innerHTML` and `body['innerHTML']`.
 * The blanket refusal of `outerHTML` is an accepted risk (row 88) and keeps
 * its own spelling.
 */
const RUNTIME_GENERIC_STATE_READ_PATTERN =
  /\bgetAttributeNames\s*\(|\bhasAttributes\s*\(|\.\s*attributes\b(?!\s*\.\s*getNamedItem\s*\()|\.\s*outerHTML\b|\.\s*innerHTML\b|\[\s*['"`]innerHTML['"`]\s*\]/i;

/**
 * The string a concatenation of string literals evaluates to, or null.
 *
 * Only a literal is resolved: a variable, a call or an interpolated template
 * is a name the analyser cannot read.
 */
function resolveStringExpression(expression: string): string | null {
  const parts: string[] = [];
  let part = '';
  let quote: string | null = null;
  let escaped = false;

  for (const character of expression) {
    if (quote) {
      part += character;
      if (escaped) {
        escaped = false;
      } else if (character === '\\') {
        escaped = true;
      } else if (character === quote) {
        quote = null;
      }
      continue;
    }

    if (character === '"' || character === "'" || character === '`') {
      quote = character;
      part += character;
      continue;
    }
    if (character === '+') {
      parts.push(part);
      part = '';
      continue;
    }
    part += character;
  }

  if (quote) return null;
  parts.push(part);

  let out = '';
  for (const rawPart of parts) {
    const literal = /^(['"`])((?:\\.|(?!\1)[^\\])*)\1$/.exec(rawPart.trim());
    if (!literal) return null;
    // An interpolated template is not a constant.
    if (literal[1] === '`' && literal[2]?.includes('${')) return null;
    out += literal[2] ?? '';
  }

  return out || null;
}

/**
 * The name of a computed member: a string literal or a number.
 *
 * `fns[0]` names the member `0` and `fns['0']` names the same member, so an
 * unrelated computed call is neither a DOM write nor a name the analyser
 * cannot read.
 */
function resolveMemberName(expression: string): string | null {
  const resolved = resolveStringExpression(expression);
  if (resolved !== null) return resolved;
  const trimmed = expression.trim();
  return /^\d+$/.test(trimmed) ? trimmed : null;
}

/**
 * The DOM methods that read one attribute by name.
 *
 * The family is a pattern, not a list of names: every method that reads a
 * single attribute — `getAttribute`, `getAttributeNode`, `hasAttribute` and
 * their namespaced variants (`getAttributeNS`, `getAttributeNodeNS`,
 * `hasAttributeNS`) — belongs to it, while a method that only *writes* an
 * attribute (`toggleAttribute`) does not. The namespaced variants read the
 * **local** name, which is their second argument, because the namespace comes
 * first.
 */
const ATTRIBUTE_READ_PATTERN = /^(?:get|has)attribute(?:node)?(?:ns)?$/;

/** The method that reads an attribute of a named node map. */
const NAMED_ITEM_READ = 'getnameditem';

/**
 * The argument that names the attribute a read method reads.
 *
 * Null when the method does not read an attribute by name.
 */
function attributeReadPosition(name: string): number | null {
  const lower = name.toLowerCase();
  if (lower === NAMED_ITEM_READ) return 0;
  if (!ATTRIBUTE_READ_PATTERN.test(lower)) return null;
  return lower.endsWith('ns') ? 1 : 0;
}

/** True when a method reads an attribute by name. */
function isAttributeReadMethod(name: string): boolean {
  return attributeReadPosition(name) !== null;
}

/**
 * The members of an expression, and the computed ones it cannot resolve.
 *
 * A dot member, an optional-dot member (`?.name`), a computed member
 * (`['name']`) and an optional computed member (`?.['name']`) are all members
 * of the chain, and a call contributes no member: the arguments of
 * `querySelectorAll('img')` are not members of the callee, so
 * `Element.prototype.getAttribute?.call` ends in `call` while
 * `Reflect['get']` ends in `get`.
 */
function calleeMembers(callee: string): { name: string | null; computed: boolean }[] {
  const members: { name: string | null; computed: boolean }[] = [];
  let i = 0;

  while (i < callee.length) {
    const character = callee[i] as string;

    if (/\s/.test(character)) {
      i++;
      continue;
    }

    if (character === '?') {
      // An optional access: `?.member` and `?.[member]` read the same member,
      // and an optional call `?.(` is a call.
      i++;
      while (i < callee.length && /\s/.test(callee[i] as string)) i++;
      if (callee[i] === '.') i++;
      continue;
    }

    if (character === '.') {
      i++;
      while (i < callee.length && /\s/.test(callee[i] as string)) i++;
      const member = /^[A-Za-z_$][\w$]*/.exec(callee.slice(i));
      if (!member) break;
      members.push({ name: member[0], computed: false });
      i += member[0].length;
      continue;
    }

    if (character === '[') {
      const end = callee.indexOf(']', i);
      if (end === -1) break;
      const resolved = resolveMemberName(callee.slice(i + 1, end).trim());
      members.push({ name: resolved, computed: resolved === null });
      i = end + 1;
      continue;
    }

    if (character === '(') {
      const end = callee.indexOf(')', i);
      if (end === -1) break;
      i = end + 1;
      continue;
    }

    const member = /^[A-Za-z_$][\w$]*/.exec(callee.slice(i));
    if (!member) break;
    members.push({ name: member[0], computed: false });
    i += member[0].length;
  }

  return members;
}

/**
 * One member of a member chain.
 *
 * A dot member (`a.b`), an optional-dot member (`a?.b`), a computed member
 * (`a['b']`), an optional computed member (`a?.['b']`) and an optional access
 * of a computed member (`a?.['b']` after a dot) all read a member of the
 * chain, so every one of them is part of the pattern.
 */
const MEMBER_ACCESS_SOURCE =
  '(?:\\s*\\.\\s*[A-Za-z_$][\\w$]*' +
  '|\\s*\\?\\s*\\.\\s*[A-Za-z_$][\\w$]*' +
  '|\\s*\\?\\s*\\.\\s*\\[[^\\]]*\\]' +
  '|\\s*\\[\\s*[^\\]]*?\\s*\\]' +
  '|\\s*\\?\\s*\\[[^\\]]*\\])';

/** A method call and the receiver it is called on. */
const METHOD_CALL_PATTERN = new RegExp(
  `([A-Za-z_$][\\w$]*(?:${MEMBER_ACCESS_SOURCE}|\\s*\\([^()\\n]*\\))*)\\s*(?:\\?\\.\\s*)?\\(`,
  'g'
);

/**
 * A tagged-template invocation: `tag`text`` calls `tag` with the template
 * strings as its first argument.
 */
const TAGGED_TEMPLATE_CALL_PATTERN = new RegExp(
  `([A-Za-z_$][\\w$]*(?:${MEMBER_ACCESS_SOURCE}|\\s*\\([^()\\n]*\\))*)\\s*\\x60([^\\x60]*)\\x60`,
  'g'
);

/**
 * A call whose callee is an object literal.
 *
 * `({assign: Object.assign}).assign(element, source)` calls the member of an
 * object literal, so its callee does not start with an identifier.
 */
const LITERAL_CALL_PATTERN =
  /\(\s*(\{[\s\S]*?\})\s*\)\s*\.\s*([A-Za-z_$][\w$]*(?:\s*\.\s*[A-Za-z_$][\w$]*)*)\s*\(/g;

/**
 * A method a callee holds, and the receiver it is called on.
 */
interface HeldMethod {
  /** The name of the method, when the analyser can read it. */
  name: string | null;
  /** True when the name is a computed member the analyser cannot read. */
  computed: boolean;
  /** The receiver the method is called on, when the analyser can read it. */
  receiver: string | null;
  /** The arguments the method receives. */
  args: string[] | null;
}

/** The items of an array literal, when it is one. */
function arrayItems(list: string): string[] | null {
  const trimmed = list.trim();
  if (!trimmed.startsWith('[') || !trimmed.endsWith(']')) return null;
  return splitTopLevel(trimmed.slice(1, -1))
    .map(item => item.trim())
    .filter(item => item !== '');
}

/**
 * The name of the property a descriptor reads.
 *
 * `Object.getOwnPropertyDescriptor(Element.prototype,'getAttribute')` reads
 * the descriptor of the property `getAttribute`, so the value it holds is the
 * method of that property.
 */
function descriptorPropertyName(descriptor: string): string | null {
  const segments = parseChain(descriptor);
  const last = segments[segments.length - 1];
  if (!last || last.name === null) return null;
  if (last.name.toLowerCase() !== 'getownpropertydescriptor') return null;
  if (!last.args || last.args.length < 2) return null;
  return resolveStringExpression((last.args[1] ?? '').trim());
}

/**
 * The name of the member an expression ends with.
 */
function lastMemberName(expression: string): string | null {
  const segments = parseChain(expression);
  const last = segments[segments.length - 1];
  return last?.name ?? null;
}

/**
 * True when a segment of a chain is the reflective namespace.
 *
 * The reflective utilities are read by their owner: `Reflect.get(...)` is a
 * reflective read and `map.get(...)` is an ordinary method of a map.
 */
function isReflectMember(segments: ChainSegment[], index: number): boolean {
  const segment = segments[index];
  return segment?.name?.toLowerCase() === 'reflect';
}

/**
 * The methods a script holds, by the holders they arrive through.
 *
 * A method is a value, not a spelling: `img.getAttribute`, a name it is
 * assigned to, a bound method, a prototype member and the value of a property
 * descriptor all hold the same method. The reader resolves the value the
 * callee holds, so a read through a holder is a read of the method it holds.
 */
class HeldMethods {
  /** The expression every name holds. */
  private readonly expressions = new Map<string, string>();

  constructor(content: string) {
    for (const match of statementsOf(content).matchAll(NAMED_ASSIGNMENT_PATTERN)) {
      const name = match[1] ?? '';
      const expression = (match[2] ?? '').trim();
      if (!name || !expression) continue;
      this.expressions.set(name, expression);
    }
  }

  /**
   * The method a call holds.
   *
   * `holder.call(receiver, ...)` and `holder.apply(receiver, [...])` call the
   * method the holder holds, with the receiver they are given.
   */
  resolveCall(callee: string, args: string[] | null): HeldMethod | null {
    const trimmed = callee.trim();
    const segments = parseChain(trimmed);
    const last = segments[segments.length - 1];
    if (!last) return null;

    if (
      last.name !== null &&
      (last.name === 'call' || last.name === 'apply') &&
      segments.length >= 2
    ) {
      const held = stripMembers(trimmed, 1);
      if (held === null) return null;
      const receiver = args && args.length > 0 ? (args[0] ?? null) : null;
      let methodArgs: string[] | null = null;
      if (last.name === 'apply') {
        const list = args && args.length > 1 ? (args[1] ?? null) : null;
        methodArgs = list === null ? null : arrayItems(list);
      } else {
        methodArgs = args ? args.slice(1) : null;
      }
      const method = this.resolveMethod(held, methodArgs, 0);
      if (!method) return null;
      return { ...method, receiver: receiver ?? method.receiver };
    }

    // A reflective property read fetches the method it names; it does not call
    // it. The read is a read of the attribute only when the fetched method is
    // called, which the `.call` and the `.apply` branch above follow.
    if (last.name === 'get' && segments.length >= 2 && isReflectMember(segments, segments.length - 2)) {
      return null;
    }

    return this.resolveMethod(trimmed, args, 0);
  }

  /**
   * The method an expression holds.
   */
  private resolveMethod(
    expression: string,
    args: string[] | null,
    depth: number
  ): HeldMethod | null {
    if (depth > 4) return null;
    const trimmed = expression.trim();
    if (!trimmed) return null;

    // A name holds the method it was assigned.
    if (/^[A-Za-z_$][\w$]*$/.test(trimmed)) {
      const held = this.expressions.get(trimmed);
      if (held === undefined) return null;
      return this.resolveMethod(held, args, depth + 1);
    }

    const segments = parseChain(trimmed);
    const last = segments[segments.length - 1];
    if (!last) return null;

    // A bound method holds the method it binds.
    if (last.name === 'bind' && segments.length >= 2) {
      const held = stripMembers(trimmed, 1);
      if (held === null) return null;
      const method = this.resolveMethod(held, args, depth + 1);
      if (!method) return null;
      const bound = last.args && last.args.length > 0 ? (last.args[0] ?? null) : null;
      return { ...method, receiver: bound ?? method.receiver };
    }

    // The value of a property descriptor holds the method the property names.
    if (last.name === 'value' && segments.length >= 2) {
      const descriptor = stripMembers(trimmed, 1);
      if (descriptor === null) return null;
      const named = descriptorPropertyName(descriptor);
      if (named === null) return null;
      return { name: named, computed: false, receiver: null, args };
    }

    // A reflected property holds the method it names: `Reflect.get(holder,
    // 'getAttribute')`.
    if (last.name === 'get' && segments.length >= 2 && isReflectMember(segments, segments.length - 2)) {
      const named =
        last.args && last.args.length > 1
          ? resolveStringExpression((last.args[1] ?? '').trim())
          : null;
      if (named === null) return null;
      return { name: named, computed: false, receiver: null, args };
    }

    return {
      name: last.name,
      computed: last.name === null,
      receiver: stripMembers(trimmed, 1),
      args,
    };
  }
}

/**
 * A read of an attribute, and the element it reads.
 */
interface AttributeRead {
  /** The attribute the read names, when the analyser can read it. */
  name: string | null;
  /** The receiver the read is called on, when the analyser can read it. */
  receiver: string | null;
  /** True when the name is a computed member the analyser cannot read. */
  computed: boolean;
}

/**
 * The attribute names a script reads through a DOM call, and the element each
 * read is called on.
 *
 * The spelling of the call does not matter: `img.getAttribute('alt')`,
 * `img.getAttribute?.('alt')`, `img['get'+'Attribute']('alt')` and
 * `Element.prototype.getAttribute.call(img,'alt')` all read the `alt`
 * attribute of the image. The holder of the method does not matter either:
 * `var g=img.getAttribute; g.call(img,'alt')` reads the same attribute. A
 * method name or an attribute name the analyser cannot resolve is a generic
 * state read.
 */
function attributeReadCalls(content: string): AttributeRead[] {
  const reads: AttributeRead[] = [];
  const methods = new HeldMethods(content);

  for (const match of content.matchAll(METHOD_CALL_PATTERN)) {
    const members = calleeMembers(match[1] ?? '');
    if (members.length === 0) continue;

    const held = methods.resolveCall(
      match[1] ?? '',
      readCallArguments(content, match.index + match[0].length)
    );
    if (!held) continue;

    if (held.name === null) {
      // A computed method name may be an attribute read.
      if (held.computed) {
        reads.push({ name: null, receiver: held.receiver, computed: true });
      }
      continue;
    }
    if (!isAttributeReadMethod(held.name)) continue;

    // The namespaced methods read the local name, which follows the namespace.
    const position = attributeReadPosition(held.name) ?? 0;
    const argument = held.args && held.args.length > position ? held.args[position] : null;
    reads.push({
      name: argument === null ? null : resolveStringExpression(argument.trim()),
      receiver: held.receiver,
      computed: false,
    });
  }

  // A tagged-template invocation is a call: `img.getAttribute`alt`` calls the
  // method with the template strings as its first argument, so it reads the
  // attribute the template names.
  for (const match of content.matchAll(TAGGED_TEMPLATE_CALL_PATTERN)) {
    const members = calleeMembers(match[1] ?? '');
    if (members.length === 0) continue;
    const method = members[members.length - 1];
    if (method.name === null || !isAttributeReadMethod(method.name)) continue;
    reads.push({
      name: resolveStringExpression(`\`${match[2] ?? ''}\``),
      receiver: stripMembers(match[1] ?? '', 1),
      computed: false,
    });
  }

  return reads;
}

/** The attribute names a script reads, and the ones it cannot resolve. */
function attributeNameReads(content: string): { name: string | null }[] {
  return attributeReadCalls(content).map(read => ({ name: read.name }));
}

/** A computed property read such as `element["al"+"t"]`. */
const COMPUTED_PROPERTY_READ_PATTERN = /\b[A-Za-z_$][\w$]*\s*(?:\?\.)?\s*\[\s*([^\]]*)\]/g;

/**
 * The arguments of a call, split at the commas outside nested calls.
 *
 * This is only used for the small DOM APIs whose property-name argument the
 * analyser has to read. A call it cannot read stays unresolved.
 */
function readCallArguments(source: string, from: number): string[] | null {
  return callSpan(source, from)?.args ?? null;
}

/**
 * The arguments of a call and the position after it.
 *
 * The position is what a member chain needs: the call of a chain is one
 * segment of it, and the chain continues after it.
 */
function callSpan(source: string, from: number): { args: string[]; end: number } | null {
  const args: string[] = [];
  let start = from;
  let depth = 0;
  let quote: string | null = null;
  let escaped = false;

  for (let i = from; i < source.length; i++) {
    const character = source[i] as string;

    if (quote) {
      if (escaped) escaped = false;
      else if (character === '\\') escaped = true;
      else if (character === quote) quote = null;
      continue;
    }

    if (character === '"' || character === "'" || character === '`') {
      quote = character;
      continue;
    }
    if (character === '(' || character === '[' || character === '{') {
      depth++;
      continue;
    }
    if (character === ')' || character === ']' || character === '}') {
      if (depth === 0) {
        if (character !== ')') return null;
        args.push(source.slice(start, i));
        return { args, end: i + 1 };
      }
      depth--;
      continue;
    }
    if (character === ',' && depth === 0) {
      args.push(source.slice(start, i));
      start = i + 1;
    }
  }

  return null;
}

/** The Reflect property readers whose second argument names a property. */
const REFLECT_PROPERTY_METHODS = new Set(['get', 'getownpropertydescriptor']);

/** An expression that is a member chain the analyser can read. */
const MEMBER_CHAIN_EXPRESSION = new RegExp(
  `^[A-Za-z_$][\\w$]*(?:${MEMBER_ACCESS_SOURCE})*$`
);

/**
 * A Reflect property read and the receiver it reads from.
 *
 * The spelling of the call does not matter: `Reflect.get(obj,'alt')`,
 * `Reflect['get'](obj,'alt')`, `Reflect?.get(obj,'alt')` and
 * `Reflect.get?.(obj,'alt')` all read the `alt` property. A receiver that is
 * not a member chain cannot be resolved, so the read is a generic state read.
 */
function reflectPropertyReads(content: string): { receiver: string; name: string | null }[] {
  const reads: { receiver: string; name: string | null }[] = [];

  for (const match of content.matchAll(METHOD_CALL_PATTERN)) {
    const members = calleeMembers(match[1] ?? '');
    if (members.length < 2) continue;

    const method = members[members.length - 1];
    if (method.name === null || !REFLECT_PROPERTY_METHODS.has(method.name.toLowerCase())) continue;
    const object = members[members.length - 2];
    if (object.name === null || object.name.toLowerCase() !== 'reflect') continue;

    const args = readCallArguments(content, match.index + match[0].length);
    const receiver = args && args.length > 0 ? (args[0] ?? '').trim() : '';
    const expression = args && args.length > 1 ? args[1] : null;
    if (!MEMBER_CHAIN_EXPRESSION.test(receiver)) {
      // The receiver cannot be resolved: the read may be of any object.
      reads.push({ receiver: '', name: null });
      continue;
    }

    reads.push({
      receiver,
      name: expression === null ? null : resolveStringExpression(expression.trim()),
    });
  }

  return reads;
}

/** The property names a Reflect reader reads, and the ones it cannot resolve. */
function reflectPropertyNameReads(content: string): { name: string | null }[] {
  return reflectPropertyReads(content).map(read => ({ name: read.name }));
}

/** A selector argument passed to a DOM selection API. */
const SELECTOR_READ_PATTERN =
  /\b(?:matches|closest|querySelector|querySelectorAll)\s*\(\s*([^)]*)\)/gi;

/** The property names a script reads, and the ones it cannot resolve. */
function propertyNameReads(content: string): { name: string | null }[] {
  return computedPropertyReads(content).map(read => ({ name: read.name }));
}

/** A computed property read and the object it reads from. */
function computedPropertyReads(content: string): { object: string; name: string | null }[] {
  const reads: { object: string; name: string | null }[] = [];

  for (const match of content.matchAll(COMPUTED_PROPERTY_READ_PATTERN)) {
    const expression = (match[1] ?? '').trim();
    if (/^\d+$/.test(expression)) continue;
    const bracket = match[0].indexOf('[');
    reads.push({
      object: bracket === -1 ? '' : match[0].slice(0, bracket).trim(),
      name: resolveStringExpression(expression),
    });
  }

  return reads;
}

/** The selectors a script reads, and the ones it cannot resolve. */
function selectorNameReads(content: string): { name: string | null }[] {
  const reads: { name: string | null }[] = [];

  for (const match of content.matchAll(SELECTOR_READ_PATTERN)) {
    reads.push({ name: resolveStringExpression((match[1] ?? '').trim()) });
  }

  return reads;
}

/** The attributes a selector names, and whether one is unreadable. */
interface SelectorAttributes {
  names: string[];
  dynamic: boolean;
}

/** The element a selector names: the last compound of the selector. */
function selectorSubject(selector: string): string {
  const parts = selector.split(/[\s>+~]+/).filter(Boolean);
  return parts[parts.length - 1] ?? selector.trim();
}

/** The class names a selector names. */
function selectorClasses(selector: string): string[] {
  const names: string[] = [];
  for (const match of selector.matchAll(/\.([A-Za-z_][\w-]*)/g)) names.push(match[1] ?? '');
  return names;
}

/**
 * True when a literal selector can name one of the elements the fix
 * introduced.
 *
 * The selector names an element by its tag, its id, one of its classes or one
 * of its attributes, so a script that selects one of them reaches the element
 * the fix introduced. The values of the attribute selectors are not compared:
 * a selector that names the attribute of the element is close enough.
 */
function selectorNamesIntroducedElement(
  selector: string,
  elements: { tag: string; classes: Set<string>; id: string | null; attributes: Map<string, string> }[]
): boolean {
  const subject = selectorSubject(selector);
  const tag = /^([A-Za-z][\w-]*)/.exec(subject)?.[1]?.toLowerCase() ?? null;
  const id = /#([A-Za-z_][\w-]*)/.exec(subject)?.[1] ?? null;
  const classes = selectorClasses(subject);
  const attributes = selectorAttributes(subject).names;

  return elements.some(element => {
    if (tag !== null && tag !== element.tag.toLowerCase()) return false;
    if (id !== null && id !== element.id) return false;
    if (classes.some(name => !element.classes.has(name))) return false;
    if (attributes.some(name => !element.attributes.has(name))) return false;
    return true;
  });
}

/**
 * True when a script selects one of the elements the fix introduced.
 *
 * A literal selector names an element by its tag, its id, one of its classes
 * or one of its attributes. A selector the analyser cannot resolve may name
 * one of them as well, so it fails closed.
 */
function scriptSelectsIntroducedElement(
  content: string,
  elements: { tag: string; classes: Set<string>; id: string | null; attributes: Map<string, string> }[]
): boolean {
  if (elements.length === 0) return false;

  for (const read of selectionSelectorReads(content)) {
    if (read === null) return true;
    if (selectorNamesIntroducedElement(read, elements)) return true;
  }

  for (const read of tagNameReads(content)) {
    if (read === null) return true;
    if (elements.some(element => element.tag.toLowerCase() === read.toLowerCase())) return true;
  }

  return false;
}

/** The attribute names a selector names, and whether one is unreadable. */
function selectorAttributes(selector: string): SelectorAttributes {
  const names: string[] = [];
  let dynamic = false;

  for (const match of selector.matchAll(/\[\s*([^\s~^$=\]#:]+)/g)) {
    const name = match[1] ?? '';
    if (!/^[A-Za-z_][\w-]*$/.test(name)) {
      dynamic = true;
      continue;
    }
    names.push(name.toLowerCase());
  }

  return { names, dynamic };
}

/**
 * True when a script reads an attribute whose name it cannot resolve.
 *
 * The read may be the attribute the fix adds, so the script reacts to the fix
 * in a way the analyser cannot follow: it is a generic state read.
 */
function scriptReadsDynamicAttribute(content: string): boolean {
  return attributeNameReads(content).some(read => read.name === null);
}

/** True when a computed property name cannot be read statically. */
function scriptReadsDynamicProperty(content: string): boolean {
  return (
    computedPropertyReads(content).some(read => {
      if (read.name !== null) return false;
      // A keyword in front of a bracket is not a computed property read: it
      // is the statement it begins (`return [x]`).
      const role = KEYWORDS.get(read.object.toLowerCase());
      return role !== 'statement' && role !== 'owner';
    }) || reflectPropertyNameReads(content).some(read => read.name === null)
  );
}

/**
 * True when a script reads a property of an element.
 *
 * A property read of the element may read the attribute the fix adds, so the
 * script reacts to the fix and the writer fails closed. The receiver decides:
 * a read of an object that holds another element is not a read of the patched
 * element. A receiver the analyser cannot read may be the element, so it fails
 * closed as well.
 */
function readsElementProperty(content: string, bindings: ElementBindings): boolean {
  for (const read of reflectPropertyReads(content)) {
    const target = read.receiver;
    // A receiver the analyser cannot resolve may be the element.
    if (target === '') return true;
    const value = bindings.values.resolve(target);
    if (value.kind === 'element' || value.kind === 'unreadable') return true;
  }

  return false;
}

/** True when a selector argument or its attribute name cannot be read. */
function scriptReadsDynamicSelector(content: string): boolean {
  return selectorNameReads(content).some(
    read => read.name === null || selectorAttributes(read.name).dynamic
  );
}

/** An assignment operator, including the compound ones. */
const ASSIGNMENT_OPERATOR_SOURCE =
  String.raw`(?:\*\*=|<<=|>>=|\|\|=|&&=|\?\?=|\+=|-=|\*=|\/=|%=|=(?![=>]))`;

/** The DOM methods that write an attribute, and the argument that names it. */
const ATTRIBUTE_WRITING_METHODS = new Map<string, number>([
  ['setattribute', 0],
  ['setattributens', 1],
  ['removeattribute', 0],
  ['removeattributens', 1],
  ['toggleattribute', 0],
  ['setattributenode', 0],
  ['removeattributenode', 0],
]);

/** The class list methods that write a class. */
const CLASS_LIST_WRITING_METHODS = new Set(['add', 'remove', 'toggle', 'replace']);

/** The inline style methods that write a property. */
const STYLE_WRITING_METHODS = new Set(['setproperty', 'removeproperty']);

/** The DOM methods that change the markup of an element. */
const ELEMENT_MUTATION_METHODS = new Set([
  'after',
  'append',
  'appendchild',
  'before',
  'insertadjacentelement',
  'insertadjacenthtml',
  'insertbefore',
  'prepend',
  'replacechildren',
  'replacechild',
  'replacewith',
]);

/** The class name assignments of a script. */
const CLASS_NAME_ASSIGNMENT_PATTERN = new RegExp(
  String.raw`\bclassName\s*${ASSIGNMENT_OPERATOR_SOURCE}`,
  'i'
);

/** The whole inline style assignments of a script, such as `element.style = '…'`. */
const STYLE_ASSIGNMENT_PATTERN = new RegExp(
  String.raw`\.\s*style\s*${ASSIGNMENT_OPERATOR_SOURCE}`,
  'i'
);

/** The inline style property assignments of a script, such as `element.style.top = '0'`. */
const STYLE_PROPERTY_ASSIGNMENT_PATTERN = new RegExp(
  String.raw`\.\s*style\s*\.\s*[A-Za-z_$][\w$]*\s*${ASSIGNMENT_OPERATOR_SOURCE}`,
  'i'
);

/** The markup replacements of a script, such as `element.outerHTML = '…'`. */
const MARKUP_ASSIGNMENT_PATTERN = new RegExp(
  String.raw`\.\s*(?:outerHTML|innerHTML)\s*${ASSIGNMENT_OPERATOR_SOURCE}`,
  'i'
);

/**
 * The attribute an attribute-writing call writes.
 *
 * The name is an argument of the call: the first one for `setAttribute` and
 * `removeAttribute`, the second one for the namespaced spellings, because the
 * namespace comes first. A name the analyser cannot read is null.
 */
function writtenAttributeName(method: string, args: string[] | null): string | null {
  const position = ATTRIBUTE_WRITING_METHODS.get(method.toLowerCase());
  if (position === undefined) return null;
  const argument = args && args.length > position ? args[position] : null;
  return argument === null ? null : resolveStringExpression(argument.trim());
}

/** A DOM mutation the reader follows. */
interface RuntimeMutation {
  /** True when the script mutates an element. */
  mutates: boolean;
  /** True when the mutation writes a name the analyser cannot read. */
  dynamic: boolean;
}

/**
 * The DOM mutations a script performs.
 *
 * Every statically resolvable spelling counts: the attribute methods, the
 * class, the inline style, the attribute node, the markup and the object
 * assignment. A method name the analyser cannot resolve may be a DOM mutation
 * it cannot follow, and a mutation whose written name it cannot read may write
 * the attribute the fix adds: both fail closed like a generic state read.
 */
function runtimeMutations(content: string, bindings: ElementBindings): RuntimeMutation {
  let mutates = false;
  let dynamic = false;

  for (const call of scriptCalls(content)) {
    const methodName = call.method;
    const args = call.args;

    if (methodName === null) {
      // A computed method name may be a DOM mutation the analyser cannot
      // follow: the script fails closed when it reads state as well. A
      // computed call on a receiver that cannot be an element (`fns[i]()`)
      // mutates nothing the fix adds.
      if (call.receiver === null) continue;
      const object = chainObject(call.receiver, bindings);
      if (object.kind === 'element' || object.kind === 'unreadable') {
        mutates = true;
        dynamic = true;
      }
      continue;
    }

    const name = methodName.toLowerCase();
    const receiverName =
      call.receiver === null
        ? null
        : (splitMember(call.receiver).member?.toLowerCase() ?? null);

    if (ATTRIBUTE_WRITING_METHODS.has(name)) {
      mutates = true;
      if (writtenAttributeName(methodName, args) === null) dynamic = true;
      continue;
    }

    if (receiverName === 'classlist' && CLASS_LIST_WRITING_METHODS.has(name)) {
      mutates = true;
      // `toggle` names the class first and takes the force flag second.
      const names = args ? (name === 'toggle' ? args.slice(0, 1) : args) : [];
      if (names.length === 0) {
        dynamic = true;
        continue;
      }
      for (const className of names) {
        if (resolveStringExpression(className.trim()) === null) dynamic = true;
      }
      continue;
    }

    if (receiverName === 'style' && STYLE_WRITING_METHODS.has(name)) {
      mutates = true;
      const argument = args && args.length > 0 ? args[0] : null;
      if (argument === null || resolveStringExpression(argument.trim()) === null) dynamic = true;
      continue;
    }

    if (ELEMENT_MUTATION_METHODS.has(name)) {
      mutates = true;
      continue;
    }

    // `Object.assign(element, source)` and its spellings write to the element
    // they receive as an argument, not to their receiver.
    const utility = objectUtilityCall(call.constructed, args, bindings);
    if (utility && utility.method !== null && OBJECT_UTILITY_METHODS.has(utility.method)) {
      mutates = true;
      // The written names are the keys of the object: a literal without a
      // spread names them, anything else the analyser cannot read.
      if (utility.args === null) dynamic = true;
      else if (objectUtilityAttributes(utility.method, utility.args).some(attribute => attribute === null)) {
        dynamic = true;
      }
    }
  }

  // A tagged-template invocation is a call: the tag receives the template
  // strings as its first argument.
  for (const match of content.matchAll(TAGGED_TEMPLATE_CALL_PATTERN)) {
    const members = calleeMembers(match[1] ?? '');
    if (members.length === 0) continue;
    const method = members[members.length - 1];
    if (method.name === null) continue;
    if (!ATTRIBUTE_WRITING_METHODS.has(method.name.toLowerCase())) continue;
    mutates = true;
    if (writtenAttributeName(method.name, [`\`${match[2] ?? ''}\``]) === null) dynamic = true;
  }

  for (const match of content.matchAll(ATTRIBUTE_VALUE_ASSIGNMENT_PATTERN)) {
    mutates = true;
    const attribute = match[2] ?? match[3] ?? null;
    if (attribute === null || resolveStringExpression(attribute.trim()) === null) dynamic = true;
  }

  if (
    CLASS_NAME_ASSIGNMENT_PATTERN.test(content) ||
    STYLE_ASSIGNMENT_PATTERN.test(content) ||
    STYLE_PROPERTY_ASSIGNMENT_PATTERN.test(content) ||
    MARKUP_ASSIGNMENT_PATTERN.test(content)
  ) {
    mutates = true;
  }

  return { mutates, dynamic };
}

/**
 * The DOM methods that only read.
 *
 * A method that is not in the list is treated as a write: the analyser fails
 * closed on a runtime it cannot follow. The attribute readers the file
 * already knows (`isAttributeReadMethod`) are pure reads too, and a property
 * getter such as `textContent` is a read because only an assignment writes.
 */
const PURE_READ_METHODS = new Set([
  'getboundingclientrect',
  'getclientrects',
  'closest',
  'matches',
  'contains',
  'comparedocumentposition',
  'isequalnode',
  'getanimations',
  'getcomputedstyle',
  'queryselector',
  'queryselectorall',
  'getelementsbytagname',
  'getelementsbyclassname',
  'getelementbyid',
  'getpropertyvalue',
  'getpropertypriority',
  'hasattributes',
  'getattributenames',
]);

/**
 * The DOM methods that do not write the page.
 *
 * An iteration helper over an element collection changes nothing by itself —
 * the writes inside its callback are read separately — and the focus helpers
 * change nothing the markup or the attributes of the element depend on. A
 * method that is in neither list is treated as a write, so an unknown runtime
 * fails closed.
 */
const NON_WRITING_METHODS = new Set([
  'foreach',
  'entries',
  'keys',
  'values',
  'item',
  'focus',
  'blur',
]);

/** True when a method does not write the page. */
function isPureReadMethod(name: string): boolean {
  const lower = name.toLowerCase();
  return (
    isAttributeReadMethod(name) || PURE_READ_METHODS.has(lower) || NON_WRITING_METHODS.has(lower)
  );
}

/** The methods that remove the element they are called on. */
const DESTROYING_METHODS = new Set(['remove', 'removechild', 'replacechild', 'replacewith']);

/** The properties that replace the markup of the element they are written to. */
const DESTROYING_PROPERTIES = new Set(['innerhtml', 'outerhtml']);

/** The methods that write the class list of an element. */
const CLASS_LIST_METHODS = new Set(['add', 'remove', 'toggle', 'replace']);

/**
 * What a write may reach: the ids, tags and classes it selects.
 *
 * The reach is what tells a write of the patched element apart from a write
 * of another element: a script that removes every `img` destroys the fix, a
 * script that removes every `p` does not.
 */
interface ElementReach {
  ids: Set<string>;
  tags: Set<string>;
  classes: Set<string>;
  /** True when the reach cannot be read. */
  any: boolean;
}

/** The reach of an element the analyser cannot name. */
function unknownReach(): ElementReach {
  return { ids: new Set(), tags: new Set(), classes: new Set(), any: true };
}

/** The reach of a selector: the element it names, or the elements it may name. */
function selectorReach(selector: string): ElementReach {
  const subject = selectorSubject(selector);
  const tag = /^([A-Za-z][\w-]*)/.exec(subject)?.[1]?.toLowerCase() ?? null;
  const id = /#([A-Za-z_][\w-]*)/.exec(subject)?.[1] ?? null;
  const reach: ElementReach = { ids: new Set(), tags: new Set(), classes: new Set(), any: false };

  if (id) reach.ids.add(id);
  if (tag) reach.tags.add(tag);
  for (const name of selectorClasses(subject)) reach.classes.add(name);
  if (reach.ids.size === 0 && reach.tags.size === 0 && reach.classes.size === 0) reach.any = true;

  return reach;
}

/** One segment of a member chain. */
interface ChainSegment {
  /** The member name, when the analyser can read it. */
  name: string | null;
  /** The arguments of the call, when the segment is a call. */
  args: string[] | null;
}

/** The segments of a member chain. */
function parseChain(text: string): ChainSegment[] {
  const segments: ChainSegment[] = [];
  let i = 0;

  while (i < text.length) {
    const character = text[i] as string;

    if (/\s/.test(character)) {
      i++;
      continue;
    }

    if (character === '?') {
      // An optional access: `?.member` and `?.[member]` read the same member.
      i++;
      while (i < text.length && /\s/.test(text[i] as string)) i++;
      if (text[i] === '.') i++;
      continue;
    }

    if (character === '.') {
      i++;
      while (i < text.length && /\s/.test(text[i] as string)) i++;
      const member = /^[A-Za-z_$][\w$]*/.exec(text.slice(i));
      if (!member) break;
      segments.push({ name: member[0], args: null });
      i += member[0].length;
      continue;
    }

    if (character === '[') {
      const end = text.indexOf(']', i);
      if (end === -1) break;
      segments.push({ name: resolveMemberName(text.slice(i + 1, end).trim()), args: null });
      i = end + 1;
      continue;
    }

    if (character === '(') {
      const call = callSpan(text, i + 1);
      if (!call) break;
      const last = segments[segments.length - 1];
      if (last) last.args = call.args;
      i = call.end;
      continue;
    }

    const identifier = /^[A-Za-z_$][\w$]*/.exec(text.slice(i));
    if (!identifier) break;
    segments.push({ name: identifier[0], args: null });
    i += identifier[0].length;
  }

  return segments;
}

/** The object a chain reads. */
interface ChainObject {
  kind: 'document' | 'element' | 'other' | 'unreadable' | 'unknown';
  reach: ElementReach | null;
}

/** The object a call on the document returns. */
function documentCallObject(name: string | null, args: string[]): ChainObject {
  const argument = args[0] ? resolveStringExpression(args[0].trim()) : null;

  if (name === 'queryselector' || name === 'queryselectorall') {
    return { kind: 'element', reach: argument === null ? unknownReach() : selectorReach(argument) };
  }
  if (name === 'getelementbyid') {
    return {
      kind: 'element',
      reach:
        argument === null
          ? unknownReach()
          : { ids: new Set([argument]), tags: new Set(), classes: new Set(), any: false },
    };
  }
  if (name === 'getelementsbytagname') {
    return {
      kind: 'element',
      reach:
        argument === null
          ? unknownReach()
          : { ids: new Set(), tags: new Set([argument.toLowerCase()]), classes: new Set(), any: false },
    };
  }
  if (name === 'getelementsbyclassname') {
    return {
      kind: 'element',
      reach:
        argument === null
          ? unknownReach()
          : { ids: new Set(), tags: new Set(), classes: new Set([argument]), any: false },
    };
  }
  if (name === 'createelement') {
    return {
      kind: 'element',
      reach:
        argument === null
          ? unknownReach()
          : { ids: new Set(), tags: new Set([argument.toLowerCase()]), classes: new Set(), any: false },
    };
  }

  return { kind: 'other', reach: null };
}

/**
 * A value the script holds.
 *
 * The writer decides by the VALUE a receiver holds: an element (with the
 * reach it may have), an object (by the members it holds), an array (by the
 * items it holds), a function (by the expressions it returns), or a value the
 * analyser cannot read.
 */
type ElementValue =
  | { kind: 'element'; reach: ElementReach | null }
  | { kind: 'document' }
  | { kind: 'namespace' }
  | { kind: 'reflect' }
  | {
      kind: 'object';
      members: Map<string, string>;
      unreadable: Set<string>;
      /** The methods the holder declares, by the expressions they return. */
      methods?: Map<string, string[]>;
      root: string | null;
      path: string[];
      /** True when the holder is a class instance: a member it does not declare may be held by its prototype. */
      partial?: boolean;
    }
  | { kind: 'array'; items: string[] }
  /** The global that builds an array. */
  | { kind: 'arrayConstructor' }
  | { kind: 'function'; returns: string[] }
  | { kind: 'set'; items: string[] }
  | { kind: 'iterator'; items: string[] }
  | { kind: 'map'; entries: Array<[string, string]> }
  /** A promise, by the value it resolves to. */
  | { kind: 'promise'; value: string | null }
  /** A generator, by the values it yields. */
  | { kind: 'generator'; items: string[] }
  /** One of the object utilities, by its method name. */
  | { kind: 'utility'; method: string }
  /** A property descriptor, by the name of the property it describes. */
  | { kind: 'descriptor'; name: string | null }
  /** A value the analyser cannot place. */
  | { kind: 'unknown' }
  | { kind: 'none' }
  | { kind: 'unreadable' };

/** One step of a value chain: a member access or a call. */
interface ValueStep {
  /** The name of the member, when the analyser can read it. */
  name: string | null;
  /** The arguments of the call, when the step is a call. */
  args: string[] | null;
}

/** A chain of a value: the expression it starts with and the steps after it. */
interface ValueChain {
  /** The expression the chain starts with. */
  head: string;
  /** The steps that follow the head. */
  steps: ValueStep[];
}

/**
 * A name assigned an expression.
 *
 * The name is a variable of the script: a member of another name (`o.el = img`)
 * is not, so it is read as a member assignment instead. An arrow (`x => y`) and
 * a comparison (`x == y`) are not assignments either.
 */
const NAMED_ASSIGNMENT_PATTERN = /(?<![\w$.])([A-Za-z_$][\w$]*)\s*=(?![=><])([^;\n]+)/g;

/**
 * A member assigned on a name, with the path it is assigned at.
 *
 * `o.el = img` assigns the member `el` of `o`, and `o.a.b = img` assigns the
 * member `b` of the member `a` of `o`.
 */
const MEMBER_PATH_ASSIGNMENT_PATTERN =
  /(?<![\w$.])([A-Za-z_$][\w$]*)((?:\s*\.\s*[A-Za-z_$][\w$]*)+)\s*=(?![=><])([^;\n]+)/g;

/** A name destructured from an object. */
const OBJECT_DESTRUCTURING_PATTERN =
  /\b(?:const|let|var)\s*\{([^}]*)\}\s*=(?!=)\s*([^;\n]+)/g;

/** A name destructured from an array. */
const ARRAY_DESTRUCTURING_PATTERN =
  /\b(?:const|let|var)\s*\[([^\]]*)\]\s*=(?!=)\s*([^;\n]+)/g;

/** A name bound by a for-of loop. */
const FOR_OF_PATTERN =
  /\bfor\s*\(\s*(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s+of\s+([^)]*)\)/g;

/** An item pushed onto an array. */
const ARRAY_PUSH_PATTERN = /\b([A-Za-z_$][\w$]*)\s*\.\s*push\s*\(([^)]*)\)/g;

/** An entry a map is given after it is made. */
const MAP_SET_PATTERN = /\b([A-Za-z_$][\w$]*)\s*\.\s*set\s*\(/g;

/** An item a set is given after it is made. */
const SET_ADD_PATTERN = /\b([A-Za-z_$][\w$]*)\s*\.\s*add\s*\(/g;

/** A class the script declares. */
const CLASS_PATTERN =
  /\bclass\s+([A-Za-z_$][\w$]*)\s*(?:extends\s+[A-Za-z_$][\w$]*\s*)?\{/g;

/**
 * The statements of a script, with the bodies of its classes and the
 * parameter lists of its functions blanked.
 *
 * A class body is not a statement list: the fields of a class are read by the
 * class registry, not as variable assignments. A parameter list is not a
 * statement list either: the default of a parameter is the default of the
 * parameter, not the assignment of a variable. A default that holds a call
 * swallows the binding behind it when the assignment scanner reads it, so the
 * region is blanked BEFORE the scan — one pass, both regions.
 *
 * The braces and the parentheses stay, so the structure of the text does not
 * change and every offset stays where it was.
 */
function statementsOf(content: string): string {
  const ranges: Array<{ start: number; end: number }> = [];

  for (const match of content.matchAll(CLASS_PATTERN)) {
    const open = match.index + match[0].length - 1;
    const end = matchingBracket(content.slice(open));
    if (end === -1) continue;
    ranges.push({ start: open + 1, end: open + end });
  }

  for (const list of parameterLists(content)) {
    ranges.push({ start: list.open + 1, end: list.close });
  }

  return blankRanges(content, mergeRanges(ranges));
}

/** The ranges, merged so that none of them overlaps another. */
function mergeRanges(
  ranges: Array<{ start: number; end: number }>
): Array<{ start: number; end: number }> {
  const sorted = [...ranges].sort((left, right) => left.start - right.start);
  const merged: Array<{ start: number; end: number }> = [];
  for (const range of sorted) {
    const last = merged[merged.length - 1];
    if (last && range.start <= last.end) {
      last.end = Math.max(last.end, range.end);
      continue;
    }
    merged.push({ start: range.start, end: range.end });
  }
  return merged;
}

/** A function the script declares. */
const FUNCTION_BODY_PATTERN =
  /\b(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)\s*\(/g;

/** An arrow function, with the body it holds. */
const ARROW_FUNCTION_PATTERN = /^(?:\([^()]*\)|[A-Za-z_$][\w$]*)\s*=>\s*([\s\S]+)$/;

/** A property set through a reflective write. */
const REFLECT_SET_PATTERN =
  /\bReflect\s*\.\s*set\s*\(\s*([A-Za-z_$][\w$]*)\s*,\s*([^,]+),\s*([^)]+)\)/g;

/**
 * The role a keyword plays in a chain.
 *
 * `statement` — the keyword ends the chain: the expression in front of it is
 * a statement of its own (`return img` holds `img`).
 * `owner` — the keyword owns the group in front of it: the group is a
 * condition, not an expression (`if (x) img` holds `img`).
 * `expression` — the keyword is a part of an expression: the chain holds it
 * (`this`, `super`, `true`, `false`, `null`, `new`).
 */
type KeywordRole = 'statement' | 'owner' | 'expression';

/**
 * The keywords of the language, by the role they play in a chain.
 *
 * The vocabulary is a closed fact of the language: every keyword of
 * ECMAScript is here and every keyword here has a role, so the roles cannot
 * drift apart and the chain reader owns every statement form the language
 * defines — `with` owns its group, and a keyword is never a free name.
 */
const KEYWORDS = new Map<string, KeywordRole>([
  ['arguments', 'expression'],
  ['as', 'expression'],
  ['async', 'expression'],
  ['await', 'statement'],
  ['break', 'statement'],
  ['case', 'statement'],
  ['catch', 'owner'],
  ['class', 'statement'],
  ['const', 'statement'],
  ['continue', 'statement'],
  ['debugger', 'statement'],
  ['default', 'statement'],
  ['delete', 'statement'],
  ['do', 'statement'],
  ['else', 'statement'],
  ['enum', 'statement'],
  ['export', 'statement'],
  ['extends', 'statement'],
  ['false', 'expression'],
  ['finally', 'owner'],
  ['for', 'owner'],
  ['from', 'expression'],
  ['function', 'statement'],
  ['get', 'expression'],
  ['if', 'owner'],
  ['implements', 'expression'],
  ['import', 'statement'],
  ['in', 'statement'],
  ['instanceof', 'statement'],
  ['interface', 'expression'],
  ['let', 'statement'],
  ['meta', 'expression'],
  ['new', 'expression'],
  ['null', 'expression'],
  ['of', 'statement'],
  ['package', 'expression'],
  ['private', 'expression'],
  ['protected', 'expression'],
  ['public', 'expression'],
  ['return', 'statement'],
  ['set', 'expression'],
  ['static', 'expression'],
  ['super', 'expression'],
  ['switch', 'owner'],
  ['target', 'expression'],
  ['this', 'expression'],
  ['throw', 'statement'],
  ['true', 'expression'],
  ['try', 'owner'],
  ['typeof', 'statement'],
  ['var', 'statement'],
  ['void', 'statement'],
  ['while', 'owner'],
  ['with', 'owner'],
  ['yield', 'statement'],
]);

/**
 * The bodies the functions nested in a text hold, with the ranges they cover.
 *
 * A nested function has a name and a parameter list, or a block body, so the
 * body of a nested function is the block that follows its head.
 */
function nestedFunctionBodies(text: string): Array<[number, number]> {
  const ranges: Array<[number, number]> = [];

  for (const match of text.matchAll(/\bfunction\b|=>/g)) {
    let index = match.index + match[0].length;
    while (index < text.length && /\s/.test(text[index] as string)) index++;

    if (match[0] === '=>') {
      // The body of an arrow with a block.
      if (text[index] !== '{') continue;
    } else {
      // A generator: `function* name(`.
      if (text[index] === '*') {
        index++;
        while (index < text.length && /\s/.test(text[index] as string)) index++;
      }
      // The name of the function.
      const name = /^[A-Za-z_$][\w$]*/.exec(text.slice(index));
      if (name) index += name[0].length;
      while (index < text.length && /\s/.test(text[index] as string)) index++;
      // The parameters of the function.
      if (text[index] !== '(') continue;
      const parameters = matchingBracket(text.slice(index));
      if (parameters === -1) continue;
      index += parameters + 1;
      while (index < text.length && /\s/.test(text[index] as string)) index++;
    }

    // The body of the function.
    if (text[index] !== '{') continue;
    const end = matchingBracket(text.slice(index));
    if (end === -1) continue;
    ranges.push([index + 1, index + end]);
  }

  return ranges;
}

/**
 * A body with the bodies of the functions it nests removed.
 *
 * The `return` of a nested function belongs to that function, so the nested
 * bodies are blanked out before the returns of the body are read.
 */
function withoutNestedFunctions(body: string): string {
  const ranges = nestedFunctionBodies(body);
  let text = body;
  for (const [start, end] of ranges.reverse()) {
    text = `${text.slice(0, start)}${' '.repeat(end - start)}${text.slice(end)}`;
  }
  return text;
}

/**
 * The expressions a function body returns.
 *
 * A `return` statement names the value the function gives back. The statement
 * ends at the semicolon, at the end of the line or at the brace that closes
 * the block the `return` belongs to, so the `return` of a nested function is
 * not read as the return of the outer one.
 */
function returnedExpressions(body: string): string[] {
  const returned: string[] = [];
  const text = withoutNestedFunctions(body);

  for (const match of text.matchAll(/\breturn\b/g)) {
    let index = match.index + match[0].length;
    let depth = 0;
    let quote: string | null = null;
    let expression = '';

    while (index < text.length) {
      const character = text[index] as string;

      if (quote !== null) {
        expression += character;
        if (character === quote) quote = null;
        index++;
        continue;
      }

      if (character === '"' || character === "'" || character === '`') {
        quote = character;
        expression += character;
        index++;
        continue;
      }

      if (character === '(' || character === '[' || character === '{') {
        depth++;
        expression += character;
        index++;
        continue;
      }

      if (character === ')' || character === ']' || character === '}') {
        // The brace that closes the block ends the statement; a bracket that
        // closes an expression does not.
        if (depth === 0) break;
        depth--;
        expression += character;
        index++;
        continue;
      }

      if (depth === 0 && (character === ';' || character === '\n')) break;

      expression += character;
      index++;
    }

    const trimmed = expression.trim();
    if (trimmed) returned.push(trimmed);
  }

  return returned;
}

/**
 * The expressions a function body yields.
 *
 * A generator gives the values it yields to whoever asks for them, so the
 * expressions it yields are the values it holds.
 */
function yieldedExpressions(body: string): string[] {
  const yielded: string[] = [];
  const text = withoutNestedFunctions(body);

  for (const match of text.matchAll(/\byield\b/g)) {
    let index = match.index + match[0].length;
    let depth = 0;
    let quote: string | null = null;
    let expression = '';

    while (index < text.length) {
      const character = text[index] as string;

      if (quote !== null) {
        expression += character;
        if (character === quote) quote = null;
        index++;
        continue;
      }

      if (character === '"' || character === "'" || character === '`') {
        quote = character;
        expression += character;
        index++;
        continue;
      }

      if (character === '(' || character === '[' || character === '{') {
        depth++;
        expression += character;
        index++;
        continue;
      }

      if (character === ')' || character === ']' || character === '}') {
        if (depth === 0) break;
        depth--;
        expression += character;
        index++;
        continue;
      }

      if (depth === 0 && (character === ';' || character === '\n')) break;

      expression += character;
      index++;
    }

    const trimmed = expression.trim();
    if (trimmed) yielded.push(trimmed);
  }

  return yielded;
}

/**
 * The body of a function whose head ends at `from`.
 *
 * A body with braces is read to its closing brace; an arrow with an
 * expression body returns that expression.
 */
function functionBody(content: string, from: number): string | null {
  let index = from;
  while (index < content.length && /\s/.test(content[index] as string)) index++;
  if (content[index] === '{') {
    const end = matchingBracket(content.slice(index));
    if (end === -1) return null;
    return content.slice(index + 1, index + end);
  }
  const end = content.indexOf(';', index);
  return content.slice(index, end === -1 ? content.length : end);
}

/**
 * An expression without the braces that close a block around it.
 *
 * A class body holds `this.el=element` in a constructor, and the brace that
 * closes the constructor is not part of the expression the field holds.
 */
function trimBlockBraces(expression: string): string {
  let text = expression.trim();
  while (text.endsWith('}')) {
    const opens = (text.match(/\{/g) ?? []).length;
    const closes = (text.match(/\}/g) ?? []).length;
    if (closes <= opens) break;
    text = text.slice(0, -1).trim();
  }
  return text;
}

/** The members a class body declares. */
interface ClassMembers {
  /** The members the class holds, by name. */
  members: Map<string, string>;
  /** The members the class holds that the analyser cannot read. */
  unreadable: Set<string>;
  /** The methods the class declares, by the expressions they return. */
  methods: Map<string, string[]>;
}

/**
 * The members a class body declares.
 *
 * A field holds the expression it is given, a constructor that assigns
 * `this.name` gives the instance the same field, a **static** field is a
 * member of the class itself and a getter holds the expression it returns. A
 * setter is a member the analyser cannot read: the class holds it, but the
 * value it holds comes from the caller. A **method** is a function the
 * analyser can read: its body gives the expressions it returns. A method the
 * analyser cannot parse stays a member it cannot read.
 */
function classMembers(body: string): ClassMembers {
  const members = new Map<string, string>();
  const unreadable = new Set<string>();
  const methods = new Map<string, string[]>();

  for (const match of body.matchAll(/\bthis\s*\.\s*([A-Za-z_$][\w$]*)\s*=(?![=><])([^;\n]+)/g)) {
    const name = match[1] ?? '';
    const expression = trimBlockBraces(match[2] ?? '');
    if (!name || !expression) continue;
    members.set(name.toLowerCase(), expression);
  }

  for (const match of body.matchAll(/(?:^|[;{}\n])\s*([A-Za-z_$][\w$]*)\s*=(?![=><])([^;\n]+)/g)) {
    const name = match[1] ?? '';
    const expression = trimBlockBraces(match[2] ?? '');
    if (!name || !expression) continue;
    if (members.has(name.toLowerCase())) continue;
    members.set(name.toLowerCase(), expression);
  }

  // A static field is a member of the class itself: `static el = element`.
  for (const match of body.matchAll(/\bstatic\s+([A-Za-z_$][\w$]*)\s*=(?![=><])([^;\n]+)/g)) {
    const name = match[1] ?? '';
    const expression = trimBlockBraces(match[2] ?? '');
    if (!name || !expression) continue;
    members.set(name.toLowerCase(), expression);
  }

  // A getter holds the expression it returns.
  for (const match of body.matchAll(/\bget\s+([A-Za-z_$][\w$]*)\s*\(\s*\)\s*\{([\s\S]*?)\}/g)) {
    const name = match[1] ?? '';
    const returned = returnedExpressions(match[2] ?? '');
    if (!name || returned.length === 0) continue;
    members.set(name.toLowerCase(), returned[0] as string);
  }

  // A setter is a member the analyser cannot read.
  for (const match of body.matchAll(/\bset\s+([A-Za-z_$][\w$]*)\s*\(/g)) {
    const name = match[1] ?? '';
    if (name) unreadable.add(name.toLowerCase());
  }

  // A method is a function the analyser can read: its body gives the values
  // it returns. A method the analyser cannot parse is a member the analyser
  // cannot read.
  const parsed = classMethods(body);
  for (const match of body.matchAll(
    /(?:^|[;{}\n])\s*(?:static\s+|async\s+|\*\s*)*([A-Za-z_$][\w$]*)\s*\([^()]*\)\s*\{/g
  )) {
    const name = match[1] ?? '';
    if (!name) continue;
    const method = parsed.get(name.toLowerCase());
    if (method === undefined) {
      unreadable.add(name.toLowerCase());
      continue;
    }
    methods.set(name.toLowerCase(), returnedExpressions(method.body));
  }

  return { members, unreadable, methods };
}

/** The members an object literal holds. */
interface LiteralMembers {
  /** The members the literal holds, by name. */
  members: Map<string, string>;
  /** The members the literal holds that the analyser cannot read. */
  unreadable: Set<string>;
  /** The methods the literal declares, by the expressions they return. */
  methods: Map<string, string[]>;
}

/**
 * The members an object literal holds.
 *
 * A getter holds the expression it returns, a shorthand member holds the
 * variable of the same name and a spread makes the literal unreadable: the
 * analyser cannot tell what it holds. A **method** is a function the analyser
 * can read: its body gives the expressions it returns. A method the analyser
 * cannot parse is a member the analyser cannot read.
 */
function literalMembers(text: string): LiteralMembers | null {
  const trimmed = text.trim();
  if (!trimmed.startsWith('{')) return null;
  const end = matchingBracket(trimmed);
  if (end === -1) return null;

  const members = new Map<string, string>();
  const unreadable = new Set<string>();
  const methods = new Map<string, string[]>();
  // The methods the literal declares: the parser the house already has.
  const parsed = literalMethods(trimmed);
  for (const part of splitTopLevel(trimmed.slice(1, end))) {
    const entry = part.trim();
    if (entry === '') continue;

    // A spread holds what it spreads, and the analyser cannot read it.
    if (entry.startsWith('...')) return null;

    // A getter holds the expression it returns.
    const getter = /^(?:get\s+([A-Za-z_$][\w$]*|'[^']*'|"[^"]*")|set\s+[A-Za-z_$][\w$]*)\s*\(\s*\)\s*\{([\s\S]*)\}$/.exec(
      entry
    );
    if (getter) {
      const key = getter[1];
      if (key === undefined) return null;
      const returned = returnedExpressions(getter[2] ?? '');
      if (returned.length === 0) return null;
      members.set(key.toLowerCase(), returned[0] as string);
      continue;
    }

    // A plain member: `el: img`.
    const named = /^(?:'([^']*)'|"([^"]*)"|([A-Za-z_$][\w$]*))\s*:\s*([\s\S]+)$/.exec(entry);
    if (named) {
      const key = named[1] ?? named[2] ?? named[3] ?? '';
      members.set(key.toLowerCase(), (named[4] ?? '').trim());
      continue;
    }

    // A method is a function the analyser can read: its body gives the values
    // it returns. A method the analyser cannot parse is a member the analyser
    // cannot read.
    const method = /^([A-Za-z_$][\w$]*)\s*\([^()]*\)\s*\{[\s\S]*\}$/.exec(entry);
    if (method) {
      const name = (method[1] ?? '').toLowerCase();
      const fn = parsed.get(name);
      if (fn === undefined) {
        unreadable.add(name);
        continue;
      }
      methods.set(name, returnedExpressions(fn.body));
      continue;
    }

    // A shorthand member holds the variable of the same name.
    const shorthand = /^([A-Za-z_$][\w$]*)$/.exec(entry);
    if (!shorthand) return null;
    members.set((shorthand[1] ?? '').toLowerCase(), shorthand[1] ?? '');
  }

  return { members, unreadable, methods };
}

/**
 * Split a chain into the expression it starts with and the steps after it.
 *
 * A chain starts with a name, a group, an array literal, an object literal or
 * a `new` expression. Every member access and every call after it is a step.
 * A text that is not a chain is null.
 */
function parseValueChain(text: string): ValueChain | null {
  const trimmed = text.trim();
  if (!trimmed) return null;

  let index = 0;
  let head = '';

  // The `new` head is the expression the chain starts with, and it carries
  // the name the expression names — qualified by the global scope when it is
  // qualified (`new window.Array(…)`). Whether the qualifier changes the name
  // is the constructor's rule (resolveNew), not the chain reader's.
  const created = /^new\s+([A-Za-z_$][\w$]*(?:\s*\.\s*[A-Za-z_$][\w$]*)?)/.exec(trimmed);
  if (created) {
    const name = created[1] as string;
    index = created[0].length;
    let argumentsText = '';
    let after = index;
    while (after < trimmed.length && /\s/.test(trimmed[after] as string)) after++;
    if (trimmed[after] === '(') {
      const end = matchingBracket(trimmed.slice(after));
      if (end === -1) return null;
      argumentsText = trimmed.slice(after, after + end + 1);
      after = after + end + 1;
    }
    head = `new ${name}${argumentsText}`;
    index = after;
  } else if (trimmed[0] === '(' || trimmed[0] === '[' || trimmed[0] === '{') {
    const end = matchingBracket(trimmed);
    if (end === -1) return null;
    head = trimmed.slice(0, end + 1);
    index = end + 1;
  } else {
    const name = /^[A-Za-z_$][\w$]*/.exec(trimmed);
    if (!name) return null;
    head = name[0];
    index = name[0].length;
  }

  const steps: ValueStep[] = [];
  while (index < trimmed.length) {
    const character = trimmed[index] as string;
    if (/\s/.test(character)) {
      index++;
      continue;
    }

    if (character === '.') {
      index++;
      while (index < trimmed.length && /\s/.test(trimmed[index] as string)) index++;
      const member = /^[A-Za-z_$][\w$]*/.exec(trimmed.slice(index));
      if (!member) return null;
      steps.push({ name: member[0], args: null });
      index += member[0].length;
      continue;
    }

    if (character === '?') {
      index++;
      while (index < trimmed.length && /\s/.test(trimmed[index] as string)) index++;
      if (trimmed[index] === '.') index++;
      continue;
    }

    if (character === '[') {
      const end = matchingBracket(trimmed.slice(index));
      if (end === -1) return null;
      const key = trimmed.slice(index + 1, index + end);
      steps.push({ name: resolveMemberName(key.trim()), args: null });
      index += end + 1;
      continue;
    }

    if (character === '(') {
      const end = matchingBracket(trimmed.slice(index));
      if (end === -1) return null;
      const args = splitTopLevel(trimmed.slice(index + 1, index + end));
      const last = steps[steps.length - 1];
      if (last) last.args = args;
      else steps.push({ name: null, args });
      index += end + 1;
      continue;
    }

    return null;
  }

  return { head, steps };
}

/**
 * The sides of a conditional or a logical expression.
 *
 * `a ? b : c`, `a || b`, `a && b` and `a ?? b` hold one of their sides, so
 * the analyser reads every side of them.
 */
function splitAlternatives(text: string): string[] | null {
  let depth = 0;
  let quote: string | null = null;
  let question = -1;
  let colon = -1;

  for (let index = 0; index < text.length; index++) {
    const character = text[index] as string;
    if (quote !== null) {
      if (character === quote) quote = null;
      continue;
    }
    if (character === '"' || character === "'" || character === '`') {
      quote = character;
      continue;
    }
    if (character === '(' || character === '[' || character === '{') {
      depth++;
      continue;
    }
    if (character === ')' || character === ']' || character === '}') {
      depth--;
      continue;
    }
    if (depth !== 0) continue;

    if (character === '?' && text[index + 1] === '?') {
      return [text.slice(0, index), text.slice(index + 2)];
    }
    if (character === '|' && text[index + 1] === '|') {
      return [text.slice(0, index), text.slice(index + 2)];
    }
    if (character === '&' && text[index + 1] === '&') {
      return [text.slice(0, index), text.slice(index + 2)];
    }
    if (character === '?') {
      if (text[index + 1] === '.') continue;
      question = index;
      continue;
    }
    if (character === ':' && question !== -1 && colon === -1) colon = index;
  }

  if (question !== -1 && colon !== -1) {
    return [text.slice(question + 1, colon), text.slice(colon + 1)];
  }
  return null;
}

/** The reach that covers two reaches. */
function mergeReach(left: ElementReach | null, right: ElementReach | null): ElementReach | null {
  if (left === null) return right;
  if (right === null) return left;
  if (left.any || right.any) return unknownReach();
  return {
    ids: new Set([...left.ids, ...right.ids]),
    tags: new Set([...left.tags, ...right.tags]),
    classes: new Set([...left.classes, ...right.classes]),
    any: false,
  };
}

/**
 * The values the script holds, by the holders they arrive through.
 *
 * An element reaches a script through many holders: a member of an object
 * literal, a destructured name, a member assigned on a variable, an item of
 * an array, a value a function returns, a class field, a map entry. The
 * resolver follows those holders, so the writer decides by the VALUE a
 * receiver holds and not by the spelling of the receiver.
 *
 * A value the analyser cannot read is `unreadable`: the write may reach the
 * patched element, so it fails closed. A name the analyser cannot relate to
 * the patched element holds `none`: it is another element, and the write
 * leaves the patched element alone.
 */
class ElementValues {
  /** The expression every name holds. */
  private readonly expressions = new Map<string, string>();

  /** The members every name is given, by the path they are given at. */
  private readonly assignments = new Map<string, Map<string, string>>();

  /** The expressions every function returns. */
  private readonly returns = new Map<string, string[]>();

  /** The fields every class declares. */
  private readonly classes = new Map<string, ClassMembers>();

  /** The values every generator yields. */
  private readonly generators = new Map<string, string[]>();

  /** The iterable every for-of binding walks. */
  private readonly iterables = new Map<string, string>();

  /** The items every array is given. */
  private readonly pushed = new Map<string, string[]>();

  /** The entries every map is given after it is made. */
  private readonly mapEntries = new Map<string, Array<[string, string]>>();

  /** The items every set is given after it is made. */
  private readonly setItems = new Map<string, string[]>();

  /** The bindings the resolver reads the elements and the call sites from. */
  private readonly bindings: ElementBindings;

  constructor(content: string, bindings: ElementBindings) {
    this.bindings = bindings;

    // The brackets of the script: a parameter list ends at the parenthesis
    // that matches the one that opens it.
    const closes = closingBrackets(content);

    // The statements of the script: the class bodies and the parameter lists
    // are blanked, so the default of a parameter is not read as the
    // assignment of a variable.
    for (const match of statementsOf(content).matchAll(NAMED_ASSIGNMENT_PATTERN)) {
      const name = match[1] ?? '';
      const expression = (match[2] ?? '').trim();
      if (!name || !expression) continue;
      this.expressions.set(name, expression);
    }

    // A parameter with a default holds the default it is given.
    for (const [name, value] of parameterDefaults(content)) {
      if (this.expressions.has(name)) continue;
      this.expressions.set(name, value);
    }

    for (const match of content.matchAll(MEMBER_PATH_ASSIGNMENT_PATTERN)) {
      const root = match[1] ?? '';
      const path = (match[2] ?? '')
        .split('.')
        .map(part => part.trim())
        .filter(part => part !== '');
      const expression = (match[3] ?? '').trim();
      if (!root || path.length === 0 || !expression) continue;
      const members = this.assignments.get(root) ?? new Map<string, string>();
      members.set(path.join('.'), expression);
      this.assignments.set(root, members);
    }

    for (const match of content.matchAll(REFLECT_SET_PATTERN)) {
      const root = match[1] ?? '';
      const key = resolveStringExpression((match[2] ?? '').trim());
      const expression = (match[3] ?? '').trim();
      if (!root || key === null || !expression) continue;
      const members = this.assignments.get(root) ?? new Map<string, string>();
      members.set(key.toLowerCase(), expression);
      this.assignments.set(root, members);
    }

    for (const match of content.matchAll(OBJECT_DESTRUCTURING_PATTERN)) {
      const source = (match[2] ?? '').trim();
      if (!source) continue;
      for (const raw of (match[1] ?? '').split(',')) {
        const parts = raw.split(':');
        const property = (parts[0] ?? '').split('=')[0]?.trim() ?? '';
        const name = (parts[1] ?? parts[0] ?? '').split('=')[0]?.trim() ?? '';
        if (!/^[A-Za-z_$][\w$]*$/.test(property)) continue;
        if (!/^[A-Za-z_$][\w$]*$/.test(name)) continue;
        this.expressions.set(name, `${source}.${property}`);
      }
    }

    for (const match of content.matchAll(ARRAY_DESTRUCTURING_PATTERN)) {
      const source = (match[2] ?? '').trim();
      if (!source) continue;
      let index = 0;
      for (const raw of (match[1] ?? '').split(',')) {
        const name = raw.split('=')[0]?.trim() ?? '';
        if (/^[A-Za-z_$][\w$]*$/.test(name)) {
          this.expressions.set(name, `${source}[${index}]`);
        }
        index++;
      }
    }

    for (const match of content.matchAll(FOR_OF_PATTERN)) {
      const name = match[1] ?? '';
      const iterable = (match[2] ?? '').trim();
      if (!name || !iterable) continue;
      this.iterables.set(name, iterable);
    }

    for (const match of content.matchAll(ARRAY_PUSH_PATTERN)) {
      const name = match[1] ?? '';
      if (!name) continue;
      const items = splitTopLevel(match[2] ?? '')
        .map(item => item.trim())
        .filter(item => item !== '');
      if (items.length === 0) continue;
      this.pushed.set(name, [...(this.pushed.get(name) ?? []), ...items]);
    }

    // A map that is filled after it is made holds the entries it is given.
    for (const match of content.matchAll(MAP_SET_PATTERN)) {
      const name = match[1] ?? '';
      if (!name) continue;
      const args = readCallArguments(content, match.index + match[0].length);
      if (!args || args.length < 2) continue;
      const entries = this.mapEntries.get(name) ?? [];
      entries.push([(args[0] ?? '').trim(), (args[1] ?? '').trim()]);
      this.mapEntries.set(name, entries);
    }

    // A set that is filled after it is made holds the items it is given.
    for (const match of content.matchAll(SET_ADD_PATTERN)) {
      const name = match[1] ?? '';
      if (!name) continue;
      const args = readCallArguments(content, match.index + match[0].length);
      if (!args || args.length === 0) continue;
      const items = this.setItems.get(name) ?? [];
      items.push((args[0] ?? '').trim());
      this.setItems.set(name, items);
    }

    for (const match of content.matchAll(FUNCTION_BODY_PATTERN)) {
      const name = match[1] ?? '';
      if (!name) continue;
      // The head of the function ends with the parenthesis that closes its
      // parameter list; the body is the block that follows it.
      const list = parameterListAt(content, match.index + match[0].length - 1, closes);
      if (!list) continue;
      const body = functionBody(content, list.close + 1);
      if (body === null) continue;
      // A generator yields the values it gives: the value it holds is the
      // generator, not the value it yields.
      if (match[0].includes('*')) {
        this.generators.set(name, yieldedExpressions(body));
        continue;
      }
      this.returns.set(name, returnedExpressions(body));
    }

    for (const match of content.matchAll(FUNCTION_ASSIGNMENT_PATTERN)) {
      const name = match[1] ?? '';
      if (!name || this.returns.has(name)) continue;
      const assigned = assignedFunction(content, match.index + match[0].length, closes);
      if (!assigned) continue;
      const returned = assigned.body.trim().startsWith('{')
        ? returnedExpressions(assigned.body)
        : [assigned.body.trim()];
      if (returned.length === 0) continue;
      this.returns.set(name, returned);
    }

    for (const match of content.matchAll(CLASS_PATTERN)) {
      const name = match[1] ?? '';
      if (!name) continue;
      const open = match.index + match[0].length - 1;
      const end = matchingBracket(content.slice(open));
      if (end === -1) continue;
      this.classes.set(name, classMembers(content.slice(open + 1, open + end)));
    }
  }

  /** What an expression holds. */
  resolve(text: string, depth = 0): ElementValue {
    if (depth > 6) return { kind: 'unreadable' };
    const trimmed = text.trim();
    if (!trimmed) return { kind: 'none' };

    // A literal is another value: a number, a string and a boolean are not
    // the patched element and not a holder the analyser cannot place. A
    // template that holds an interpolation is not a literal: the analyser
    // cannot read the value it holds.
    if (/^(?:true|false|null|undefined|NaN|Infinity|-?\d+(?:\.\d+)?)$/.test(trimmed)) {
      return { kind: 'none' };
    }
    if (
      /^['"`]/.test(trimmed) &&
      !trimmed.includes('${') &&
      resolveStringExpression(trimmed) !== null
    ) {
      return { kind: 'none' };
    }

    // A conditional or a logical expression holds one of its sides.
    const alternatives = splitAlternatives(trimmed);
    if (alternatives) {
      return this.merge(alternatives.map(part => this.resolve(part, depth + 1)));
    }

    // An arrow function holds the expressions it returns.
    const arrow = ARROW_FUNCTION_PATTERN.exec(trimmed);
    if (arrow) return this.functionValue(arrow[1] ?? '', depth);

    const chain = parseValueChain(trimmed);
    if (!chain) return { kind: 'unreadable' };

    let value = this.resolveHead(chain.head, depth);
    for (const step of chain.steps) {
      value = this.applyStep(value, step, depth);
      if (value.kind === 'unreadable') return value;
    }
    return value;
  }

  /**
   * The value that covers several values.
   *
   * A holder the analyser cannot place wins over every other value: the write
   * through it may reach the patched element. An element wins over a value
   * that is another value, and a utility keeps its method.
   */
  private merge(values: ElementValue[]): ElementValue {
    if (values.length === 0) return { kind: 'none' };
    if (values.length === 1) return values[0] as ElementValue;

    let reach: ElementReach | null = null;
    let found = false;
    let utility: string | null = null;
    let unknown = false;
    let object: Extract<ElementValue, { kind: 'object' }> | null = null;
    let array: string[] | null = null;
    let set: string[] | null = null;
    let map: Array<[string, string]> | null = null;

    for (const value of values) {
      if (value.kind === 'unreadable') return { kind: 'unreadable' };
      if (value.kind === 'unknown') {
        unknown = true;
        continue;
      }
      if (value.kind === 'utility') {
        utility = utility ?? value.method;
        continue;
      }
      if (value.kind === 'element') {
        found = true;
        reach = mergeReach(reach, value.reach);
        continue;
      }
      if (value.kind === 'object') {
        if (!object) {
          object = value;
          continue;
        }
        // Two objects hold the members of both.
        const members = new Map(object.members);
        for (const [name, expression] of value.members) members.set(name, expression);
        const unreadable = new Set(object.unreadable);
        for (const name of value.unreadable) unreadable.add(name);
        const methods = new Map(object.methods ?? []);
        for (const [name, returns] of value.methods ?? []) methods.set(name, returns);
        object = { ...value, members, unreadable, methods, partial: object.partial || value.partial };
        continue;
      }
      if (value.kind === 'array') {
        array = [...(array ?? []), ...value.items];
        continue;
      }
      if (value.kind === 'set') {
        set = [...(set ?? []), ...value.items];
        continue;
      }
      if (value.kind === 'map') {
        map = [...(map ?? []), ...value.entries];
        continue;
      }
      // Every other value is another value.
    }

    // A holder the analyser cannot place wins: the write through it may reach
    // the patched element.
    if (unknown) return { kind: 'unknown' };
    if (found) return { kind: 'element', reach };
    if (utility) return { kind: 'utility', method: utility };
    if (object) return object;
    if (array) return { kind: 'array', items: array };
    if (set) return { kind: 'set', items: set };
    if (map) return { kind: 'map', entries: map };
    return { kind: 'none' };
  }

  /** What an arrow function holds: the expressions it returns. */
  private functionValue(body: string, depth: number): ElementValue {
    const trimmed = body.trim();
    if (trimmed.startsWith('{')) {
      const end = matchingBracket(trimmed);
      if (end === -1) return { kind: 'unreadable' };
      return { kind: 'function', returns: returnedExpressions(trimmed.slice(1, end)) };
    }
    return { kind: 'function', returns: [trimmed] };
  }

  /** What the expression a chain starts with holds. */
  private resolveHead(head: string, depth: number): ElementValue {
    const trimmed = head.trim();
    if (!trimmed) return { kind: 'none' };

    // A `new` expression.
    if (trimmed.startsWith('new ')) return this.resolveNew(trimmed, depth);

    // An arrow function holds the expressions it returns.
    const arrow = ARROW_FUNCTION_PATTERN.exec(trimmed);
    if (arrow) return this.functionValue(arrow[1] ?? '', depth);

    // A group holds the expression it wraps.
    if (trimmed.startsWith('(')) {
      const end = matchingBracket(trimmed);
      if (end !== trimmed.length - 1) return { kind: 'unreadable' };
      return this.resolve(trimmed.slice(1, end), depth + 1);
    }

    // An array literal holds its items.
    if (trimmed.startsWith('[')) return this.arrayValue(trimmed, depth);

    // An object literal holds its members.
    if (trimmed.startsWith('{')) {
      const literal = literalMembers(trimmed);
      if (!literal) return { kind: 'unreadable' };
      return {
        kind: 'object',
        members: literal.members,
        unreadable: literal.unreadable,
        methods: literal.methods,
        root: null,
        path: [],
      };
    }

    // A name holds what it was given.
    if (/^[A-Za-z_$][\w$]*$/.test(trimmed)) return this.resolveName(trimmed, depth);

    // A literal value holds nothing the analyser can use.
    if (/^['"`]/.test(trimmed)) return { kind: 'none' };
    if (/^(?:true|false|null|undefined|NaN|Infinity|-?\d)/.test(trimmed)) return { kind: 'none' };

    return { kind: 'unreadable' };
  }

  /** What a `new` expression holds. */
  private resolveNew(text: string, depth: number): ElementValue {
    const match = /^new\s+([A-Za-z_$][\w$]*)/.exec(text);
    if (!match) return { kind: 'unreadable' };
    // The global scope qualifies the constructor it names without changing
    // it: `new window.Set(...)` constructs the same Set as `new Set(...)`, so
    // the construction is the construction of the constructor it NAMES. The
    // qualifier must be the global scope — a member of a user object
    // (`new foo.Set(...)`) is not read as the platform constructor. The rule
    // adds no global name: it is the constructor logic below, applied to the
    // name the expression names.
    const qualified = /^new\s+([A-Za-z_$][\w$]*)\s*\.\s*([A-Za-z_$][\w$]*)/.exec(text);
    let name = match[1] as string;
    if (qualified && OBJECT_SCOPE_NAMES.has((qualified[1] as string).toLowerCase())) {
      name = qualified[2] as string;
    }
    const lower = name.toLowerCase();
    const args = this.newArguments(text);

    // A proxy forwards to its target.
    if (lower === 'proxy') {
      return this.resolve(args[0] ?? '', depth + 1);
    }

    // A set holds the items it is given.
    if (lower === 'set' || lower === 'weakset') {
      const value = this.resolve(args[0] ?? '', depth + 1);
      if (value.kind === 'array') return { kind: 'set', items: value.items };
      if (value.kind === 'unreadable') return value;
      return { kind: 'set', items: [] };
    }

    // A map holds the entries it is given.
    if (lower === 'map' || lower === 'weakmap') {
      const value = this.resolve(args[0] ?? '', depth + 1);
      if (value.kind !== 'array') {
        if (value.kind === 'unreadable') return value;
        return { kind: 'map', entries: [] };
      }
      const entries: Array<[string, string]> = [];
      for (const item of value.items) {
        const pair = this.mapPair(item);
        if (pair) entries.push(pair);
      }
      return { kind: 'map', entries };
    }

    // An array holds the arguments it is given.
    if (lower === 'array') return { kind: 'array', items: args };

    // A class gives an instance its fields. A member the class does not
    // declare may be held by its prototype, so the instance is a holder the
    // analyser reads only in part.
    const declared = this.classes.get(name);
    if (declared) {
      return {
        kind: 'object',
        members: new Map(declared.members),
        unreadable: new Set(declared.unreadable),
        methods: new Map(declared.methods),
        root: null,
        path: [],
        partial: true,
      };
    }

    // A promise resolves to the value it is given.
    if (lower === 'promise') return { kind: 'promise', value: null };

    // A DOM element.
    if (/^(?:html[a-z]*)?element$/.test(lower) || lower === 'fragment' || lower === 'text') {
      return { kind: 'element', reach: unknownReach() };
    }

    // A constructor the analyser cannot read holds another value: the
    // instance is not the patched element.
    return { kind: 'none' };
  }

  /** The arguments a `new` expression is given. */
  private newArguments(text: string): string[] {
    const open = text.indexOf('(', text.indexOf('new'));
    if (open === -1) return [];
    const end = matchingBracket(text.slice(open));
    if (end === -1) return [];
    return splitTopLevel(text.slice(open + 1, open + end));
  }

  /** The key and the value of an entry of a map. */
  private mapPair(item: string): [string, string] | null {
    const trimmed = item.trim();
    if (!trimmed.startsWith('[')) return null;
    const end = matchingBracket(trimmed);
    if (end === -1) return null;
    const parts = splitTopLevel(trimmed.slice(1, end));
    if (parts.length < 2) return null;
    return [(parts[0] ?? '').trim(), (parts[1] ?? '').trim()];
  }

  /** What an array literal holds. */
  private arrayValue(text: string, depth: number): ElementValue {
    const end = matchingBracket(text);
    if (end === -1) return { kind: 'unreadable' };

    const items: string[] = [];
    for (const part of splitTopLevel(text.slice(1, end))) {
      const trimmed = part.trim();
      if (!trimmed) continue;
      if (trimmed.startsWith('...')) {
        // A spread holds what it spreads.
        const value = this.resolve(trimmed.slice(3), depth + 1);
        if (value.kind === 'array' || value.kind === 'set') {
          items.push(...value.items);
          continue;
        }
        if (value.kind === 'unreadable') return value;
        // A spread of a value the analyser cannot place may carry an element
        // into the collection it builds, so the collection is a holder the
        // analyser cannot place.
        if (this.carriesElement(value, depth + 1)) return { kind: 'unknown' };
        continue;
      }
      items.push(trimmed);
    }
    return { kind: 'array', items };
  }

  /**
   * True when a name is a binding the script makes.
   *
   * A name in any of the registries the analyser keeps is the script's
   * binding: the element bindings, the expressions the call sites pass and
   * the expression the name was assigned, the names the analyser could not
   * place, the for-of bindings, the functions, the generators and the
   * classes. The platform global is the fallback of a name, not a binding of
   * the script, so it does not answer here.
   */
  isScriptBinding(name: string): boolean {
    return (
      this.bindings.elements.has(name) ||
      this.bindings.expressions.has(name) ||
      this.bindings.unknown.has(name) ||
      this.expressions.has(name) ||
      this.iterables.has(name) ||
      this.returns.has(name) ||
      this.generators.has(name) ||
      this.classes.has(name)
    );
  }

  /** What a name holds. */
  private resolveName(name: string, depth: number): ElementValue {
    // A keyword is never a free name: the script throws on one it never
    // binds, so a chain that starts with a keyword is not a chain at all. It
    // is a value the analyser cannot place, so it fails closed on the
    // dangerous surface only — the ordinary log through it stays written.
    const role = KEYWORDS.get(name);
    if (role === 'statement' || role === 'owner') return { kind: 'unknown' };

    // A name that holds an element holds the patched element.
    const reach = this.bindings.elements.get(name) ?? null;
    if (reach !== null) return { kind: 'element', reach };

    // The expressions the call sites bind the name to, and the expression the
    // name was assigned. A parameter with a default holds the default when no
    // call site passes one, so both are read.
    const bound = this.bindings.expressions.get(name);
    const expression = this.expressions.get(name);
    // A name the script binds somewhere but the analyser could not place is an
    // unknown holder: the write through it may reach the patched element, so
    // it wins over every other value the name holds.
    const unknown = this.bindings.unknown.has(name);
    if (bound || expression !== undefined || unknown) {
      const values = bound ? bound.map(text => this.resolve(text, depth + 1)) : [];
      if (expression !== undefined) {
        values.push(
          this.withFilled(
            name,
            this.withPushed(name, this.withRoot(this.resolve(expression, depth + 1), name, []))
          )
        );
      }
      if (unknown) values.push({ kind: 'unknown' });
      return this.merge(values);
    }

    // A name bound by a for-of loop holds an item of the iterable.
    const iterable = this.iterables.get(name);
    if (iterable !== undefined) {
      const value = this.resolve(iterable, depth + 1);
      if (value.kind === 'array' || value.kind === 'set') {
        return this.merge(value.items.map(item => this.resolve(item, depth + 1)));
      }
      if (value.kind === 'unreadable') return value;
      return { kind: 'none' };
    }

    // A function holds the expressions it returns.
    const returns = this.returns.get(name);
    if (returns !== undefined) return { kind: 'function', returns };

    // A generator holds the values it yields.
    const yields = this.generators.get(name);
    if (yields !== undefined) return { kind: 'generator', items: yields };

    // A class holds the members it declares.
    const declared = this.classes.get(name);
    if (declared !== undefined) {
      return {
        kind: 'object',
        members: new Map(declared.members),
        unreadable: new Set(declared.unreadable),
        methods: new Map(declared.methods),
        root: null,
        path: [],
      };
    }

    // The platform globals are the FALLBACK of a name: they answer only for a
    // name the script never binds, because a binding in the script shadows the
    // platform global, in every scope, for the whole script. The table is a
    // fact about the platform, so it may not grow, and the rule is
    // name-independent: it holds for a global the table does not know too.
    const lower = name.toLowerCase();
    if (lower === 'object') return { kind: 'namespace' };
    if (lower === 'reflect') return { kind: 'reflect' };
    // The global that builds an array: `Array.from`, `Array.of`. It is a
    // global the browser provides, so the free-name premise does not hold.
    if (lower === 'array') return { kind: 'arrayConstructor' };
    // The document holds the elements its selection calls name.
    if (lower === 'document') return { kind: 'document' };
    // The promise holds the value it resolves to.
    if (lower === 'promise') return { kind: 'promise', value: null };
    // The global object holds the constructor: `window.Object`.
    if (OBJECT_SCOPE_NAMES.has(lower)) {
      return {
        kind: 'object',
        members: new Map([
          ['object', 'Object'],
          ['array', 'Array'],
        ]),
        unreadable: new Set(),
        root: null,
        path: [],
      };
    }

    // A name the analyser cannot relate to the patched element holds another
    // value: it is not the patched element.
    return { kind: 'none' };
  }

  /** The object a value belongs to, when the value is an object. */
  private withRoot(value: ElementValue, root: string, path: string[]): ElementValue {
    if (value.kind !== 'object') return value;
    return {
      kind: 'object',
      members: value.members,
      unreadable: value.unreadable,
      methods: value.methods,
      root,
      path,
      partial: value.partial,
    };
  }

  /**
   * The array a name holds, with the items pushed onto it.
   *
   * `const a = []; a.push(element)` gives the array an item, so the array
   * holds it from the push on.
   */
  private withPushed(name: string, value: ElementValue): ElementValue {
    const pushed = this.pushed.get(name);
    if (!pushed || pushed.length === 0) return value;
    if (value.kind === 'array') return { kind: 'array', items: [...value.items, ...pushed] };
    return value;
  }

  /**
   * The collection a name holds, with the entries it is given after it is
   * made.
   *
   * A map that is filled after it is made holds the entries it is given, and
   * a set that is filled after it is made holds the items it is given: the
   * write through them reaches the element they carry.
   */
  private withFilled(name: string, value: ElementValue): ElementValue {
    if (value.kind === 'map') {
      const entries = this.mapEntries.get(name);
      if (!entries || entries.length === 0) return value;
      return { kind: 'map', entries: [...value.entries, ...entries] };
    }
    if (value.kind === 'set') {
      const items = this.setItems.get(name);
      if (!items || items.length === 0) return value;
      return { kind: 'set', items: [...value.items, ...items] };
    }
    return value;
  }

  /** What a step of a chain holds. */
  private applyStep(value: ElementValue, step: ValueStep, depth: number): ElementValue {
    const name = step.name?.toLowerCase() ?? null;
    const args = step.args;

    if (args === null) return this.applyMember(value, name, depth);

    // A direct call of the value: the value is the function.
    if (name === null) {
      if (value.kind === 'function') {
        return this.merge(value.returns.map(expression => this.resolve(expression, depth + 1)));
      }
      // A generator call creates the generator: the values it yields come
      // out of it, one at a time.
      if (value.kind === 'generator') return value;
      if (value.kind === 'unreadable') return value;
      // A holder the analyser cannot place stays unknown: the write through
      // it may reach the patched element.
      if (value.kind === 'unknown') return value;
      // A free name is another value: the script throws on it at runtime.
      if (value.kind === 'none') return value;
      // A call the analyser cannot model may carry an element into its
      // result, so the result is a holder the analyser cannot place.
      return this.unmodelled(value, args, depth);
    }

    return this.applyCall(value, name, args, depth);
  }

  /** What a member of a value holds. */
  private applyMember(value: ElementValue, name: string | null, depth: number): ElementValue {
    // A holder the analyser cannot place: every member of it is unknown.
    if (value.kind === 'unknown') return value;

    // A value that is another value: every member of it is another value.
    if (value.kind === 'none') return value;

    if (name === null) return { kind: 'unreadable' };

    if (value.kind === 'unreadable') return value;

    // A member of an element stays an element: the element it may reach does
    // not change.
    if (value.kind === 'element') return value;

    // The body of a document is an element. Every other member of a document
    // is an operation the analyser cannot model on a receiver that carries an
    // element: the collections of the document hold the elements of the page.
    // An index is not a member: a document is not a collection, so an index of
    // it names nothing.
    if (value.kind === 'document') {
      if (name === 'body' || name === 'head' || name === 'documentelement') {
        return { kind: 'element', reach: unknownReach() };
      }
      if (Number.isInteger(Number(name))) return { kind: 'none' };
      return this.unmodelled(value, [], depth);
    }

    // The constructor holds the object utilities.
    if (value.kind === 'namespace') {
      if (!OBJECT_UTILITY_METHODS.has(name)) return { kind: 'none' };
      return { kind: 'utility', method: name };
    }

    // The global that builds an array: its methods are called, not read.
    if (value.kind === 'arrayConstructor') return { kind: 'none' };

    // A utility holds itself: a bound utility is the utility it binds.
    if (value.kind === 'utility') {
      if (name === 'bind' || name === 'call' || name === 'apply') return value;
      return { kind: 'none' };
    }

    // The value of a descriptor is the property it describes.
    if (value.kind === 'descriptor') {
      if (name !== 'value') return { kind: 'none' };
      if (value.name === null) return { kind: 'unknown' };
      if (!OBJECT_UTILITY_METHODS.has(value.name)) return { kind: 'none' };
      return { kind: 'utility', method: value.name };
    }

    // A promise holds the value it resolves to.
    if (value.kind === 'promise') {
      if (name === 'then' || name === 'catch' || name === 'finally') return value;
      return { kind: 'none' };
    }

    if (value.kind === 'object') {
      // A member the holder cannot read is an unknown holder: the write
      // through it may reach the patched element.
      if (value.unreadable.has(name)) return { kind: 'unknown' };
      const assigned = this.assignedMember(value, name);
      const held = assigned ?? value.members.get(name);
      if (held === undefined) {
        // A method the holder declares is the function it is: its body gives
        // the values the call holds.
        const method = value.methods?.get(name);
        if (method !== undefined) return { kind: 'function', returns: method };
        // A member the literal does not hold may still be given by an
        // assignment deeper in the path.
        if (value.root !== null && this.hasPath(value.root, [...value.path, name])) {
          return {
            kind: 'object',
            members: new Map(),
            unreadable: new Set(),
            methods: new Map(),
            root: value.root,
            path: [...value.path, name],
            partial: value.partial,
          };
        }
        // A class instance holds the members its prototype gives it: a member
        // the class does not declare is a member the analyser cannot see.
        if (value.partial) return { kind: 'unknown' };
        return { kind: 'none' };
      }
      const resolved = this.resolve(held, depth + 1);
      if (resolved.kind === 'object' && value.root !== null) {
        return {
          kind: 'object',
          members: resolved.members,
          unreadable: resolved.unreadable,
          methods: resolved.methods,
          root: value.root,
          path: [...value.path, name],
          partial: resolved.partial,
        };
      }
      return resolved;
    }

    // An index of an array holds the item at that index.
    if (value.kind === 'array') {
      const index = Number(name);
      if (!Number.isInteger(index)) return { kind: 'none' };
      const item = value.items[index];
      if (item === undefined) return { kind: 'none' };
      return this.resolve(item, depth + 1);
    }

    // A bound method holds the function it binds.
    if (value.kind === 'function' && name === 'bind') return value;

    return { kind: 'none' };
  }

  /**
   * True when an expression carries an element.
   *
   * A literal carries nothing: a number, a string and a boolean are another
   * value. An expression the analyser cannot place may carry one.
   */
  private carriesText(text: string, depth: number): boolean {
    const trimmed = text.trim();
    if (!trimmed) return false;
    if (/^['"`]/.test(trimmed)) return false;
    if (/^(?:true|false|null|undefined|NaN|Infinity|-?\d)/.test(trimmed)) return false;
    return this.carriesElement(this.resolve(trimmed, depth + 1), depth + 1);
  }

  /**
   * True when a value carries an element.
   *
   * A value carries an element when the analyser can place an element inside
   * it: an element, a collection or a holder with an element in it. A holder
   * with a part the analyser cannot read carries one too: the part may hold
   * it. A document holds the elements of the page, so it carries one too. A
   * value that is another value carries nothing, and a value the analyser
   * cannot place may carry one.
   */
  private carriesElement(value: ElementValue, depth: number): boolean {
    if (value.kind === 'element') return true;
    if (value.kind === 'document') return true;
    if (value.kind === 'unknown' || value.kind === 'unreadable') return true;
    if (value.kind === 'none') return false;
    if (depth > 6) return true;

    if (
      value.kind === 'array' ||
      value.kind === 'set' ||
      value.kind === 'iterator' ||
      value.kind === 'generator'
    ) {
      return value.items.some(item => this.carriesText(item, depth + 1));
    }
    if (value.kind === 'map') {
      // The key of an entry is a value the script holds as much as the value
      // beside it: a map whose key carries an element carries an element.
      return value.entries.some(
        ([key, entry]) =>
          this.carriesText(key, depth + 1) || this.carriesText(entry, depth + 1)
      );
    }
    if (value.kind === 'object') {
      // A part the analyser cannot read may carry the element.
      if (value.unreadable.size > 0) return true;
      for (const expression of value.members.values()) {
        if (this.carriesText(expression, depth + 1)) return true;
      }
      // A method the holder declares carries what its body returns.
      const methods = value.methods;
      if (methods) {
        for (const returns of methods.values()) {
          if (returns.some(expression => this.carriesText(expression, depth + 1))) return true;
        }
      }
      return false;
    }
    if (value.kind === 'promise') {
      if (value.value === null) return false;
      return this.carriesText(value.value, depth + 1);
    }
    if (value.kind === 'function') {
      return value.returns.some(expression => this.carriesText(expression, depth + 1));
    }
    return false;
  }

  /**
   * What an operation the analyser cannot model holds.
   *
   * The operation may carry an element into its result: a collection method
   * that keeps the item, a global that returns its argument. The result is
   * then a holder the analyser cannot place, so the write through it fails
   * closed on the dangerous surface. A receiver or an argument that carries
   * nothing leaves the result another value.
   */
  private unmodelled(value: ElementValue, args: string[], depth: number): ElementValue {
    if (this.carriesElement(value, depth)) return { kind: 'unknown' };
    for (const argument of args) {
      if (this.carriesText(argument, depth + 1)) return { kind: 'unknown' };
    }
    return { kind: 'none' };
  }

  /** What a call of a member holds. */
  private applyCall(
    value: ElementValue,
    name: string,
    args: string[],
    depth: number
  ): ElementValue {
    if (value.kind === 'unreadable') return value;

    // A holder the analyser cannot place: the call through it may reach the
    // patched element, so it stays unknown.
    if (value.kind === 'unknown') return value;

    // A value that is another value: the call through it reaches another
    // value.
    if (value.kind === 'none') return value;

    // A call of a member of an object: the call of that member. A member the
    // analyser cannot read is an unknown holder: the write through it may
    // reach the patched element, so it fails closed.
    if (value.kind === 'object') {
      const member = this.applyMember(value, name, depth);
      if (member.kind === 'function') {
        return this.merge(member.returns.map(expression => this.resolve(expression, depth + 1)));
      }
      if (member.kind === 'unknown' || member.kind === 'unreadable') return member;
      return this.unmodelled(value, args, depth);
    }

    // The global `Object`.
    if (value.kind === 'namespace') {
      if (name === 'assign') return this.assigned(args, depth);
      if (name === 'values') return this.objectValues(args, depth);
      if (name === 'entries') return this.objectEntries(args, depth);
      if (name === 'keys') return this.objectKeys(args, depth);
      if (name === 'getownpropertydescriptor') return this.descriptor(args, depth);
      return this.unmodelled(value, args, depth);
    }

    // The global that builds an array.
    if (value.kind === 'arrayConstructor') {
      if (name === 'from') return this.arrayFrom(args, depth);
      if (name === 'of') return { kind: 'array', items: args };
      return this.unmodelled(value, args, depth);
    }

    // The global `Reflect`.
    if (value.kind === 'reflect') {
      if (name === 'get') return this.reflected(args, depth);
      return this.unmodelled(value, args, depth);
    }

    // A utility called through `call` or `apply` is the utility itself.
    if (value.kind === 'utility') {
      if (name === 'call' || name === 'apply') return value;
      return this.unmodelled(value, args, depth);
    }

    // A promise resolves to the value it is given.
    if (value.kind === 'promise') {
      if (name === 'resolve') {
        const argument = args[0];
        return { kind: 'promise', value: argument === undefined ? null : argument };
      }
      if (name === 'then' || name === 'catch' || name === 'finally') return value;
      return this.unmodelled(value, args, depth);
    }

    // A generator gives its first yielded value to `next`.
    if (value.kind === 'generator') {
      if (name === 'next') {
        const members = new Map<string, string>();
        const first = value.items[0];
        if (first !== undefined) members.set('value', first);
        return { kind: 'object', members, unreadable: new Set(), root: null, path: [] };
      }
      return this.unmodelled(value, args, depth);
    }

    // A function called through `call` or `apply` returns what it returns.
    if (value.kind === 'function') {
      if (name === 'call' || name === 'apply') {
        return this.merge(value.returns.map(expression => this.resolve(expression, depth + 1)));
      }
      return this.unmodelled(value, args, depth);
    }

    // A set gives its items to an iterator.
    if (value.kind === 'set') {
      if (name === 'values' || name === 'keys' || name === 'entries') {
        return { kind: 'iterator', items: value.items };
      }
      // A set that is filled holds the item it is given.
      if (name === 'add') {
        return { kind: 'set', items: [...value.items, args[0] ?? ''] };
      }
      return this.unmodelled(value, args, depth);
    }

    // An iterator gives its first item to `next`.
    if (value.kind === 'iterator') {
      if (name === 'next') {
        const members = new Map<string, string>();
        const first = value.items[0];
        if (first !== undefined) members.set('value', first);
        return { kind: 'object', members, unreadable: new Set(), root: null, path: [] };
      }
      return this.unmodelled(value, args, depth);
    }

    // A map gives the value of a key to `get`.
    if (value.kind === 'map') {
      // A map gives the values of its entries to `values`: the value of an
      // entry is the value the script holds beside its key.
      if (name === 'values') {
        return { kind: 'iterator', items: value.entries.map(([, entry]) => entry) };
      }
      if (name === 'get') {
        const key = args[0] ?? '';
        for (const [entryKey, entryValue] of value.entries) {
          if (this.sameKey(entryKey, key)) return this.resolve(entryValue, depth + 1);
        }
        return { kind: 'none' };
      }
      // A map that is filled holds the entry it is given.
      if (name === 'set') {
        return { kind: 'map', entries: [...value.entries, [args[0] ?? '', args[1] ?? '']] };
      }
      return this.unmodelled(value, args, depth);
    }

    // An array gives its items to the methods that read them.
    if (value.kind === 'array') {
      if (name === 'at') {
        const index = Number((args[0] ?? '').trim());
        const item = value.items[index];
        if (item === undefined) return { kind: 'none' };
        return this.resolve(item, depth + 1);
      }
      if (name === 'push' || name === 'unshift') {
        return { kind: 'array', items: [...value.items, ...args] };
      }
      // A method that yields an item of the collection yields the element the
      // item holds: `pop` yields the last item, `shift` the first. An empty
      // collection yields another value.
      if (name === 'pop' || name === 'shift') {
        const item = name === 'pop' ? value.items[value.items.length - 1] : value.items[0];
        if (item === undefined) return { kind: 'none' };
        return this.resolve(item, depth + 1);
      }
      return this.unmodelled(value, args, depth);
    }

    // A document gives the elements its selection calls name. Every other
    // call on a document is an operation the analyser cannot model on a
    // receiver that carries an element.
    if (value.kind === 'document') {
      const object = documentCallObject(name, args);
      if (object.kind === 'element') return { kind: 'element', reach: object.reach };
      return this.unmodelled(value, args, depth);
    }

    // An element gives the elements its selection calls name. Every other
    // call on an element is an operation the analyser cannot model on a
    // receiver that carries an element: `closest` returns the element itself
    // when it matches the selector, so the result is a holder the analyser
    // cannot place.
    if (value.kind === 'element') {
      if (name === 'queryselector' || name === 'queryselectorall') {
        const selector = args[0] ? resolveStringExpression(args[0].trim()) : null;
        return {
          kind: 'element',
          reach: selector === null ? unknownReach() : selectorReach(selector),
        };
      }
      return this.unmodelled(value, args, depth);
    }

    return this.unmodelled(value, args, depth);
  }

  /** What `Array.from` holds. */
  private arrayFrom(args: string[], depth: number): ElementValue {
    const source = args[0];
    if (source === undefined) return { kind: 'none' };

    // A mapper gives every item of the source the value it returns, so the
    // array holds what the mapper returns.
    const mapper = args[1];
    if (mapper !== undefined) {
      const items = this.mappedItems(mapper);
      if (items === null) return { kind: 'unknown' };
      return { kind: 'array', items };
    }

    const value = this.resolve(source, depth + 1);
    if (value.kind === 'array' || value.kind === 'set' || value.kind === 'iterator') {
      return { kind: 'array', items: value.items };
    }
    if (value.kind === 'map') {
      return { kind: 'array', items: value.entries.map(([key, entry]) => `[${key},${entry}]`) };
    }
    if (value.kind === 'object') {
      return { kind: 'array', items: [...value.members.values()] };
    }
    return this.unmodelled(value, [], depth);
  }

  /**
   * The values a mapper gives the items of a source.
   *
   * The mapper is read by its shape: a function expression or an arrow. The
   * values it returns are the values the array holds. A mapper the analyser
   * cannot read gives values it cannot place, so the array is a holder the
   * analyser cannot place.
   */
  private mappedItems(mapper: string): string[] | null {
    const trimmed = mapper.trim();

    // An arrow: the expression it gives, or the values it returns.
    const arrow = /^(?:\([^()]*\)|[A-Za-z_$][\w$]*)\s*=>\s*([\s\S]+)$/.exec(trimmed);
    if (arrow) {
      const body = (arrow[1] ?? '').trim();
      if (!body.startsWith('{')) return body ? [body] : [];
      const end = matchingBracket(body);
      if (end === -1) return null;
      return returnedExpressions(body.slice(1, end));
    }

    // A function expression: the values it returns.
    const fn = functionExpression(trimmed);
    if (!fn) return null;
    return returnedExpressions(fn.body);
  }

  /** What `Object.assign` holds. */
  private assigned(args: string[], depth: number): ElementValue {
    const members = new Map<string, string>();
    for (const source of args.slice(1)) {
      const value = this.resolve(source, depth + 1);
      if (value.kind === 'unreadable') return value;
      if (value.kind !== 'object') continue;
      for (const [name, expression] of value.members) members.set(name, expression);
    }
    return { kind: 'object', members, unreadable: new Set(), root: null, path: [] };
  }

  /** What `Object.values` holds. */
  private objectValues(args: string[], depth: number): ElementValue {
    const value = args[0] ? this.resolve(args[0], depth + 1) : ({ kind: 'none' } as ElementValue);
    if (value.kind !== 'object') {
      if (value.kind === 'unreadable') return value;
      return { kind: 'array', items: [] };
    }
    return { kind: 'array', items: [...value.members.values()] };
  }

  /** What `Object.entries` holds. */
  private objectEntries(args: string[], depth: number): ElementValue {
    const value = args[0] ? this.resolve(args[0], depth + 1) : ({ kind: 'none' } as ElementValue);
    if (value.kind !== 'object') {
      if (value.kind === 'unreadable') return value;
      return { kind: 'array', items: [] };
    }
    // The key of an entry is a string value: the name of the property it is
    // read from. The key is written as the string it names, so a map built
    // from the entries holds a key the analyser can compare with the one a
    // call site passes.
    return {
      kind: 'array',
      items: [...value.members].map(([name, expression]) => `['${name}',${expression}]`),
    };
  }

  /** What `Object.keys` holds. */
  private objectKeys(args: string[], depth: number): ElementValue {
    const value = args[0] ? this.resolve(args[0], depth + 1) : ({ kind: 'none' } as ElementValue);
    if (value.kind !== 'object') {
      if (value.kind === 'unreadable') return value;
      return { kind: 'array', items: [] };
    }
    return { kind: 'array', items: [...value.members.keys()].map(name => `'${name}'`) };
  }

  /** What `Reflect.get` holds. */
  private reflected(args: string[], depth: number): ElementValue {
    const target = args[0] ? this.resolve(args[0], depth + 1) : ({ kind: 'none' } as ElementValue);
    const key = args[1] ?? '';
    const name = resolveStringExpression(key.trim());
    if (name === null) return { kind: 'unreadable' };

    // `Reflect.get(Object, 'assign')` reads the utility the constructor holds.
    if (target.kind === 'namespace') {
      if (!OBJECT_UTILITY_METHODS.has(name.toLowerCase())) return { kind: 'none' };
      return { kind: 'utility', method: name.toLowerCase() };
    }

    if (target.kind !== 'object') {
      if (target.kind === 'unreadable') return target;
      if (target.kind === 'unknown') return target;
      return { kind: 'none' };
    }
    const held = target.members.get(name.toLowerCase());
    if (held === undefined) {
      if (target.unreadable.has(name.toLowerCase())) return { kind: 'unknown' };
      return { kind: 'none' };
    }
    return this.resolve(held, depth + 1);
  }

  /** What `Object.getOwnPropertyDescriptor` holds. */
  private descriptor(args: string[], depth: number): ElementValue {
    const target = args[0] ? this.resolve(args[0], depth + 1) : ({ kind: 'none' } as ElementValue);
    if (target.kind === 'unreadable') return target;
    if (target.kind === 'unknown') return target;
    if (target.kind !== 'namespace') return { kind: 'none' };
    const name = args[1] ? resolveStringExpression(args[1].trim()) : null;
    return { kind: 'descriptor', name: name === null ? null : name.toLowerCase() };
  }

  /** The member a name was given at a path. */
  private assignedMember(
    value: { root: string | null; path: string[] },
    name: string
  ): string | null {
    if (value.root === null) return null;
    const members = this.assignments.get(value.root);
    if (!members) return null;
    return members.get([...value.path, name].join('.')) ?? null;
  }

  /** True when a name is given a member deeper than a path. */
  private hasPath(root: string, path: string[]): boolean {
    const members = this.assignments.get(root);
    if (!members) return false;
    const prefix = `${path.join('.')}.`;
    for (const key of members.keys()) {
      if (key.startsWith(prefix)) return true;
    }
    return false;
  }

  /**
   * The string a key of a map names, when it names one.
   *
   * The key of an entry is a string value: a string literal names the string
   * it holds, and a name the script binds to a string literal names that
   * string. A key the analyser cannot read — a name bound to a call, a
   * property of a holder it cannot place — names no string, so it never
   * matches another key.
   */
  private keyValue(key: string): string | null {
    const trimmed = key.trim();
    if (!trimmed) return null;

    // A string literal names the string it holds.
    const literal = resolveStringExpression(trimmed);
    if (literal !== null) return literal;

    // A name the script binds to a string literal names that string.
    if (/^[A-Za-z_$][\w$]*$/.test(trimmed)) {
      const bound = this.expressions.get(trimmed);
      if (bound === undefined) return null;
      return resolveStringExpression(bound.trim());
    }

    return null;
  }

  /** True when two keys of a map name the same entry. */
  private sameKey(left: string, right: string): boolean {
    if (left.trim() === right.trim()) return true;
    const first = this.keyValue(left);
    const second = this.keyValue(right);
    return first !== null && second !== null && first === second;
  }
}

/**
 * The receiver and the member of a member access.
 *
 * `o.el` is the member `el` of the receiver `o` and `fns[index]` is a
 * computed member. A callee that is not a member access has no receiver.
 */
function splitMember(text: string): { receiver: string | null; member: string | null } {
  const trimmed = text.trim();
  if (!trimmed) return { receiver: null, member: null };

  // A computed member: `fns[index]`.
  if (trimmed.endsWith(']')) {
    const open = trimmed.lastIndexOf('[');
    if (open === -1) return { receiver: null, member: null };
    const key = trimmed.slice(open + 1, -1);
    const receiver = trimmed.slice(0, open).trim();
    return { receiver: receiver || null, member: resolveMemberName(key.trim()) };
  }

  // A named member: `o.el`.
  const identifier = /[A-Za-z_$][\w$]*$/.exec(trimmed);
  if (!identifier) return { receiver: null, member: null };
  const name = identifier[0];
  let head = trimmed.slice(0, trimmed.length - name.length).trimEnd();
  if (!head.endsWith('.')) return { receiver: null, member: name };
  head = head.slice(0, -1).trimEnd();
  if (head.endsWith('?')) head = head.slice(0, -1).trimEnd();
  return { receiver: head || null, member: name };
}

/**
 * The text of a chain without its last members.
 *
 * `img.removeAttribute.bind` without two members is `img`. A trailing call is
 * not a member: `img.removeAttribute.bind(img)` without two members is `img`
 * as well, so the call is stripped before the members are.
 */
function stripMembers(text: string, count: number): string | null {
  let trimmed = text.trim();

  // A trailing call is stripped first: the members the count reaches are the
  // ones before it.
  if (trimmed.endsWith(')')) {
    let depth = 0;
    for (let index = trimmed.length - 1; index >= 0; index--) {
      const character = trimmed[index] as string;
      if (character === ')') {
        depth++;
        continue;
      }
      if (character !== '(') continue;
      depth--;
      if (depth === 0) {
        trimmed = trimmed.slice(0, index).trim();
        break;
      }
    }
  }

  for (let index = 0; index < count; index++) {
    if (trimmed.endsWith(']')) {
      const open = trimmed.lastIndexOf('[');
      if (open === -1) return null;
      trimmed = trimmed.slice(0, open).trim();
      continue;
    }
    const identifier = /[A-Za-z_$][\w$]*$/.exec(trimmed);
    if (!identifier) return null;
    let head = trimmed.slice(0, trimmed.length - identifier[0].length).trimEnd();
    if (!head.endsWith('.')) return null;
    head = head.slice(0, -1).trimEnd();
    if (head.endsWith('?')) head = head.slice(0, -1).trimEnd();
    trimmed = head;
  }
  return trimmed || null;
}

/**
 * The name that ends before a position, whitespace apart.
 *
 * `img` ends at the position the `.` of `img.el` starts at. The owner of a
 * bracket is the name in front of it, and a space may stand between the two:
 * `if (x)` owns its bracket through the space.
 */
function nameBefore(content: string, end: number): string | null {
  let from = end;
  while (from > 0 && /\s/.test(content[from - 1] as string)) from--;
  const stop = from;
  while (from > 0 && /[\w$]/.test(content[from - 1] as string)) from--;
  if (from === stop) return null;
  return content.slice(from, stop);
}

/**
 * The position of the member access a method is read through.
 *
 * The position is the index of the `.` before the method name, or -1 when
 * the method is not a member of anything.
 */
function memberAccessBefore(content: string, methodIndex: number): number {
  let index = methodIndex;
  while (index > 0 && /\s/.test(content[index - 1] as string)) index--;
  if (index === 0 || content[index - 1] !== '.') return -1;
  return index - 1;
}

/**
 * The chain a walk found, and the boundary it stopped at.
 *
 * The chain is the expression the statement holds. The boundary tells whether
 * the walk stopped at the condition of a statement: the scanner may glue that
 * condition in front of the expression, so the two readings of the chain have
 * to be compared before the walked chain is used.
 */
interface WalkedChain {
  /** The chain the walk built. */
  chain: string;
  /** True when the walk stopped at the condition of a statement. */
  condition: boolean;
}

/**
 * The chain that ends at a position, when the chain holds brackets.
 *
 * The call pattern holds a chain of names, members and calls whose arguments
 * carry no bracket of their own. A holder the script builds — `new Map([['k',
 * img]])`, `[img]`, `Promise.resolve(img)` — carries brackets, so the pattern
 * loses the front of the chain and the call is read as a call of a name the
 * script never binds. This scanner walks the source backwards and holds the
 * whole chain, brackets and all.
 *
 * The chain of a statement is the expression the statement holds, not its
 * condition: `if (x) [img]` holds `[img]`, so the walk stops at the condition
 * and returns the expression it has built.
 */
function chainBefore(
  content: string,
  end: number,
  pairs: Map<number, number>
): WalkedChain | null {
  let index = end;
  let start = end;
  let condition = false;

  while (index > 0) {
    // The whitespace and the optional chaining of the chain.
    while (index > 0 && /[\s?]/.test(content[index - 1] as string)) index--;
    if (index === 0) break;

    const character = content[index - 1] as string;

    // A call or a group: the chain holds the whole bracket.
    if (character === ')' || character === ']') {
      const open = pairs.get(index - 1);
      if (open === undefined) break;
      // The condition of a statement ends the chain: the statement holds the
      // expression the walk has built, not the condition in front of it.
      const owner = nameBefore(content, open);
      if (owner !== null && KEYWORDS.get(owner) === 'owner') {
        condition = true;
        break;
      }
      index = open;
      start = open;
      continue;
    }

    // A name: the head of the chain or a member of it.
    if (/[A-Za-z_$0-9]/.test(character)) {
      let from = index;
      while (from > 0 && /[\w$]/.test(content[from - 1] as string)) from--;
      const name = content.slice(from, index);
      // A keyword is not a part of the chain: `return img` holds `img`.
      if (KEYWORDS.get(name) === 'statement') break;
      index = from;
      start = from;
      continue;
    }

    // A member access joins two parts of the chain.
    if (character === '.') {
      index--;
      continue;
    }

    break;
  }

  if (start === end) return null;
  return { chain: content.slice(start, end), condition };
}

/**
 * A call whose callee starts with a group.
 *
 * `({el: img}).el.removeAttribute('alt')`, `[img][0].removeAttribute('alt')`
 * and `(o.el || img).removeAttribute('alt')` call a method on a value the
 * analyser can only read from the source, so the call has to be found from
 * the group onwards.
 */
const GROUP_CALL_PATTERN = new RegExp(
  `(?<![\\w$)\\]])((\\((?:[^()]|\\([^()]*\\))*\\)|\\[[^\\[\\]]*\\])` +
    `(?:${MEMBER_ACCESS_SOURCE}|\\s*\\([^()\\n]*\\))*)\\s*(?:\\?\\.\\s*)?\\(`,
  'g'
);

/**
 * The object a chain reads, and what it may reach.
 *
 * The chain is read by the value it holds: the resolver follows the holders
 * the element arrives through, so a member of an object, an item of an array
 * or the value a function returns is read as the element it holds. A holder
 * the analyser cannot read is `unreadable`, and the write fails closed.
 */
function chainObject(receiver: string, bindings: ElementBindings): ChainObject {
  const value = bindings.values.resolve(receiver);

  if (value.kind === 'element') return { kind: 'element', reach: value.reach };
  if (value.kind === 'document') return { kind: 'document', reach: null };
  if (value.kind === 'unreadable') return { kind: 'unreadable', reach: null };
  // A holder the analyser cannot place may be the patched element: the write
  // fails closed on the dangerous surface.
  if (value.kind === 'unknown') return { kind: 'unknown', reach: null };
  return { kind: 'other', reach: null };
}

/** The elements a script can reach, by the variables that hold them. */
interface ElementBindings {
  /** The variables that hold an element, and what they may reach. */
  elements: Map<string, ElementReach>;
  /** The variables that hold a method bound to an element. */
  bound: Map<string, BoundMethod>;
  /** The variables that hold an array of elements. */
  arrays: Map<string, string[]>;
  /** The expressions a name holds at the call sites it is passed at. */
  expressions: Map<string, string[]>;
  /** The names whose value the analyser could not place. */
  unknown: Set<string>;
  /** The values the script holds, by the holders they arrive through. */
  values: ElementValues;
}
/** A method bound to an element. */
interface BoundMethod {
  /** The method the binding holds, when it can be read. */
  method: string | null;
  /** The receiver the method is called on. */
  receiver: ChainSegment[];
}

/** A variable assigned an expression. */
const VARIABLE_ASSIGNMENT_PATTERN =
  /(?:\b(?:const|let|var)\s+)?\b([A-Za-z_$][\w$]*)\s*=(?!=)\s*([^;\n]+)/g;

/** A variable destructured from an expression. */
const DESTRUCTURING_PATTERN =
  /\b(?:const|let|var)\s*\{([^}]*)\}\s*=(?!=)\s*([^;\n]+)/g;

/** A chain the analyser reads, with the calls it may hold. */
const CHAIN_SOURCE = `[A-Za-z_$][\\w$]*(?:${MEMBER_ACCESS_SOURCE}|\\s*\\([^()\\n]*\\))*`;

/**
 * A callback parameter of an iteration over a collection.
 *
 * The pattern finds the iteration and the parameters of its callback. The
 * collection the iteration walks is read from the source, so a collection
 * that carries brackets — `new Set([img])` — is read as well. The callback of
 * a collection receives a second parameter — the key of a map, the index of
 * an array or a set — so the pattern reads both.
 */
const ITERATION_CALLBACK_PATTERN = new RegExp(
  `\\.\\s*(?:forEach|map|filter|some|every|find|findIndex|flatMap)\\s*\\(\\s*` +
    `(?:function\\s*(?:\\*\\s*)?(?:\\(\\s*)?([A-Za-z_$][\\w$]*)(?:\\s*,\\s*([A-Za-z_$][\\w$]*))?|` +
    `\\(\\s*([A-Za-z_$][\\w$]*)(?:\\s*,\\s*([A-Za-z_$][\\w$]*))?\\s*\\)\\s*=>|([A-Za-z_$][\\w$]*)\\s*=>)`,
  'g'
);

/** An element of an array literal, indexed: `[element][0]`. */
const ARRAY_INDEX_PATTERN =
  /^\[([\s\S]*)\]\s*(?:\[\s*(\d+)\s*\]|\.\s*at\s*\(\s*(\d+)\s*\))/;

/** An element of an array a variable holds, indexed: `array[0]`. */
const HELD_ARRAY_INDEX_PATTERN =
  /^([A-Za-z_$][\w$]*)\s*(?:\[\s*(\d+)\s*\]|\.\s*at\s*\(\s*(\d+)\s*\))$/;

/**
 * The reach of an expression, when it can be an element.
 *
 * The reach comes from the value the expression holds: a selection call, a
 * created element, an event target, a variable that holds an element and
 * every holder the element arrives through — a member of an object, an item
 * of an array, a destructured name, the value a function returns.
 */
function expressionReach(expression: string, bindings: ElementBindings): ElementReach | null {
  const trimmed = expression.trim();
  if (!trimmed) return null;

  // A bound method keeps the reach of the element it is bound to.
  const bind = /\.\s*bind\s*\(/.exec(trimmed);
  if (bind) return expressionReach(trimmed.slice(0, bind.index), bindings);

  // The target of an event is an element.
  if (/\.\s*(?:currentTarget|target)$/.test(trimmed)) return unknownReach();

  const value = bindings.values.resolve(trimmed);
  return value.kind === 'element' ? value.reach : null;
}

/** The head of a function the script declares. */
const FUNCTION_DECLARATION_PATTERN =
  /\b(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)\s*\(/g;

/**
 * The head of a function the script assigns to a name.
 *
 * The head stops at the assignment: the function is read from the expression
 * it is given, so the parameter list is read to its matching parenthesis and
 * the body from the brace that follows it.
 */
const FUNCTION_ASSIGNMENT_PATTERN =
  /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async(?=\s|\())?\s*(?=function\s*\*?\s*\(|\(|[A-Za-z_$][\w$]*\s*=>)/g;

/**
 * A parameter list, with the range it covers.
 *
 * The list is the text between the opening parenthesis and its MATCHING
 * closing parenthesis: a default that holds a call (`a = [img()]`) has a
 * parenthesis of its own, so a scan that stops at the first `)` truncates the
 * list, the default behind it and the function that declares it.
 */
interface ParameterList {
  /** The text of the list. */
  text: string;
  /** The position of the opening parenthesis. */
  open: number;
  /** The position of the closing parenthesis. */
  close: number;
}

/**
 * The bracket that closes every bracket of a text, by the position of the one
 * it closes.
 */
function closingBrackets(text: string): Map<number, number> {
  const closes = new Map<number, number>();
  for (const [close, open] of bracketPairs(text)) closes.set(open, close);
  return closes;
}

/**
 * The parameter list that opens at a position of a text.
 *
 * The list ends at the parenthesis that MATCHES the one that opens it. The
 * brackets of the text are read once and passed in when the text is read
 * again and again: the caller knows the cost of the scan.
 */
function parameterListAt(
  text: string,
  open: number,
  closes: Map<number, number> = closingBrackets(text)
): ParameterList | null {
  if (text[open] !== '(') return null;
  const close = closes.get(open);
  if (close === undefined) return null;
  return { text: text.slice(open + 1, close), open, close };
}

/**
 * The parameter lists the script declares.
 *
 * A parameter list belongs to a function: a declaration, a function
 * expression, an arrow, a method of an object literal or of a class. The
 * argument list of a call is not one: an assignment in an argument list is an
 * assignment the script makes.
 */
function parameterLists(content: string): ParameterList[] {
  const lists: ParameterList[] = [];
  const closes = closingBrackets(content);
  // The bracket that opens every bracket, by the position of the one it closes.
  const opens = new Map<number, number>();
  for (const [close, open] of bracketPairs(content)) opens.set(close, open);

  // A function: `function f(…)` and `function (…)`.
  for (const match of content.matchAll(/\bfunction\b/g)) {
    let index = match.index + match[0].length;
    while (index < content.length && /\s/.test(content[index] as string)) index++;
    // A generator: `function* name(…)`.
    if (content[index] === '*') {
      index++;
      while (index < content.length && /\s/.test(content[index] as string)) index++;
    }
    const name = /^[A-Za-z_$][\w$]*/.exec(content.slice(index));
    if (name) index += name[0].length;
    while (index < content.length && /\s/.test(content[index] as string)) index++;
    const list = parameterListAt(content, index, closes);
    if (list) lists.push(list);
  }

  // An arrow: the list is the one in front of the `=>`.
  for (const match of content.matchAll(/\)\s*=>/g)) {
    const close = match.index;
    const open = opens.get(close);
    if (open === undefined) continue;
    lists.push({ text: content.slice(open + 1, close), open, close });
  }

  // A method: the list is the one in front of the `{` that opens the body.
  for (const match of content.matchAll(/\)\s*\{/g)) {
    const close = match.index;
    const open = opens.get(close);
    if (open === undefined) continue;
    // A statement keyword owns the group in front of it: `if (x) {` is not a
    // method.
    const name = nameBefore(content, open);
    if (name === null || KEYWORDS.has(name)) continue;
    lists.push({ text: content.slice(open + 1, close), open, close });
  }

  return lists;
}

/** The names of the parameters a parameter list declares. */
function parameterNames(list: string): string[] {
  return splitTopLevel(list)
    .map(raw => (raw.split('=')[0] ?? '').split(':')[0]?.replace(/^\.\.\./, '').trim() ?? '')
    .filter(name => /^[A-Za-z_$][\w$]*$/.test(name));
}

/**
 * The default every parameter with one holds, by the name of the parameter.
 *
 * A parameter with a default holds the default it is given, so the writer
 * reads the value the parameter holds when the call site passes none.
 */
function parameterDefaults(content: string): Map<string, string> {
  const defaults = new Map<string, string>();

  for (const list of parameterLists(content)) {
    for (const part of splitTopLevel(list.text)) {
      const equals = part.indexOf('=');
      if (equals === -1) continue;
      const name = part.slice(0, equals).trim();
      const value = part.slice(equals + 1).trim();
      if (!/^[A-Za-z_$][\w$]*$/.test(name) || !value) continue;
      if (!defaults.has(name)) defaults.set(name, value);
    }
  }

  return defaults;
}

/** A function the script holds. */
interface ScriptFunction {
  /** The parameters the function declares. */
  parameters: string[];
  /** The body of the function. */
  body: string;
}

/**
 * The function an assignment holds, when it holds one.
 *
 * The assignment holds a function expression (`const f = function (a) {…}`) or
 * an arrow (`const f = (a) => …`, `const f = a => …`). The parameter list is
 * the text between the opening parenthesis and its matching closing one.
 */
function assignedFunction(
  content: string,
  index: number,
  closes: Map<number, number>
): { parameters: string[]; body: string } | null {
  const head = content.slice(index);

  // A function expression: `function (a) {…}` or `function* (a) {…}`.
  const declaration = /^(?:async\s+)?function\s*\*?\s*\(/.exec(head);
  if (declaration) {
    const list = parameterListAt(content, index + declaration[0].length - 1, closes);
    if (!list) return null;
    const body = functionBody(content, list.close + 1);
    if (body === null) return null;
    return { parameters: parameterNames(list.text), body };
  }

  // An arrow: `(a) => …`.
  if (head.startsWith('(')) {
    const list = parameterListAt(content, index, closes);
    if (!list) return null;
    const arrow = /^\s*=>\s*/.exec(content.slice(list.close + 1));
    if (!arrow) return null;
    const body = functionBody(content, list.close + 1 + arrow[0].length);
    if (body === null) return null;
    return { parameters: parameterNames(list.text), body };
  }

  // An arrow: `a => …`.
  const single = /^([A-Za-z_$][\w$]*)\s*=>\s*/.exec(head);
  if (!single) return null;
  const body = functionBody(content, index + single[0].length);
  if (body === null) return null;
  return { parameters: parameterNames(single[1] ?? ''), body };
}

/**
 * The function a text holds, when it is a function expression.
 *
 * A function expression is a function the script writes where a value is
 * expected: `(function (e) { … })`, `((e) => …)` or `(e => …)`.
 */
function functionExpression(text: string): ScriptFunction | null {
  const trimmed = text.trim();

  // An async arrow: `async (parameters) => body` and `async parameter => body`.
  // The keyword is not part of the function: the arrow behind it is the
  // function the house reads, so the async arrow must agree with the arrow
  // (Construction K) — the shorthand and the plain arrow are both read.
  const asyncArrow = /^async\b\s*(?=\(|[A-Za-z_$][\w$]*\s*=>)/.exec(trimmed);
  if (asyncArrow) return functionExpression(trimmed.slice(asyncArrow[0].length));

  // `function name(parameters) { body }` and `function (parameters) { body }`.
  const declaration = /^(?:async\s+)?function\s*\*?\s*(?:[A-Za-z_$][\w$]*\s*)?\(/.exec(trimmed);
  if (declaration) {
    const list = parameterListAt(trimmed, declaration[0].length - 1);
    if (!list) return null;
    const brace = trimmed.slice(list.close + 1).match(/^\s*\{/);
    if (!brace) return null;
    const open = list.close + 1 + brace[0].length - 1;
    const end = matchingBracket(trimmed.slice(open));
    if (end === -1) return null;
    return {
      parameters: parameterNames(list.text),
      body: trimmed.slice(open + 1, open + end),
    };
  }

  // `(parameters) => body` and `parameter => body`.
  if (trimmed.startsWith('(')) {
    const list = parameterListAt(trimmed, 0);
    if (!list) return null;
    const arrow = /^\s*=>\s*([\s\S]+)$/.exec(trimmed.slice(list.close + 1));
    if (!arrow) return null;
    const body = (arrow[1] ?? '').trim();
    if (!body.startsWith('{')) return { parameters: parameterNames(list.text), body };
    const end = matchingBracket(body);
    if (end === -1) return null;
    return { parameters: parameterNames(list.text), body: body.slice(1, end) };
  }

  const single = /^([A-Za-z_$][\w$]*)\s*=>\s*([\s\S]+)$/.exec(trimmed);
  if (!single) return null;
  const body = (single[2] ?? '').trim();
  if (!body.startsWith('{')) return { parameters: parameterNames(single[1] ?? ''), body };
  const end = matchingBracket(body);
  if (end === -1) return null;
  return { parameters: parameterNames(single[1] ?? ''), body: body.slice(1, end) };
}

/** The methods an object literal holds. */
function literalMethods(text: string): Map<string, ScriptFunction> {
  const methods = new Map<string, ScriptFunction>();
  const trimmed = text.trim();
  if (!trimmed.startsWith('{')) return methods;
  const end = matchingBracket(trimmed);
  if (end === -1) return methods;

  for (const part of splitTopLevel(trimmed.slice(1, end))) {
    const entry = part.trim();
    // The shorthand: `name(parameters) { body }`.
    const head = /^([A-Za-z_$][\w$]*)\s*\(/.exec(entry);
    if (head) {
      const list = parameterListAt(entry, head[0].length - 1);
      if (!list) continue;
      const brace = entry.slice(list.close + 1).match(/^\s*\{/);
      if (!brace) continue;
      const open = list.close + 1 + brace[0].length - 1;
      const close = matchingBracket(entry.slice(open));
      if (close === -1) continue;
      methods.set((head[1] ?? '').toLowerCase(), {
        parameters: parameterNames(list.text),
        body: entry.slice(open + 1, open + close),
      });
      continue;
    }

    // An arrow member: `name: (parameters) => body`, `name: parameter => body`
    // and the function expression `name: function (parameters) { body }` are
    // the method the shorthand spells. A member whose value is a function is
    // a function the analyser can read: the call of the member is the call of
    // that function, so its parameters are the function's parameters and the
    // call site binds them like any other function's parameters.
    const assigned = /^([A-Za-z_$][\w$]*)\s*:\s*/.exec(entry);
    if (!assigned) continue;
    const fn = functionExpression(entry.slice(assigned[0].length));
    if (!fn) continue;
    methods.set((assigned[1] ?? '').toLowerCase(), fn);
  }

  return methods;
}

/** The methods a class body declares. */
function classMethods(body: string): Map<string, ScriptFunction> {
  const methods = new Map<string, ScriptFunction>();

  for (const match of body.matchAll(/(?:^|[;{}\n])\s*(?:static\s+|async\s+)*([A-Za-z_$][\w$]*)\s*\(([^)]*)\)\s*\{/g)) {
    const name = match[1] ?? '';
    if (!name) continue;
    const open = body.indexOf('{', match.index + match[0].length - 1);
    const end = matchingBracket(body.slice(open));
    if (end === -1) continue;
    methods.set(name.toLowerCase(), {
      parameters: parameterNames(match[2] ?? ''),
      body: body.slice(open + 1, open + end),
    });
  }

  // A class field that holds a function: `m=(e)=>…`, `m=function(…){…}` and
  // `m=async(e)=>…`. The field is a function the analyser can read, like a
  // method of the class: the call of the field is the call of that function,
  // so its parameters are bound at the call site like any other function's.
  for (const match of body.matchAll(/(?:^|[;{}\n])\s*(?:static\s+)?([A-Za-z_$][\w$]*)\s*=\s*/g)) {
    const name = (match[1] ?? '').toLowerCase();
    if (!name || methods.has(name)) continue;
    const fn = functionExpression(body.slice(match.index + match[0].length));
    if (!fn) continue;
    methods.set(name, fn);
  }

  return methods;
}

/**
 * The functions the script holds.
 *
 * A function is held by a name (`function f(…)`, `const f = function (…)`), by
 * a member of an object literal (`const o = { rm(…) }`), by a method of a
 * class (`class C { rm(…) }`) or written where a value is expected
 * (`(function (e) { … })(img)`). The resolver reads the function a callee
 * holds, so a call site binds the parameters of the function it calls.
 */
class ScriptFunctions {
  /** The function every name holds. */
  private readonly functions = new Map<string, ScriptFunction>();

  /** The object literal every name holds. */
  private readonly literals = new Map<string, string>();

  /** The array literal every name holds. */
  private readonly arrays = new Map<string, string>();

  /** The methods every class holds. */
  private readonly classes = new Map<string, Map<string, ScriptFunction>>();

  /** The instances every name holds, by the class they are made of. */
  private readonly instances = new Map<string, string>();

  /** The members assigned after a literal, by the path they are assigned at. */
  private readonly memberAssignments = new Map<string, string>();

  /** The expression every name is given. */
  private readonly given = new Map<string, string>();

  constructor(content: string) {
    // The brackets of the script: a parameter list ends at the parenthesis
    // that matches the one that opens it.
    const closes = closingBrackets(content);

    for (const match of content.matchAll(FUNCTION_DECLARATION_PATTERN)) {
      const name = match[1] ?? '';
      if (!name || this.functions.has(name)) continue;
      const list = parameterListAt(content, match.index + match[0].length - 1, closes);
      if (!list) continue;
      const body = functionBody(content, list.close + 1);
      if (body === null) continue;
      this.functions.set(name, { parameters: parameterNames(list.text), body });
    }

    for (const match of content.matchAll(FUNCTION_ASSIGNMENT_PATTERN)) {
      const name = match[1] ?? '';
      if (!name || this.functions.has(name)) continue;
      const assigned = assignedFunction(content, match.index + match[0].length, closes);
      if (!assigned) continue;
      this.functions.set(name, assigned);
    }

    for (const match of content.matchAll(VARIABLE_ASSIGNMENT_PATTERN)) {
      const name = match[1] ?? '';
      const expression = (match[2] ?? '').trim();
      if (!name || !expression.startsWith('{')) continue;
      this.literals.set(name, expression);
    }

    for (const match of content.matchAll(VARIABLE_ASSIGNMENT_PATTERN)) {
      const name = match[1] ?? '';
      const expression = (match[2] ?? '').trim();
      if (!name || !expression.startsWith('[')) continue;
      this.arrays.set(name, expression);
    }

    for (const match of content.matchAll(CLASS_PATTERN)) {
      const name = match[1] ?? '';
      if (!name) continue;
      const open = match.index + match[0].length - 1;
      const end = matchingBracket(content.slice(open));
      if (end === -1) continue;
      this.classes.set(name, classMethods(content.slice(open + 1, open + end)));
    }

    // The instances a name holds: `const c = new C()` makes the name an
    // instance of the class, so the methods of the class are the methods the
    // instance holds.
    for (const match of content.matchAll(VARIABLE_ASSIGNMENT_PATTERN)) {
      const name = match[1] ?? '';
      const expression = (match[2] ?? '').trim();
      const instance = /^(?:new\s+)?([A-Za-z_$][\w$]*)\s*\(\s*\)$/.exec(expression);
      if (!name || !instance) continue;
      this.instances.set(name, instance[1] as string);
    }

    // The members assigned after a literal: `const o = {}; o.m = (e) => …`
    // gives the member the function it is assigned.
    for (const match of content.matchAll(MEMBER_PATH_ASSIGNMENT_PATTERN)) {
      const root = match[1] ?? '';
      const path = (match[2] ?? '')
        .split('.')
        .map(part => part.trim())
        .filter(part => part !== '')
        .join('.');
      const expression = (match[3] ?? '').trim();
      if (!root || !path || !expression) continue;
      this.memberAssignments.set(`${root}.${path}`, expression);
    }

    // The expression every name is given. A name that holds a member of an
    // object literal or of a class (`const f = o.m`) and a name destructured
    // from one (`const {m} = o`) hold the member they read, so the function
    // the member holds is the function the name holds.
    const statements = statementsOf(content);
    for (const match of statements.matchAll(NAMED_ASSIGNMENT_PATTERN)) {
      const name = match[1] ?? '';
      const expression = (match[2] ?? '').trim();
      if (!name || !expression || this.given.has(name)) continue;
      this.given.set(name, expression);
    }
    for (const match of statements.matchAll(OBJECT_DESTRUCTURING_PATTERN)) {
      const source = (match[2] ?? '').trim();
      if (!source) continue;
      for (const raw of (match[1] ?? '').split(',')) {
        // `const {m} = o` and `const {m: f} = o` bind the member the script
        // reads: the renamed form binds the local name, not the property.
        const parts = raw.split(':');
        const property = (parts[0] ?? '').split('=')[0]?.trim() ?? '';
        const name = (parts[1] ?? parts[0] ?? '').split('=')[0]?.trim() ?? '';
        if (!/^[A-Za-z_$][\w$]*$/.test(property)) continue;
        if (!/^[A-Za-z_$][\w$]*$/.test(name) || this.given.has(name)) continue;
        this.given.set(name, `${source}.${property}`);
      }
    }
    // A name destructured from an array holds the item the array gives it:
    // `const [f] = a` binds the first item, and the first item of an array
    // literal is the function the name holds.
    for (const match of statements.matchAll(ARRAY_DESTRUCTURING_PATTERN)) {
      const source = (match[2] ?? '').trim();
      if (!source) continue;
      const literal = source.startsWith('[') ? source : (this.arrays.get(source) ?? '');
      if (!literal.startsWith('[')) continue;
      const items = splitTopLevel(literal.slice(1, literal.lastIndexOf(']')));
      let index = 0;
      for (const raw of (match[1] ?? '').split(',')) {
        const name = raw.split('=')[0]?.trim() ?? '';
        const item = (items[index] ?? '').trim();
        index++;
        if (!/^[A-Za-z_$][\w$]*$/.test(name) || this.functions.has(name)) continue;
        const fn = item ? functionExpression(item) : null;
        if (fn) this.functions.set(name, fn);
      }
    }
  }

  /**
   * The object literal a receiver holds.
   *
   * A literal holds itself; a group holds what it wraps; a plain name holds
   * the literal it is given; a member of a literal holds the member's value
   * when that value is a literal. A receiver the analyser cannot place holds
   * no literal.
   */
  private literalHolder(receiver: string, depth = 0): string | null {
    if (depth > 4) return null;
    const trimmed = receiver.trim();
    if (!trimmed) return null;

    if (trimmed.startsWith('{')) return trimmed;

    if (trimmed.startsWith('(')) {
      const end = matchingBracket(trimmed);
      if (end === -1) return null;
      return this.literalHolder(trimmed.slice(1, end), depth + 1);
    }

    if (/^[A-Za-z_$][\w$]*$/.test(trimmed)) return this.literals.get(trimmed) ?? null;

    const split = splitMember(trimmed);
    if (split.receiver === null || split.member === null) return null;
    const holder = this.literalHolder(split.receiver, depth + 1);
    if (holder === null) return null;
    const value = literalMembers(holder)?.members.get(split.member.toLowerCase());
    const member = value?.trim() ?? '';
    return member.startsWith('{') ? member : null;
  }

  /** The function a callee holds. */
  resolve(callee: string, depth = 0): ScriptFunction | null {
    const trimmed = callee.trim();
    if (!trimmed || depth > 4) return null;

    // A member: the method of an object literal or of a class. A member of a
    // group (`({m:…}).m`) reads the same way — the group holds the literal —
    // and a member reached through a member (`o.n.m`) reads the literal the
    // receiver holds: the function a member holds is the function the call
    // of the member calls, whatever the holder it is reached through.
    const split = splitMember(trimmed);
    if (split.receiver !== null && split.member !== null) {
      const method = split.member.toLowerCase();
      const receiver = split.receiver.trim();

      // The method of an instance of a class: `new C().rm`. The call scanner
      // spells the callee without the keyword it carries (`C().rm`), so both
      // spellings name the class the method belongs to. A held instance
      // (`const c = new C()`, then `c.rm`) is an instance of the class too.
      const instance = /^(?:new\s+)?([A-Za-z_$][\w$]*)\s*\(\s*\)$/.exec(receiver);
      if (instance) {
        return this.classes.get(instance[1] as string)?.get(method) ?? null;
      }
      const held = this.instances.get(receiver);
      if (held) {
        const heldMethod = this.classes.get(held)?.get(method);
        if (heldMethod) return heldMethod;
      }

      // The method of a class: `C.rm`. The method of the prototype of a class
      // is the method of the class: `const {m} = C.prototype`.
      const declared = this.classes.get(receiver);
      if (declared) return declared.get(method) ?? null;
      if (receiver.endsWith('.prototype')) {
        const base = receiver.slice(0, -'.prototype'.length).trim();
        const protoMethod = this.classes.get(base)?.get(method);
        if (protoMethod) return protoMethod;
      }

      // The method of an object literal: `o.rm`, `o.n.m` and `({m:…}).m`.
      const holder = this.literalHolder(receiver);
      if (holder !== null) {
        const literalMethod = literalMethods(holder).get(method);
        if (literalMethod) return literalMethod;
      }

      // The member assigned after the literal: `const o = {}; o.rm = (e) => …`
      // gives the member the function it is assigned.
      const assigned = this.memberAssignments.get(`${receiver}.${split.member}`);
      if (assigned) {
        const fn = functionExpression(assigned);
        if (fn) return fn;
        return this.resolve(assigned, depth + 1);
      }

      return null;
    }

    // A group: `(function (e) { … })` or a grouped expression.
    if (trimmed.startsWith('(')) {
      const end = matchingBracket(trimmed);
      if (end === -1) return null;
      const inner = trimmed.slice(1, end);
      const expression = functionExpression(inner);
      if (expression) return expression;
      // A comma expression holds its last element: `(0, o.m)` reads `o.m` —
      // the `0,` prefix is how the script unbinds a method from its object.
      const parts = splitTopLevel(inner);
      if (parts.length > 1) {
        const last = (parts[parts.length - 1] ?? '').trim();
        if (last) return this.resolve(last, depth + 1);
      }
      return this.resolve(inner, depth + 1);
    }

    // A plain name: a function the script declares. A name that holds a
    // member of a literal or of a class holds the function that member
    // holds: an alias (`const f = o.m`) and a destructured name
    // (`const {m} = o`) are the member they read.
    if (/^[A-Za-z_$][\w$]*$/.test(trimmed)) {
      const held = this.functions.get(trimmed);
      if (held) return held;
      const expression = this.given.get(trimmed);
      if (expression !== undefined) {
        // A name given a function expression holds that function, so the
        // expression is run through the function reader before it is resolved
        // as a name: an async arrow with no space after the keyword
        // (`const f=async(e)=>…`, the minified form) is a function the house
        // reads, and its parameters bind at the call site like any other.
        const fn = functionExpression(expression);
        if (fn) return fn;
        return this.resolve(expression, depth + 1);
      }
    }

    return null;
  }
}

/**
 * The value a call site passes to a parameter.
 *
 * The parameter holds the element the argument holds, another value, or a
 * value the analyser cannot place. A parameter the analyser cannot place is
 * an unknown holder: the write through it may reach the patched element, so
 * it fails closed.
 */
function bindParameter(
  parameter: string,
  argument: string,
  bindings: ElementBindings
): boolean {
  // A parameter the call site passes itself holds what the parameter held:
  // the declaration is not a call.
  if (argument === parameter) return false;
  // A call site that passes no argument binds nothing.
  if (argument.trim() === '') return false;
  const value = bindings.values.resolve(argument);
  if (value.kind === 'unknown' || value.kind === 'unreadable') {
    if (bindings.unknown.has(parameter)) return false;
    bindings.unknown.add(parameter);
    return true;
  }
  const expressions = bindings.expressions.get(parameter) ?? [];
  if (expressions.includes(argument)) return false;
  expressions.push(argument);
  bindings.expressions.set(parameter, expressions);
  return true;
}

/**
 * The ranges the heads of the function declarations cover.
 *
 * A declaration is not a call: the parameter list it writes is the list the
 * function declares, not an argument list a call site passes. The list ends
 * at the parenthesis that MATCHES the one that opens it.
 */
function functionDeclarationRanges(content: string): Array<[number, number]> {
  const ranges: Array<[number, number]> = [];
  const closes = closingBrackets(content);

  for (const match of content.matchAll(FUNCTION_DECLARATION_PATTERN)) {
    const list = parameterListAt(content, match.index + match[0].length - 1, closes);
    if (!list) continue;
    ranges.push([match.index, list.close]);
  }

  return ranges;
}

/** The head of a `try` block: the clause that follows it catches what it throws. */
const TRY_BLOCK_PATTERN = /\btry\s*\{/g;

/** The clause that catches the value the `try` block throws, and its parameter. */
const CATCH_CLAUSE_PATTERN = /^\s*catch\s*\(\s*([A-Za-z_$][\w$]*)\s*\)/;

/** A value the `try` block throws. */
const THROW_EXPRESSION_PATTERN = /\bthrow\s+([^\n;]+)/g;

/**
 * The elements a script can reach, by the variables that hold them.
 *
 * The bindings are read until they stop changing: an assignment may use a
 * variable an earlier assignment bound, and a function parameter holds what
 * the call site passes.
 */
function elementBindings(content: string): ElementBindings {
  const elements = new Map<string, ElementReach>();
  // The brackets of the script: a collection the script builds is read from
  // the source, brackets and all.
  const pairs = bracketPairs(content);
  const bindings: ElementBindings = {
    elements,
    bound: new Map(),
    arrays: new Map(),
    /** The expressions every name holds at a call site. */
    expressions: new Map(),
    /** The names whose value the analyser could not place. */
    unknown: new Set(),
    // The resolver reads the elements and the call sites the bindings hold,
    // so it follows the bindings as they are found.
    values: undefined as unknown as ElementValues,
  };
  bindings.values = new ElementValues(content, bindings);
  const scriptFunctions = new ScriptFunctions(content);

  // A variable that holds an array of elements.
  for (const match of statementsOf(content).matchAll(VARIABLE_ASSIGNMENT_PATTERN)) {
    const name = match[1] ?? '';
    const expression = (match[2] ?? '').trim();
    if (!name || bindings.arrays.has(name)) continue;
    if (!expression.startsWith('[')) continue;
    const end = matchingBracket(expression);
    if (end === -1) continue;
    bindings.arrays.set(name, splitTopLevel(expression.slice(1, end)));
  }

  for (let round = 0; round < 3; round++) {
    let changed = false;

    // The parameters the house's iteration binding governs: the callback of
    // a method it reads is bound by the collection it walks, so the
    // structural rule for the callbacks it does not read does not touch it.
    const governed = new Set<string>();

    // The parameter of a callback over a collection is the item the
    // collection holds.
    for (const match of content.matchAll(ITERATION_CALLBACK_PATTERN)) {
      const parameter = match[1] ?? match[3] ?? match[5] ?? '';
      // The second parameter of the callback is the key of the entry of a map
      // and the index of the item of an array or a set.
      const second = match[2] ?? match[4] ?? '';
      if (!parameter) continue;
      governed.add(parameter);
      if (second) governed.add(second);
      const walked = chainBefore(content, match.index, pairs);
      if (walked === null) {
        // The collection cannot be read: the parameter is an unknown holder,
        // so the write through it fails closed.
        if (!bindings.unknown.has(parameter)) {
          bindings.unknown.add(parameter);
          changed = true;
        }
        continue;
      }
      const receiver = walked.chain;
      const value = bindings.values.resolve(receiver);

      if (value.kind === 'array' || value.kind === 'set') {
        for (const item of value.items) {
          changed = bindParameter(parameter, item, bindings) || changed;
        }
        // The index of an item is another value: it is not the element.
        if (second) changed = bindParameter(second, '0', bindings) || changed;
        continue;
      }
      if (value.kind === 'map') {
        // The callback of a map receives the value of the entry first and the
        // key of the entry second.
        for (const [, entry] of value.entries) {
          changed = bindParameter(parameter, entry, bindings) || changed;
        }
        if (second) {
          for (const [key] of value.entries) {
            changed = bindParameter(second, key, bindings) || changed;
          }
        }
        continue;
      }
      if (value.kind === 'element') {
        changed = bindParameter(parameter, receiver, bindings) || changed;
        continue;
      }
      if (value.kind === 'unreadable' || value.kind === 'unknown') {
        // The collection cannot be read: the parameter may be the patched
        // element, so it fails closed.
        if (!bindings.unknown.has(parameter)) {
          bindings.unknown.add(parameter);
          changed = true;
        }
        continue;
      }
      // A collection that reads as another value through a name the script
      // binds is a read through a holder, not a free name: the callback is
      // one the analyser sees but cannot bind, so its parameter fails closed
      // like the parameter of an unreadable collection. A free name is a
      // different case and stays a free name (row 99): the script throws on
      // it at runtime, so the fix survives.
      if (value.kind === 'none') {
        const head = parseValueChain(receiver)?.head ?? '';
        if (bindings.values.isScriptBinding(head)) {
          if (!bindings.unknown.has(parameter)) {
            bindings.unknown.add(parameter);
            changed = true;
          }
        }
      }
    }

    // The parameter of a function is the value the call site passes.
    const declarations = functionDeclarationRanges(content);
    const defaults = parameterDefaults(content);
    for (const call of scriptCalls(content)) {
      // A declaration is not a call: the parameter list it writes is the list
      // the function declares, not an argument list a call site passes.
      if (declarations.some(([open, close]) => call.index >= open && call.index <= close)) continue;
      let fn = scriptFunctions.resolve(call.callee);
      let args = call.args ?? [];
      if (!fn) {
        // A reflective invocation calls the function the analyser reads:
        // `o.m.call(target, ...)` and `o.m.apply(target, [...])` call the
        // function the receiver holds with the arguments after the receiver,
        // and `Reflect.apply(fn, target, [...])` calls the function it is
        // given with the arguments the list holds. The receiver the call
        // gives is not an argument of the function, so it is not bound.
        const split = splitMember(call.callee.trim());
        const method = split.member?.toLowerCase() ?? null;
        const receiverName = split.receiver?.trim().toLowerCase() ?? '';
        if (receiverName === 'reflect' && method === 'apply') {
          fn = scriptFunctions.resolve(args[0] ?? '');
          args = literalArguments(args[2] ?? '');
        } else if ((method === 'call' || method === 'apply') && split.receiver !== null) {
          fn = scriptFunctions.resolve(split.receiver);
          if (fn) args = method === 'call' ? args.slice(1) : literalArguments(args[1] ?? '');
        }
      }
      if (!fn) continue;
      for (let index = 0; index < fn.parameters.length; index++) {
        const parameter = fn.parameters[index] as string;
        const argument = args[index];
        // A parameter with a default takes its default when the call site
        // passes `undefined` or passes nothing.
        if (argument === undefined || argument.trim() === 'undefined') {
          const fallback = defaults.get(parameter);
          if (fallback !== undefined) {
            changed = bindParameter(parameter, fallback, bindings) || changed;
          }
          continue;
        }
        changed = bindParameter(parameter, argument, bindings) || changed;
      }
    }

    // The parameter of a promise callback is the value the promise resolves
    // to.
    for (const call of scriptCalls(content)) {
      if (call.receiver === null) continue;
      const value = bindings.values.resolve(call.receiver);
      if (value.kind !== 'promise') continue;
      const argument = (call.args ?? [])[0];
      if (argument === undefined) continue;
      const fn = functionExpression(argument) ?? scriptFunctions.resolve(argument);
      if (!fn || fn.parameters.length === 0) continue;
      const parameter = fn.parameters[0] as string;
      if (value.value === null) {
        // The promise resolves to a value the analyser cannot place.
        if (!bindings.unknown.has(parameter)) {
          bindings.unknown.add(parameter);
          changed = true;
        }
        continue;
      }
      changed = bindParameter(parameter, value.value, bindings) || changed;
    }

    // The parameter of a `catch` clause holds the value the `try` block
    // throws: the language binds it, so it is not a free name (row 99) — the
    // script does not throw on it, the `catch` does. The thrown value decides
    // what the parameter holds: an element makes the parameter a holder of
    // that element, a collection makes it a holder of the collection the
    // iteration walks (the items of a thrown collection are bound like the
    // items of any other collection), a value the analyser cannot place makes
    // it an unknown holder, and any other value is another value — a write
    // through it reaches no element of the fix, so an ordinary `catch` over
    // an error object stays writable. A `throw` inside a function the `try`
    // calls reaches this `catch` at runtime — a parameter default that throws
    // is evaluated by the call — so the throws of the callees are read too.
    const throwsOf = (text: string): string[] =>
      [...text.matchAll(THROW_EXPRESSION_PATTERN)]
        .map(thrown => (thrown[1] ?? '').trim())
        .filter(expression => expression !== '');
    // A throw can sit in a callee's callee: the walk collects the throws of
    // the functions the function calls, bounded so a call cycle cannot loop.
    const throwsOfCallees = (fn: ScriptFunction, budget: number): string[] => {
      if (budget <= 0) return [];
      const throws: string[] = [];
      for (const call of scriptCalls(fn.body)) {
        const callee = scriptFunctions.resolve(call.callee);
        if (!callee) continue;
        throws.push(...throwsOf(callee.body));
        throws.push(...throwsOfCallees(callee, budget - 1));
      }
      return throws;
    };
    for (const match of content.matchAll(TRY_BLOCK_PATTERN)) {
      const open = match.index + match[0].length - 1;
      const end = matchingBracket(content.slice(open));
      if (end === -1) continue;
      const clause = CATCH_CLAUSE_PATTERN.exec(content.slice(open + end + 1));
      if (!clause) continue;
      const parameter = clause[1] ?? '';
      if (!parameter) continue;
      const thrownExpressions = throwsOf(content.slice(open + 1, open + end));
      for (const call of scriptCalls(content)) {
        if (call.index <= open || call.index >= open + end) continue;
        let fn = scriptFunctions.resolve(call.callee);
        if (!fn) {
          // A reflective invocation calls the function the receiver holds:
          // `g.call(null)` and `g.apply(null,[…])` call `g`.
          const split = splitMember(call.callee.trim());
          const method = split.member?.toLowerCase() ?? null;
          if ((method === 'call' || method === 'apply') && split.receiver !== null) {
            fn = scriptFunctions.resolve(split.receiver);
          }
        }
        if (!fn) continue;
        thrownExpressions.push(...throwsOf(fn.body));
        // The throw can sit in a callee's callee: walk the call graph.
        thrownExpressions.push(...throwsOfCallees(fn, 2));
        const args = call.args ?? [];
        for (let index = 0; index < fn.parameters.length; index++) {
          const argument = args[index];
          // A parameter with a default takes its default when the call site
          // passes nothing, an empty argument or `undefined`.
          const trimmedArgument = argument === undefined ? '' : argument.trim();
          if (trimmedArgument !== '' && trimmedArgument !== 'undefined') continue;
          const fallback = defaults.get(fn.parameters[index] as string);
          if (fallback !== undefined) thrownExpressions.push(...throwsOf(fallback));
        }
      }
      for (const expression of thrownExpressions) {
        const value = bindings.values.resolve(expression);
        if (value.kind === 'element') {
          changed = bindParameter(parameter, expression, bindings) || changed;
        } else if (value.kind === 'array' || value.kind === 'set' || value.kind === 'map') {
          // The thrown value is a collection: the parameter holds it, so the
          // iteration over the parameter binds the items it holds.
          changed = bindParameter(parameter, expression, bindings) || changed;
        } else if (value.kind === 'unknown' || value.kind === 'unreadable') {
          // The thrown value cannot be placed: the parameter may be the
          // patched element, so it fails closed.
          if (!bindings.unknown.has(parameter)) {
            bindings.unknown.add(parameter);
            changed = true;
          }
        }
      }
    }

    // A callback the analyser sees but cannot bind leaves its parameters as
    // unknown holders. The callback is seen by its shape — an argument that
    // is a function expression or an arrow — and not by the name of the
    // method it is passed to: the parameter of a callback the house does not
    // bind may be the patched element, so the write through it fails closed.
    // The house's iteration binding keeps its precedence: the callback of a
    // method it reads is bound by the collection it walks.
    for (const call of scriptCalls(content)) {
      for (const argument of call.args ?? []) {
        const fn = functionExpression(argument);
        if (!fn) continue;
        for (const parameter of fn.parameters) {
          if (governed.has(parameter)) continue;
          // A parameter a binding read holds what it was bound to.
          if (bindings.expressions.has(parameter)) continue;
          if (bindings.unknown.has(parameter)) continue;
          bindings.unknown.add(parameter);
          changed = true;
        }
      }
    }

    for (const match of statementsOf(content).matchAll(VARIABLE_ASSIGNMENT_PATTERN)) {
      const name = match[1] ?? '';
      const expression = match[2] ?? '';
      if (!name || bindings.elements.has(name)) continue;
      const bind = /\.\s*bind\s*\(/.exec(expression);
      // A name given a bound name holds the bound method it is given:
      // `const g = f` where `f` is bound — the alias reaches the same write.
      // A member assignment (`o.m = f`) is not a name the script binds, so it
      // is not an alias either.
      const aliasName =
        bind || content[match.index - 1] === '.' ? '' : expression.trim();
      const alias =
        /^[A-Za-z_$][\w$]*$/.test(aliasName) && !bindings.bound.has(name)
          ? bindings.bound.get(aliasName)
          : undefined;
      if (alias) {
        bindings.bound.set(name, alias);
        const aliasReach = bindings.elements.get(aliasName);
        if (aliasReach) bindings.elements.set(name, aliasReach);
        changed = true;
        continue;
      }
      const reach = expressionReach(expression, bindings);
      if (!reach) continue;
      bindings.elements.set(name, reach);
      if (bind) {
        const bound = parseChain(expression.slice(0, bind.index));
        bindings.bound.set(name, {
          method: bound[bound.length - 1]?.name ?? null,
          receiver: bound.slice(0, -1),
        });
      }
      changed = true;
    }

    // A destructured member of an element is an element too.
    for (const match of content.matchAll(DESTRUCTURING_PATTERN)) {
      const reach = expressionReach(match[2] ?? '', bindings);
      if (!reach) continue;
      for (const raw of (match[1] ?? '').split(',')) {
        const name = raw.split(':')[0]?.split('=')[0]?.trim() ?? '';
        if (!/^[A-Za-z_$][\w$]*$/.test(name) || bindings.elements.has(name)) continue;
        bindings.elements.set(name, reach);
        changed = true;
      }
    }

    if (!changed) break;
  }

  return bindings;
}

/** A write a script performs. */
interface ScriptWrite {
  /** The property or method the write names, when the analyser can read it. */
  property: string | null;
  /** The attribute the write names, when it names one. */
  attribute: string | null;
  /** True when the write names an attribute through a DOM call. */
  attributeMethod: boolean;
  /** True when the write may reach an element. */
  element: boolean;
  /** What the write may reach. */
  reach: ElementReach | null;
  /** True when the write removes the element or its content. */
  destroys: boolean;
  /** True when the write replaces the page. */
  page: boolean;
  /** The class names a class list write names. */
  classes: (string | null)[];
  /** The class list method the write calls, when it calls one. */
  classMethod: string | null;
}

/** An assignment to a property or an indexed member. */
const ASSIGNMENT_WRITE_PATTERN = new RegExp(
  `(${CHAIN_SOURCE})\\s*${ASSIGNMENT_OPERATOR_SOURCE}`,
  'g'
);

/** A deletion of a property. */
const DELETE_WRITE_PATTERN = new RegExp(`\\bdelete\\s+(${CHAIN_SOURCE})`, 'g');

/**
 * True when an assignment is a declaration.
 *
 * A declaration is a statement, not a runtime chain: `const [e] = …` binds a
 * name, it does not write a property. The chain source accepts a computed
 * member, so the match of the assignment scan can begin at the keyword
 * itself — the check reads the match, not only the text in front of it.
 */
function isDeclaration(content: string, index: number, chain: string): boolean {
  if (/^(?:const|let|var)\b/.test(chain)) return true;
  return /\b(?:const|let|var)\s+$/.test(content.slice(Math.max(0, index - 12), index));
}

/** The attribute a property write names. */
function attributeOfProperty(property: string): string {
  const lower = property.toLowerCase();
  if (lower === 'classname') return 'class';
  if (lower === 'htmlfor') return 'for';
  return lower;
}

/** True when a chain writes the page itself. */
function isPageChain(segments: ChainSegment[]): boolean {
  if (segments.length < 2) return false;
  if (segments[0]?.name?.toLowerCase() !== 'document') return false;
  const last = segments[segments.length - 1]?.name?.toLowerCase() ?? '';
  return last === 'body' || last === 'documentelement';
}

/** The elements of an array literal. */
function literalArguments(text: string): string[] {
  const match = /^\s*\[([^\]]*)\]\s*$/.exec(text);
  if (!match) return [];
  return (match[1] ?? '')
    .split(',')
    .map(part => part.trim())
    .filter(part => part.length > 0);
}

/** A write whose target the analyser cannot read. */
function unresolvedWrite(reach: ElementReach | null): ScriptWrite {
  return {
    property: null,
    attribute: null,
    attributeMethod: false,
    element: true,
    reach,
    destroys: false,
    page: false,
    classes: [],
    classMethod: null,
  };
}

/**
 * A write whose attribute the analyser cannot read.
 *
 * The write may be the attribute the fix adds, so it fails closed.
 */
function unresolvedAttributeWrite(reach: ElementReach | null): ScriptWrite {
  return {
    property: null,
    attribute: null,
    attributeMethod: true,
    element: true,
    reach,
    destroys: false,
    page: false,
    classes: [],
    classMethod: null,
  };
}

/** A write for each attribute a write may touch. */
function attributeWrites(names: (string | null)[], reach: ElementReach | null): ScriptWrite[] {
  return names.map(name => ({
    property: null,
    attribute: name,
    attributeMethod: true,
    element: true,
    reach,
    destroys: false,
    page: false,
    classes: [],
    classMethod: null,
  }));
}

/**
 * The keys of an object literal.
 *
 * A key the analyser cannot read is null: the write may touch any attribute,
 * so it fails closed. A spread may carry any key, so a literal with a spread
 * has no readable key at all.
 */
function objectLiteralKeys(source: string): (string | null)[] {
  const text = source.trim();
  if (!text.startsWith('{') || !text.endsWith('}')) return [null];

  const body = text.slice(1, -1);
  if (body.includes('...')) return [null];

  const parts: string[] = [];
  let depth = 0;
  let current = '';
  for (const character of body) {
    if (character === '{' || character === '[' || character === '(') depth++;
    if (character === '}' || character === ']' || character === ')') depth--;
    if (character === ',' && depth === 0) {
      parts.push(current);
      current = '';
      continue;
    }
    current += character;
  }
  parts.push(current);

  const keys: (string | null)[] = [];
  for (const part of parts) {
    const key = part.split(':')[0]?.trim() ?? '';
    if (key === '') return [null];
    const resolved = resolveStringExpression(key);
    if (resolved !== null) {
      keys.push(resolved);
      continue;
    }
    // A bare identifier is the key of an object literal: `{alt: '…'}`.
    keys.push(/^[A-Za-z_$][\w$]*$/.test(key) ? key : null);
  }

  return keys.length > 0 ? keys : [null];
}

/** The object utilities that write to the element they receive as an argument. */
const OBJECT_UTILITY_METHODS = new Set(['assign', 'defineproperty', 'defineproperties']);

/** The global names the `Object` constructor is reached through. */
const OBJECT_SCOPE_NAMES = new Set(['window', 'globalthis', 'self']);

/**
 * The index of the bracket that closes the one the text starts with.
 *
 * A bracket inside a string does not close the literal.
 */
function matchingBracket(text: string): number {
  const closing: Record<string, string> = { '{': '}', '[': ']', '(': ')' };
  const stack: string[] = [];
  let quote: string | null = null;

  for (let index = 0; index < text.length; index++) {
    const character = text[index] as string;
    if (quote !== null) {
      if (character === quote) quote = null;
      continue;
    }
    if (character === '"' || character === "'" || character === '`') {
      quote = character;
      continue;
    }
    if (closing[character] !== undefined) {
      stack.push(closing[character] as string);
      continue;
    }
    if (character === '}' || character === ']' || character === ')') {
      if (stack.pop() !== character) return -1;
      if (stack.length === 0) return index;
    }
  }
  return -1;
}

/**
 * The brackets of a content, by the position of the one that closes them.
 *
 * A chain the scanner holds has to know where a bracket ends: the front of
 * the chain is found by walking the source backwards, and the bracket that
 * opens the one in front of it is the one the walk jumps to. The pairs are
 * read forwards, so a bracket inside a string does not close a literal.
 */
function bracketPairs(content: string): Map<number, number> {
  const pairs = new Map<number, number>();
  const stack: number[] = [];
  let quote: string | null = null;

  for (let index = 0; index < content.length; index++) {
    const character = content[index] as string;

    if (quote !== null) {
      if (character === '\\') {
        index++;
        continue;
      }
      if (character === quote) quote = null;
      continue;
    }

    if (character === '"' || character === "'" || character === '`') {
      quote = character;
      continue;
    }

    if (character === '(' || character === '[' || character === '{') {
      stack.push(index);
      continue;
    }

    if (character === ')' || character === ']' || character === '}') {
      const open = stack.pop();
      if (open === undefined) continue;
      const opener = content[open] as string;
      if (
        (opener === '(' && character === ')') ||
        (opener === '[' && character === ']') ||
        (opener === '{' && character === '}')
      ) {
        pairs.set(index, open);
      }
    }
  }

  return pairs;
}

/**
 * The parts of a body, split at the commas that are not nested.
 *
 * A comma inside a string, an object, an array or a call does not separate
 * two parts.
 */
function splitTopLevel(body: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let quote: string | null = null;
  let current = '';
  for (let index = 0; index < body.length; index++) {
    const character = body[index] as string;
    if (quote !== null) {
      current += character;
      if (character === quote) quote = null;
      continue;
    }
    if (character === '"' || character === "'" || character === '`') {
      quote = character;
      current += character;
      continue;
    }
    if (character === '{' || character === '[' || character === '(') depth++;
    else if (character === '}' || character === ']' || character === ')') depth--;
    if (character === ',' && depth === 0) {
      parts.push(current);
      current = '';
      continue;
    }
    current += character;
  }
  parts.push(current);
  return parts;
}





/**
 * The arguments an `.apply` call passes, or null when the list cannot be read.
 *
 * `fn.apply(target, [a, b])` calls `fn` with the arguments the array holds; a
 * list that is not an array literal is a list the analyser cannot read.
 */
function applyArguments(list: string | null): string[] | null {
  if (list === null) return null;
  const args = literalArguments(list);
  return args.length > 0 ? args : null;
}

/**
 * The object utility a callee chain calls, and the arguments it receives.
 *
 * The utility is `Object.assign`, `Object.defineProperty` or
 * `Object.defineProperties` — whatever the spelling of its receiver and
 * whatever the holder it reaches it through. A `.call` or an `.apply` passes
 * the utility its own argument list after the receiver argument, so the target
 * of the utility is the first argument of that list.
 *
 * A callee the analyser cannot place is an unknown holder: the call may be the
 * utility, so it fails closed. A callee that holds another value is not the
 * utility.
 */
function objectUtilityCall(
  text: string,
  args: string[] | null,
  bindings: ElementBindings
): { method: string | null; args: string[] | null } | null {
  const trimmed = text.trim();
  if (!trimmed) return null;

  // A `.call` or an `.apply` passes its own argument list to the utility it
  // calls: the utility's own arguments are the ones after the receiver.
  const invoked = /\.\s*(call|apply)\s*$/.exec(trimmed);
  const inner = invoked ? trimmed.slice(0, invoked.index).trim() : trimmed;
  const value = bindings.values.resolve(inner);

  if (value.kind === 'utility') {
    if (!invoked) return { method: value.method, args };
    if (args === null) return { method: value.method, args: null };
    if (invoked[1] === 'apply') {
      return {
        method: value.method,
        args: applyArguments(args.length > 1 ? args[1] ?? null : null),
      };
    }
    return { method: value.method, args: args.slice(1) };
  }

  // A holder the analyser cannot read or cannot place: the call may be the
  // utility, so it fails closed. The argument list of a `.call` or an
  // `.apply` cannot be read either, because the utility's own arguments are
  // the ones after the receiver.
  if (value.kind === 'unreadable' || value.kind === 'unknown') {
    return { method: null, args: invoked ? null : args };
  }

  return null;
}

/**
 * The writes an object utility performs.
 *
 * The utility writes to the element it receives as its first argument, not to
 * its receiver. An argument list the analyser cannot read fails closed.
 */
function utilityWrites(
  utility: { method: string | null; args: string[] | null },
  bindings: ElementBindings
): ScriptWrite[] {
  if (utility.args === null) return [unresolvedAttributeWrite(unknownReach())];

  const target = utility.args[0] ?? null;
  if (target === null) return [];

  const reach = expressionReach(target, bindings);
  if (reach === null) return [];

  if (utility.method === null) {
    // The callee cannot be read: it may be the utility, so the write fails
    // closed on the attributes its payload names.
    return payloadWrites(utility.args.slice(1), reach, bindings);
  }
  if (!OBJECT_UTILITY_METHODS.has(utility.method)) return [];

  return attributeWrites(objectUtilityAttributes(utility.method, utility.args), reach);
}

/**
 * The writes a call of an unknown callee may perform.
 *
 * The call may be the object utility: it writes the attributes of the object
 * it receives to the element it receives as its first argument. The keys of
 * the payload are read, so the write is judged by the names it carries; a
 * payload the analyser cannot read fails closed.
 */
function payloadWrites(
  payload: string[],
  reach: ElementReach,
  bindings: ElementBindings
): ScriptWrite[] {
  const writes: ScriptWrite[] = [];
  for (const source of payload) {
    const value = bindings.values.resolve(source);
    if (value.kind === 'unreadable' || value.kind === 'unknown') {
      // The payload cannot be read: it may carry any attribute.
      writes.push(unresolvedAttributeWrite(reach));
      continue;
    }
    if (value.kind !== 'object') continue;
    for (const name of value.members.keys()) {
      writes.push(...attributeWrites([name], reach));
    }
  }
  return writes;
}

/**
 * The attributes an object utility writes, and the ones it cannot name.
 *
 * `Object.assign` copies every source, `Object.defineProperty` names one
 * attribute and `Object.defineProperties` defines every key of the descriptor
 * literal. A name the analyser cannot read is null: the write may touch any
 * attribute.
 */
function objectUtilityAttributes(method: string, args: string[]): (string | null)[] {
  if (method === 'defineproperty') {
    return [args[1] ? resolveStringExpression(args[1].trim()) : null];
  }

  const sources = method === 'assign' ? args.slice(1) : [args[1] ?? ''];
  const names: (string | null)[] = [];
  for (const source of sources) {
    names.push(...objectLiteralKeys(source));
  }
  return names;
}

/**
 * The method a `.call` or an `.apply` chain calls.
 *
 * The method is the function the chain holds: `Element.prototype.setAttribute`
 * holds it in its last member, and
 * `Object.getOwnPropertyDescriptor(proto, 'removeAttribute').value` holds it in
 * the `value` of the descriptor the reader names. A chain the analyser cannot
 * resolve is null and the write fails closed.
 */
function calledMethod(receiver: ChainSegment[]): string | null {
  const last = receiver[receiver.length - 1] as ChainSegment;

  // A bound method holds the method it binds:
  // `element.removeAttribute.bind(element)` holds `removeAttribute`.
  if (last.name?.toLowerCase() === 'bind' && receiver.length >= 2) {
    return receiver[receiver.length - 2]?.name ?? null;
  }

  // A function held by a property: the descriptor of the method the reader
  // names.
  if (last.name?.toLowerCase() === 'value' && receiver.length >= 2) {
    const reader = receiver[receiver.length - 2] as ChainSegment;
    const owner = receiver.length >= 3 ? receiver[receiver.length - 3]?.name?.toLowerCase() ?? null : null;
    if (
      reader.name?.toLowerCase() === 'getownpropertydescriptor' &&
      (owner === 'object' || owner === 'reflect')
    ) {
      const name = reader.args && reader.args.length > 1 ? reader.args[1] ?? '' : '';
      return resolveStringExpression(name.trim());
    }
    return null;
  }

  return last.name;
}

/** The write of a method call. */
function methodWrite(
  method: string,
  receiver: ChainSegment[],
  reach: ElementReach | null,
  args: string[]
): ScriptWrite {
  const lower = method.toLowerCase();
  const attributeMethod = ATTRIBUTE_WRITING_METHODS.has(lower);
  const attribute = attributeMethod ? writtenAttributeName(method, args) : null;

  // A class list write names the classes it writes.
  const classes: (string | null)[] = [];
  let classMethod: string | null = null;
  if (receiver[receiver.length - 1]?.name?.toLowerCase() === 'classlist' && CLASS_LIST_METHODS.has(lower)) {
    classMethod = lower;
    const names = lower === 'toggle' || lower === 'replace' ? args.slice(0, 1) : args;
    for (const name of names) classes.push(resolveStringExpression(name.trim()));
  }

  return {
    property: method,
    attribute,
    attributeMethod,
    element: true,
    reach,
    destroys: DESTROYING_METHODS.has(lower),
    page: false,
    classes,
    classMethod,
  };
}

/**
 * The write a holder the analyser cannot place may perform.
 *
 * The dangerous surface is fixed and small: a write of an attribute, a write
 * of a class and a destruction of the element. A holder the analyser cannot
 * place fails closed on that surface only, so an ordinary method through such
 * a holder is not a write of the element.
 */
function unknownMethodWrite(
  method: string,
  receiver: ChainSegment[],
  args: string[]
): ScriptWrite | null {
  const lower = method.toLowerCase();
  const reach = unknownReach();

  // A class list write names the classes it writes.
  if (
    receiver[receiver.length - 1]?.name?.toLowerCase() === 'classlist' &&
    CLASS_LIST_METHODS.has(lower)
  ) {
    const names = lower === 'toggle' || lower === 'replace' ? args.slice(0, 1) : args;
    return {
      property: method,
      attribute: null,
      attributeMethod: false,
      element: true,
      reach,
      destroys: false,
      page: false,
      classes: names.map(name => resolveStringExpression(name.trim())),
      classMethod: lower,
    };
  }

  // An attribute-writing method names the attribute it writes.
  if (ATTRIBUTE_WRITING_METHODS.has(lower)) {
    return {
      property: method,
      attribute: writtenAttributeName(method, args),
      attributeMethod: true,
      element: true,
      reach,
      destroys: false,
      page: false,
      classes: [],
      classMethod: null,
    };
  }

  // A destruction removes the element or its content.
  if (DESTROYING_METHODS.has(lower)) {
    return {
      property: method,
      attribute: null,
      attributeMethod: false,
      element: true,
      reach,
      destroys: true,
      page: false,
      classes: [],
      classMethod: null,
    };
  }

  return null;
}

/**
 * The write a property assignment through a holder the analyser cannot place
 * may perform.
 *
 * A property the analyser cannot read may be the attribute the fix adds, so
 * it fails closed. A property it can read is judged by its own name.
 */
function unknownPropertyWrite(property: string | null): ScriptWrite | null {
  const reach = unknownReach();
  if (property === null) return unresolvedAttributeWrite(reach);

  if (DESTROYING_PROPERTIES.has(property.toLowerCase())) {
    return {
      property,
      attribute: null,
      attributeMethod: false,
      element: true,
      reach,
      destroys: true,
      page: false,
      classes: [],
      classMethod: null,
    };
  }

  return {
    property,
    attribute: attributeOfProperty(property),
    attributeMethod: false,
    element: true,
    reach,
    destroys: false,
    page: false,
    classes: [],
    classMethod: null,
  };
}

/** The write of a property assignment or a deletion. */
function chainWrite(chain: string, bindings: ElementBindings): ScriptWrite | null {
  const segments = parseChain(chain);
  // A variable is not an element: only a property of an element is.
  if (segments.length < 2) return null;

  const property = segments[segments.length - 1]?.name ?? null;
  const receiver = segments.slice(0, -1);
  const receiverText = stripMembers(chain, 1);
  if (receiverText === null) return null;
  const object = chainObject(receiverText, bindings);
  // A receiver the analyser cannot read may be the patched element: the
  // write fails closed.
  if (object.kind === 'unreadable') return unresolvedAttributeWrite(object.reach);
  // A receiver the analyser cannot place fails closed on the dangerous
  // surface only.
  if (object.kind === 'unknown') return unknownPropertyWrite(property);
  if (object.kind !== 'element') return null;

  // `element.attributes.name.value = '…'` writes the attribute.
  let attribute = property === null ? null : attributeOfProperty(property);
  const attributeNode =
    receiver.length >= 2 && receiver[receiver.length - 2]?.name?.toLowerCase() === 'attributes';
  if (attributeNode) attribute = receiver[receiver.length - 1]?.name ?? null;

  // `element.dataset.name = '…'` writes the `data-name` attribute.
  if (
    receiver.length >= 1 &&
    receiver[receiver.length - 1]?.name?.toLowerCase() === 'dataset' &&
    property !== null
  ) {
    attribute = attributeOfDatasetKey(property);
  }

  return {
    property,
    attribute,
    attributeMethod: false,
    element: true,
    reach: object.reach,
    destroys: property !== null && DESTROYING_PROPERTIES.has(property.toLowerCase()),
    page: isPageChain(receiver),
    classes: [],
    classMethod: null,
  };
}

/** A call the analyser reads. */
interface ScriptCall {
  /** The position of the call in the script. */
  index: number;
  /** The source text of the callee. */
  callee: string;
  /** The source text of the callee, with the `new` keyword it may carry. */
  constructed: string;
  /** The source text of the receiver, when the call has one. */
  receiver: string | null;
  /** The name of the method, when the analyser can read it. */
  method: string | null;
  /** The arguments, when the analyser can read them. */
  args: string[] | null;
  /** True when the scanner lost the receiver of the call. */
  lost: boolean;
}

/** The call a match of a call pattern describes. */
function buildScriptCall(
  content: string,
  index: number,
  matched: string,
  callee: string,
  pairs: Map<number, number>
): ScriptCall {
  const split = splitMember(callee);
  let receiver = split.receiver;
  const method = split.member;

  // The call pattern cannot hold a chain that carries brackets, so the front
  // of the chain is recovered from the source: the holder the script builds
  // is read by the value it holds.
  let recovered = false;
  let member = false;
  if (method !== null) {
    const methodIndex = index + callee.lastIndexOf(method);
    const dot = memberAccessBefore(content, methodIndex);
    member = dot !== -1;
    if (member) {
      const walked = chainBefore(content, dot, pairs);
      if (walked !== null) {
        const chain = walked.chain;
        // The scanner may have lost the front of the chain — a holder that
        // carries brackets — or glued the condition of a statement in front of
        // it. The walked chain is the expression the statement holds, so it is
        // the receiver when the two readings agree on it.
        const agrees =
          receiver === null ||
          chain.endsWith(receiver) ||
          (walked.condition && receiver.endsWith(chain));
        if (agrees) {
          receiver = chain;
          recovered = true;
        }
      }
    }
  }

  // A `new` expression is written without its keyword in the callee, so the
  // keyword is recovered from the source.
  const constructed = /\bnew\s+$/.test(content.slice(Math.max(0, index - 8), index));
  if (receiver !== null && constructed && !recovered) receiver = `new ${receiver}`;

  return {
    index,
    callee,
    constructed: constructed ? `new ${callee}` : callee,
    receiver,
    method: split.member,
    args: readCallArguments(content, index + matched.length),
    lost: receiver === null && member,
  };
}

/**
 * Every call the script performs.
 *
 * A call whose callee starts with a name and a call whose callee starts with
 * a group are both calls, so both are read.
 */
function scriptCalls(content: string): ScriptCall[] {
  const calls: ScriptCall[] = [];
  const pairs = bracketPairs(content);

  for (const match of content.matchAll(METHOD_CALL_PATTERN)) {
    calls.push(buildScriptCall(content, match.index, match[0], match[1] ?? '', pairs));
  }
  for (const match of content.matchAll(GROUP_CALL_PATTERN)) {
    calls.push(buildScriptCall(content, match.index, match[0], match[1] ?? '', pairs));
  }

  calls.sort((left, right) => left.index - right.index);
  return calls;
}

/**
 * The arguments of the call that follows a binding call, when it follows.
 *
 * `fn.bind(element)('alt')` calls the bound function at once. The scanner
 * reads the binding call itself when the receiver the method is bound to
 * carries brackets, so the at-once call is read from the source: the call
 * that follows the binding is the call of the bound function, and its
 * arguments are the arguments the bound method receives. A bound method is
 * called at once however the call is spelled: `('alt')`, `.call(null,'alt')`
 * or `.apply(null,['alt'])` — a bound method ignores the receiver the call
 * gives it, so the arguments of the at-once call are the arguments the bound
 * method receives. A method bound twice (`bind(x).bind(y)('alt')`) binds the
 * bound function again: the invocation after the last binding is the
 * invocation of the method being bound, so the chain of bindings is unwrapped.
 * A binding that is not called at once is null: the bound function is called
 * later, under the name it was given.
 */
function atOnceInvocation(content: string, call: ScriptCall): string[] | null {
  // The callee is the front of the match, so the first parenthesis after it
  // opens the argument list of the binding call.
  const open = content.indexOf('(', call.index + call.callee.length);
  if (open === -1) return null;
  const binding = callSpan(content, open + 1);
  if (binding === null) return null;
  let after = binding.end;

  // A re-binding: the invocation after the last binding is the invocation of
  // the method being bound, so the chain of bindings is unwrapped.
  for (;;) {
    while (after < content.length && /\s/.test(content[after] as string)) after++;
    const rebind = /^\.\s*bind\s*\(/.exec(content.slice(after));
    if (!rebind) break;
    const span = callSpan(content, after + rebind[0].length);
    if (span === null) return null;
    after = span.end;
  }

  if (after >= content.length) return null;
  // The at-once invocation: `(...)`, `.call(thisArg, ...)` or
  // `.apply(thisArg, [...])`. The receiver the reflective call gives is not
  // the receiver of a bound method, so it is not an argument of the bound
  // method: the arguments are the ones after it.
  if (content[after] === '(') return callSpan(content, after + 1)?.args ?? null;
  const reflective = /^\.\s*(call|apply)\s*\(/.exec(content.slice(after));
  if (!reflective) return null;
  const span = callSpan(content, after + reflective[0].length);
  if (span === null) return null;
  if (reflective[1] === 'apply') return applyArguments(span.args[1] ?? null);
  return span.args.slice(1);
}

/**
 * The writes a script performs.
 *
 * The write side is general: a property assignment, an indexed assignment, a
 * deletion, a method call, a call of a bound alias, a reflective write and a
 * `.call` or `.apply` invocation. Only the reads are a list: a method that
 * only reads does not write, and every other method is treated as a write.
 */
function scriptWrites(content: string, bindings: ElementBindings): ScriptWrite[] {
  const writes: ScriptWrite[] = [];

  // A property assignment or a deletion.
  for (const match of content.matchAll(ASSIGNMENT_WRITE_PATTERN)) {
    if (isDeclaration(content, match.index, match[1] ?? '')) continue;
    const write = chainWrite(match[1] ?? '', bindings);
    if (write) writes.push(write);
  }

  for (const match of content.matchAll(DELETE_WRITE_PATTERN)) {
    const write = chainWrite(match[1] ?? '', bindings);
    if (write) writes.push(write);
  }

  // A method call.
  for (const call of scriptCalls(content)) {
    const args = call.args ?? [];
    const callee = call.callee;

    // `Object.assign(element, source)`, `Object.defineProperty(element, name,
    // descriptor)` and `Object.defineProperties(element, descriptors)` write
    // to the element they receive as an argument, not to their receiver. The
    // target is the first argument of the utility, whatever the spelling of
    // its receiver and whatever the holder it reaches it through.
    const utility = objectUtilityCall(call.constructed, args, bindings);
    if (utility) {
      writes.push(...utilityWrites(utility, bindings));
      // A callee the analyser cannot read may be the utility, but it may also
      // be a method of an element the analyser cannot read: the write through
      // it is judged on its own surface too.
      if (utility.method !== null) continue;
    }

    const segments = parseChain(callee);
    if (segments.length === 0) continue;

    const method = segments[segments.length - 1] as ChainSegment;
    const receiver = segments.slice(0, -1);
    const methodName = method.name?.toLowerCase() ?? null;

    // A call of a bound alias: `set('class','overlay')`.
    if (segments.length === 1 && method.name && bindings.bound.has(method.name)) {
      const bound = bindings.bound.get(method.name);
      const reach = bindings.elements.get(method.name) ?? unknownReach();
      if (!bound?.method) {
        // The bound method cannot be read: it is a write the analyser cannot
        // follow, so it fails closed.
        writes.push(unresolvedAttributeWrite(reach));
        continue;
      }
      if (isPureReadMethod(bound.method)) continue;
      writes.push(methodWrite(bound.method, bound.receiver, reach, args));
      continue;
    }

    // A bound method called at once: `element.removeAttribute.bind(element)('alt')`.
    if (methodName === 'bind') {
      if (method.args === null) {
        // The scanner reads the binding call when the receiver the method is
        // bound to carries brackets, so the at-once call of the bound
        // function is read from the source. A call that follows the binding
        // is the call of the bound function, whatever the spelling of its
        // receiver: the binding argument is the receiver the method is bound
        // to, and the arguments of the at-once call are the method's
        // arguments. A binding that is not called at once writes nothing:
        // the bound function is called later, under the name it was given.
        const invoked = segments.length >= 2 ? atOnceInvocation(content, call) : null;
        if (invoked !== null) {
          const bound = segments[segments.length - 2] ?? null;
          // A re-binding of a bound name: `f.bind(x)('alt')` where `f` holds a
          // bound method. The re-binding ignores the `this` argument it is
          // given — the method is already bound — so the at-once invocation
          // calls the method the stored binding holds.
          const holderName = segments.length === 2 ? (bound?.name ?? null) : null;
          const stored =
            holderName !== null && /^[A-Za-z_$][\w$]*$/.test(holderName)
              ? bindings.bound.get(holderName)
              : undefined;
          if (stored) {
            if (!stored.method) {
              // The bound method cannot be read: it is a write the analyser
              // cannot follow, so it fails closed.
              writes.push(
                unresolvedAttributeWrite(
                  (holderName ? bindings.elements.get(holderName) : null) ?? unknownReach()
                )
              );
              continue;
            }
            if (isPureReadMethod(stored.method)) continue;
            writes.push(
              methodWrite(
                stored.method,
                stored.receiver,
                (holderName ? bindings.elements.get(holderName) : null) ?? unknownReach(),
                invoked
              )
            );
            continue;
          }
          const boundTo = call.args?.[0] ?? null;
          const object =
            boundTo === null
              ? ({ kind: 'other', reach: null } as ChainObject)
              : chainObject(boundTo, bindings);
          if (object.kind === 'unreadable') {
            writes.push(unresolvedAttributeWrite(object.reach));
            continue;
          }
          if (object.kind !== 'element') continue;
          if (!bound?.name) {
            // The bound method cannot be read: it is a write the analyser cannot
            // follow, so it fails closed.
            writes.push(unresolvedAttributeWrite(object.reach));
            continue;
          }
          if (isPureReadMethod(bound.name)) continue;
          const reach = boundTo ? expressionReach(boundTo, bindings) : null;
          writes.push(methodWrite(bound.name, receiver, reach ?? object.reach, invoked));
        }
        continue;
      }
      const bound = segments[segments.length - 2] ?? null;
      // A re-binding of a bound name: `f.bind(x)('alt')` where `f` holds a
      // bound method. The re-binding ignores the `this` argument it is given
      // — the method is already bound — so the at-once invocation calls the
      // method the stored binding holds, with the arguments of the invocation.
      const holderName = segments.length === 2 ? (bound?.name ?? null) : null;
      const stored =
        holderName !== null && /^[A-Za-z_$][\w$]*$/.test(holderName)
          ? bindings.bound.get(holderName)
          : undefined;
      if (stored && holderName !== null) {
        // The callee carries the binding call, so the call the scanner reads
        // is the invocation of the bound function: its arguments are the
        // arguments of the invocation.
        if (!stored.method) {
          // The bound method cannot be read: it is a write the analyser
          // cannot follow, so it fails closed.
          writes.push(
            unresolvedAttributeWrite(
              bindings.elements.get(holderName) ?? unknownReach()
            )
          );
          continue;
        }
        if (isPureReadMethod(stored.method)) continue;
        writes.push(
          methodWrite(
            stored.method,
            stored.receiver,
            bindings.elements.get(holderName) ?? unknownReach(),
            args
          )
        );
        continue;
      }
      const receiverText = stripMembers(callee, 2);
      const object =
        receiverText === null
          ? ({ kind: 'other', reach: null } as ChainObject)
          : chainObject(receiverText, bindings);
      if (object.kind === 'unreadable') {
        writes.push(unresolvedAttributeWrite(object.reach));
        continue;
      }
      if (object.kind !== 'element') continue;
      if (!bound?.name) {
        // The bound method cannot be read: it is a write the analyser cannot
        // follow, so it fails closed.
        writes.push(unresolvedAttributeWrite(object.reach));
        continue;
      }
      if (isPureReadMethod(bound.name)) continue;
      // The binding argument is the receiver the method is bound to.
      const boundTo = method.args?.[0] ?? null;
      const reach = boundTo ? expressionReach(boundTo, bindings) : null;
      writes.push(methodWrite(bound.name, receiver, reach ?? object.reach, args));
      continue;
    }

    // `Reflect.set(target, property, value)` and `Reflect.apply(fn, target, args)`.
    if (receiver.length === 1 && receiver[0]?.name?.toLowerCase() === 'reflect') {
      if (methodName !== 'set' && methodName !== 'apply') continue;

      // The applied function of `Reflect.apply` is read first: a function the
      // script obtains from `.bind(` is a bound method, not an object utility
      // — a bound method ignores the target `Reflect.apply` is given, so the
      // element it is bound to is the one it writes, whatever the target is.
      const applied = methodName === 'apply' && args[0] ? parseChain(args[0].trim()) : [];
      const isBoundApply =
        methodName === 'apply' &&
        (applied[applied.length - 1]?.name ?? '').toLowerCase() === 'bind';

      if (methodName === 'apply') {
        // The applied function may be an object utility: the utility's own
        // argument list decides the target, not the receiver `Reflect.apply`
        // is given. A bound DOM method is not a utility: an unreadable
        // resolve of a bind chain is the bound-method case below, not the
        // utility case, so a bind chain is consumed by the utility path only
        // when the applied function resolves to a real utility.
        const utility = objectUtilityCall(
          args[0]?.trim() ?? '',
          args[2] ? literalArguments(args[2]) : null,
          bindings
        );
        if (utility && (!isBoundApply || utility.method !== null)) {
          writes.push(...utilityWrites(utility, bindings));
          continue;
        }
      }

      let appliedMethod = applied[applied.length - 1]?.name ?? null;
      let appliedReceiver = applied.slice(0, -1);
      let boundTarget: string | null = null;
      if (isBoundApply) {
        // The element the method is bound to is the argument of the `bind`
        // segment itself; the method it writes is the member before it.
        boundTarget = applied[applied.length - 1]?.args?.[0] ?? null;
        const methodSegment = appliedReceiver[appliedReceiver.length - 1];
        appliedMethod = methodSegment?.name ?? null;
        appliedReceiver = appliedReceiver.slice(0, -1);
      }
      const target =
        boundTarget ?? (methodName === 'set' ? args[0] ?? '' : args[1] ?? '');
      const object = chainObject(target, bindings);
      if (object.kind === 'unreadable') {
        writes.push(unresolvedAttributeWrite(object.reach));
        continue;
      }
      if (object.kind !== 'element') continue;

      if (methodName === 'set') {
        const property = args[1] ? resolveStringExpression(args[1].trim()) : null;
        writes.push({
          property,
          attribute: property === null ? null : attributeOfProperty(property),
          attributeMethod: property === null,
          element: true,
          reach: object.reach,
          destroys: false,
          page: false,
          classes: [],
          classMethod: null,
        });
        continue;
      }

      // `Reflect.apply(fn, target, args)` calls `fn` with the target as its
      // receiver: the method decides what the write touches.
      const appliedArguments = args[2] ? literalArguments(args[2]) : [];

      if (applied.length < 2 || appliedMethod === null) {
        // The applied method cannot be read: the write may be the attribute the
        // fix adds, so it fails closed.
        writes.push(unresolvedAttributeWrite(object.reach));
        continue;
      }

      writes.push(
        methodWrite(appliedMethod, appliedReceiver, object.reach, appliedArguments)
      );
      continue;
    }

    // `fn.call(target, ...)` and `fn.apply(target, [...])` call `fn` with the
    // target as its receiver.
    if ((methodName === 'call' || methodName === 'apply') && receiver.length > 0) {
      // A bound alias: `f.call(null,'alt')` and `f.apply(null,['alt'])` call
      // the method `f` holds. A bound method ignores the receiver the call
      // gives it: the element it is bound to is the one it writes, whatever
      // the receiver the call gives it.
      const alias = receiver.length === 1 ? bindings.bound.get(receiver[0]?.name ?? '') : undefined;
      if (alias) {
        const reach = bindings.elements.get(receiver[0]?.name ?? '') ?? unknownReach();
        if (!alias.method) {
          // The bound method cannot be read: it is a write the analyser cannot
          // follow, so it fails closed.
          writes.push(unresolvedAttributeWrite(reach));
          continue;
        }
        if (isPureReadMethod(alias.method)) continue;
        const boundArgs =
          methodName === 'apply' ? literalArguments(args[1] ?? '') : args.slice(1);
        writes.push(methodWrite(alias.method, alias.receiver, reach, boundArgs));
        continue;
      }

      // A bound method ignores the receiver the call gives it: the element it
      // is bound to is the one it writes.
      const bind = receiver[receiver.length - 1];
      const isBound = bind?.name?.toLowerCase() === 'bind';
      const boundTo = isBound ? bind?.args?.[0] ?? null : null;
      const object = chainObject(boundTo ?? args[0] ?? '', bindings);
      if (object.kind === 'unreadable') {
        writes.push(unresolvedAttributeWrite(object.reach));
        continue;
      }
      if (object.kind !== 'element') continue;

      const called = calledMethod(receiver);
      if (called === null) {
        // The called method cannot be read: it is a write the analyser cannot
        // follow, so it fails closed.
        writes.push(unresolvedAttributeWrite(object.reach));
        continue;
      }
      if (isPureReadMethod(called)) continue;
      const calledArgs =
        methodName === 'apply' ? literalArguments(args[1] ?? '') : args.slice(1);
      writes.push(methodWrite(called, receiver, object.reach, calledArgs));
      continue;
    }

    // `document.write(...)` and `document.open(...)` replace the page.
    if (
      receiver.length === 1 &&
      receiver[0]?.name?.toLowerCase() === 'document' &&
      (methodName === 'write' || methodName === 'writeln' || methodName === 'open')
    ) {
      writes.push({
        property: method.name,
        attribute: null,
        attributeMethod: false,
        element: false,
        reach: null,
        destroys: false,
        page: true,
        classes: [],
        classMethod: null,
      });
      continue;
    }

    // A computed method name may be a DOM mutation the analyser cannot
    // follow: it is a write when the receiver can be an element.
    if (method.name === null) {
      if (call.receiver === null) continue;
      const object = chainObject(call.receiver, bindings);
      if (object.kind === 'unreadable') {
        writes.push(unresolvedAttributeWrite(object.reach));
        continue;
      }
      // A receiver the analyser cannot place may be the patched element, and
      // the method it calls may be an attribute-writing one.
      if (object.kind === 'unknown') {
        writes.push(unresolvedAttributeWrite(object.reach));
        continue;
      }
      if (object.kind === 'element') writes.push(unresolvedWrite(object.reach));
      continue;
    }

    if (isPureReadMethod(method.name)) continue;

    if (call.receiver === null) {
      // The scanner lost the receiver: a dangerous method through it may be
      // the write that empties the alternative text, so it fails closed. An
      // ordinary method through it is not a write of the element.
      if (call.lost) {
        const write = unknownMethodWrite(method.name, receiver, args);
        if (write) writes.push(write);
      }
      continue;
    }
    const object = chainObject(call.receiver, bindings);
    // A receiver the analyser cannot read may be the patched element: the
    // write fails closed.
    if (object.kind === 'unreadable') {
      writes.push(unresolvedAttributeWrite(object.reach));
      continue;
    }
    // A receiver the analyser cannot place fails closed on the dangerous
    // surface only: an ordinary method through it is not a write.
    if (object.kind === 'unknown') {
      const write = unknownMethodWrite(method.name, receiver, args);
      if (write) writes.push(write);
      continue;
    }
    if (object.kind !== 'element') continue;
    writes.push(methodWrite(method.name, receiver, object.reach, args));
  }

  // A call whose callee is an object literal:
  // `({assign: Object.assign}).assign(element, source)`.
  for (const match of content.matchAll(LITERAL_CALL_PATTERN)) {
    const args = readCallArguments(content, match.index + match[0].length) ?? [];
    const callee = `(${match[1] ?? ''}).${match[2] ?? ''}`;
    const utility = objectUtilityCall(callee, args, bindings);
    if (utility) {
      writes.push(...utilityWrites(utility, bindings));
    }
  }

  // A tagged-template invocation is a call: `img.removeAttribute`alt`` calls
  // the method with the template strings as its first argument.
  for (const match of content.matchAll(TAGGED_TEMPLATE_CALL_PATTERN)) {
    const segments = parseChain(match[1] ?? '');
    if (segments.length === 0) continue;
    const method = segments[segments.length - 1] as ChainSegment;
    const receiver = segments.slice(0, -1);
    const receiverText = stripMembers(match[1] ?? '', 1);
    if (receiverText === null) continue;
    const object = chainObject(receiverText, bindings);
    if (object.kind === 'unreadable') {
      writes.push(unresolvedAttributeWrite(object.reach));
      continue;
    }
    if (object.kind !== 'element') continue;
    if (method.name === null) {
      // The called method cannot be read: it is a write the analyser cannot
      // follow, so it fails closed.
      writes.push(unresolvedAttributeWrite(object.reach));
      continue;
    }
    if (isPureReadMethod(method.name)) continue;
    writes.push(methodWrite(method.name, receiver, object.reach, [`\`${match[2] ?? ''}\``]));
  }

  return writes;
}

/** A script and the writes it performs. */
interface RuntimeScript {
  content: string;
  writes: ScriptWrite[];
  /** The elements the script can reach. */
  bindings: ElementBindings;
}

/** The mutations a script observes. */
interface ObservedMutations {
  /** The script watches attribute changes. */
  attributes: boolean;
  /** The script watches the child list. */
  childList: boolean;
}

/** The construction of a mutation observer. */
const OBSERVER_CONSTRUCTION_PATTERN =
  /\bnew\s+([A-Za-z_$][\w$]*(?:\s*(?:\.\s*[A-Za-z_$][\w$]*|\[[^\]]*\]))*\s*)\(/g;

/** The call that starts the observation of a mutation observer. */
const OBSERVE_CALL_PATTERN = /\.\s*observe\s*\(/g;

/**
 * The names that hold a mutation observer.
 *
 * The observer is a value, not a spelling: `MutationObserver`, a name it is
 * assigned to, `window.MutationObserver`, `window['Mutation'+'Observer']` and
 * a subclass all create the same observer.
 */
function observerNames(content: string): Set<string> {
  const names = new Set(['MutationObserver']);

  // A name the observer is assigned to. The names are read until they stop
  // changing, so an alias of an alias is an alias too.
  for (let round = 0; round < 3; round++) {
    let changed = false;
    for (const match of statementsOf(content).matchAll(NAMED_ASSIGNMENT_PATTERN)) {
      const name = match[1] ?? '';
      const expression = (match[2] ?? '').trim();
      if (!name || names.has(name)) continue;
      const member = lastMemberName(expression);
      if (!member || !names.has(member)) continue;
      names.add(name);
      changed = true;
    }
    if (!changed) break;
  }

  // A subclass of the observer observes what the observer observes. The
  // parent may be reached through the global object: `extends
  // window.MutationObserver` extends the same observer.
  for (const match of content.matchAll(CLASS_PATTERN)) {
    const name = match[1] ?? '';
    const parent = /extends\s+([A-Za-z_$][\w$]*(?:\s*\.\s*[A-Za-z_$][\w$]*)*)/.exec(match[0])?.[1] ?? '';
    const member = lastMemberName(parent);
    if (name && member && names.has(member)) names.add(name);
  }

  return names;
}

/**
 * The mutations a script observes.
 *
 * A mutation observer that watches attributes reacts to every attribute the
 * fix adds, and one that watches the child list reacts to every element the
 * fix introduces. The browser delivers a record only for a node that is in the
 * document, so the writer judges the observer by the records it can receive.
 */
function scriptObservesMutations(content: string): ObservedMutations {
  const observes: ObservedMutations = { attributes: false, childList: false };
  const names = observerNames(content);

  let observer = false;
  for (const match of content.matchAll(OBSERVER_CONSTRUCTION_PATTERN)) {
    const segments = parseChain(match[1] ?? '');
    const last = segments[segments.length - 1];
    if (!last || last.name === null || !names.has(last.name)) continue;
    observer = true;
  }
  if (!observer) return observes;

  for (const match of content.matchAll(OBSERVE_CALL_PATTERN)) {
    const args = readCallArguments(content, match.index + match[0].length);
    if (args === null || args.length < 2) {
      // The options cannot be read: the observer may watch anything.
      observes.attributes = true;
      observes.childList = true;
      continue;
    }

    const options = (args[1] ?? '').trim();
    if (!options.startsWith('{')) {
      // The options are not a literal: the observer may watch anything.
      observes.attributes = true;
      observes.childList = true;
      continue;
    }

    if (/attributes\s*:\s*true/.test(options)) observes.attributes = true;
    if (/childList\s*:\s*true/.test(options)) observes.childList = true;
  }

  return observes;
}

/**
 * True when a script reads the state of the page generically.
 *
 * A generic read reacts to every attribute the fix adds: the analyser cannot
 * tell which one the runtime waits for. An observer that watches the child
 * list reacts to the elements the fix introduces, so it is a generic read
 * only when the fix introduces an element. An observer that watches the
 * attributes is not a generic read: the fix sets the attribute while the
 * element is not yet in the document, so the browser delivers no record.
 */
function scriptReadsGenericState(content: string, introducesElement: boolean): boolean {
  return (
    RUNTIME_GENERIC_STATE_READ_PATTERN.test(content) ||
    scriptReadsDynamicAttribute(content) ||
    scriptReadsDynamicProperty(content) ||
    scriptReadsDynamicSelector(content) ||
    (introducesElement && scriptObservesMutations(content).childList)
  );
}

/**
 * True when a read may be of the patched element.
 *
 * The receiver decides: a read of another element's attribute is not a read
 * of the attribute the fix adds. Only a name the analyser reads as another
 * element is another element: a receiver that is more than a name — a member,
 * a call — may be the patched element, so it fails closed.
 */
function readMayBePatched(
  read: AttributeRead,
  bindings: ElementBindings,
  patched: { tag: string; id: string | null; classes: Set<string> }
): boolean {
  if (read.receiver === null) return true;
  if (!/^[A-Za-z_$][\w$]*$/.test(read.receiver.trim())) return true;
  const value = bindings.values.resolve(read.receiver);
  if (value.kind === 'unreadable') return true;
  if (value.kind !== 'element') return false;
  return reachMayInclude(value.reach, patched);
}

/**
 * True when a script reads one of the attributes the fix adds.
 *
 * The read may be a DOM call (`img.getAttribute('alt')`), a property
 * (`img.alt`), a reflected read (`Reflect.get(img,'alt')`), a dataset key or
 * a selector that names the attribute. The read is judged by the element it
 * reads: a read of another element's attribute is not a read of the attribute
 * the fix adds.
 */
function scriptReadsFixAttribute(
  content: string,
  names: Set<string>,
  bindings: ElementBindings,
  patched: { tag: string; id: string | null; classes: Set<string> }
): boolean {
  const wanted = new Set([...names].map(name => name.toLowerCase()));

  for (const read of attributeReadCalls(content)) {
    if (read.name === null) continue;
    if (!wanted.has(read.name.toLowerCase())) continue;
    if (!readMayBePatched(read, bindings, patched)) continue;
    return true;
  }

  return (
    scriptReadsAttributeProperty(content, names) || scriptSelectorNamesAttribute(content, names)
  );
}

/**
 * True when the runtime reacts to the fix.
 *
 * A script that reads the attribute the fix adds (or reads the state of the
 * page generically) and then writes to the page reacts to the fix: what it
 * does is invisible to the isolated verification browser.
 */
function scriptReactsToFix(script: RuntimeScript, readsFixState: boolean): boolean {
  if (!readsFixState) return false;
  return script.writes.some(write => write.element || write.page);
}

/** True when a reach may include an element. */
function reachMayInclude(
  reach: ElementReach | null,
  element: { tag: string; id: string | null; classes: Set<string> }
): boolean {
  if (!reach || reach.any) return true;
  if (reach.ids.size > 0 && !(element.id !== null && reach.ids.has(element.id))) return false;
  if (
    reach.classes.size > 0 &&
    ![...reach.classes].some(name => element.classes.has(name))
  ) {
    return false;
  }
  if (reach.tags.size > 0 && !reach.tags.has(element.tag.toLowerCase())) return false;
  return true;
}

/**
 * True when a reach may include the patched element or one of its containers.
 *
 * A write that removes a container of the patched element removes the fix
 * with it, so the reach is compared with the whole chain that contains the
 * element. A chain the analyser cannot read fails closed: the reach may name
 * a container the scan did not establish.
 */
function reachMayReachElement(
  reach: ElementReach | null,
  patched: { tag: string; id: string | null; classes: Set<string> },
  containers: ElementContext[] | null
): boolean {
  if (reachMayInclude(reach, patched)) return true;
  if (containers === null) return true;
  return containers.some(container =>
    reachMayInclude(reach, {
      tag: container.tag,
      id: container.id,
      classes: new Set(container.classes),
    })
  );
}

/**
 * True when the runtime neutralises or destroys the fix.
 *
 * The neutralisation is decided by name: a write of the attribute or of the
 * class the fix adds removes it, whatever the spelling of the write is. The
 * destruction is decided by reach: a write that removes the patched element,
 * one of its containers or that replaces the page removes the fix with it.
 */
function scriptNeutralisesFix(
  script: RuntimeScript,
  added: Set<string>,
  addedClasses: Set<string>,
  patched: { tag: string; id: string | null; classes: Set<string> },
  containers: ElementContext[] | null
): boolean {
  const addedNames = new Set([...added].map(name => name.toLowerCase()));

  for (const write of script.writes) {
    // The page itself is replaced: the fix does not survive.
    if (write.page) return true;

    if (!write.element) continue;

    // The patched element or one of its containers is removed: the fix does
    // not survive.
    if (write.destroys && reachMayReachElement(write.reach, patched, containers)) return true;

    if (addedNames.size === 0 && addedClasses.size === 0) continue;

    // The attribute the fix adds is written or removed.
    if (write.attributeMethod) {
      // A name the analyser cannot read may be the attribute the fix adds.
      if (write.attribute === null) return true;
      if (addedNames.has(write.attribute.toLowerCase())) return true;
      continue;
    }
    if (write.attribute !== null && addedNames.has(write.attribute.toLowerCase())) return true;

    // A class the fix adds is removed.
    if (addedClasses.size > 0) {
      if (write.property !== null && write.property.toLowerCase() === 'classname') return true;
      for (const name of write.classes) {
        if (name === null) {
          // A class name the analyser cannot read may be the class the fix
          // adds. `add` cannot remove it.
          if (write.classMethod !== 'add') return true;
          continue;
        }
        if (addedClasses.has(name)) return true;
      }
    }
  }

  return false;
}

/** Service workers can deliver stylesheet bytes after the static scan. */
const SERVICE_WORKER_PATTERN =
  /navigator\s*\.\s*serviceWorker\s*\.\s*register\s*\(|serviceWorker\s*\.\s*addEventListener\s*\(|self\s*\.\s*addEventListener\s*\(\s*['"`](?:fetch|install)\b|caches\s*\.\s*open\s*\(|self\s*\.\s*skipWaiting\b|self\s*\.\s*clients\s*\.\s*claim\b/i;

/** CSS-in-JS builds selectors and declarations that no static reader can see. */
const CSS_IN_JS_PATTERN =
  /(?:from\s*|require\s*\(\s*|import\s*(?:\(\s*)?)['"`](?:styled-components(?:\/[^'"`]*)?|emotion(?:\/[^'"`]*)?)['"`]|['"`]@emotion\/|\bcreateGlobalStyle\b|\bmakeStyles\b|\bstyled\s*\.\s*[A-Za-z_$][\w$]*\s*(?:`|\()|\bstyled\s*\(\s*`/i;

/** The ids a `getElementById` call names, and the ones it cannot resolve. */
function elementIdReads(content: string): (string | null)[] {
  const reads: (string | null)[] = [];

  for (const match of content.matchAll(/\bgetElementById\s*\(/g)) {
    const args = readCallArguments(content, match.index + match[0].length);
    const argument = args && args.length > 0 ? args[0] : null;
    reads.push(argument === null ? null : resolveStringExpression(argument.trim()));
  }

  return reads;
}

/** The selectors a selection call names, and the ones it cannot resolve. */
function selectionSelectorReads(content: string): (string | null)[] {
  const reads: (string | null)[] = [];

  for (const match of content.matchAll(/\b(?:querySelector|querySelectorAll)\s*\(/g)) {
    const args = readCallArguments(content, match.index + match[0].length);
    const argument = args && args.length > 0 ? args[0] : null;
    reads.push(argument === null ? null : resolveStringExpression(argument.trim()));
  }

  return reads;
}

/** The tags a tag collection call names, and the ones it cannot resolve. */
function tagNameReads(content: string): (string | null)[] {
  const reads: (string | null)[] = [];

  for (const match of content.matchAll(/\bgetElementsByTagName\s*\(/g)) {
    const args = readCallArguments(content, match.index + match[0].length);
    const argument = args && args.length > 0 ? args[0] : null;
    reads.push(argument === null ? null : resolveStringExpression(argument.trim()));
  }

  return reads;
}

/**
 * True when a script names an element by its id.
 *
 * The id argument and the selector are resolved before the comparison: a
 * script that builds the id at runtime names the element too. An expression
 * the analyser cannot resolve fails closed when the id is one the fix
 * introduced — the script may name that element.
 */
function scriptRefersToElementId(content: string, id: string, failClosed = false): boolean {
  const escapedId = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const quote = "['\"`]";
  if (
    new RegExp(
      `#${escapedId}(?![\\w-])|\\bgetElementById\\s*\\(\\s*${quote}${escapedId}${quote}|\\bquerySelector(?:All)?\\s*\\(\\s*${quote}#${escapedId}${quote}`
    ).test(content)
  ) {
    return true;
  }

  const selectorPattern = new RegExp(`#${escapedId}(?![\\w-])`);

  for (const read of elementIdReads(content)) {
    if (read === null) {
      if (failClosed) return true;
      continue;
    }
    if (read === id) return true;
  }

  for (const read of selectionSelectorReads(content)) {
    if (read === null) {
      if (failClosed) return true;
      continue;
    }
    if (selectorPattern.test(read)) return true;
  }

  return false;
}

/** Assignments to the `href` property of an element. */
const HREF_PROPERTY_ASSIGNMENT_PATTERN =
  /([A-Za-z_$][\w$]*(?:\s*\.\s*[A-Za-z_$][\w$]*)*(?:\s*\([^()\n]*\))?(?:\s*\[\s*[^\]\n]*\s*\])?)\s*(?:\.\s*href\b|\[\s*['"`]href['"`]\s*\])\s*(?:\*\*=|<<=|>>=|\|\|=|&&=|\?\?=|\+=|-=|\*=|\/=|%=|=(?![=>]))/gi;

/** Calls that set an attribute by name. */
const SET_ATTRIBUTE_PATTERN =
  /([A-Za-z_$][\w$]*(?:\s*\.\s*[A-Za-z_$][\w$]*)*(?:\s*\([^()\n]*\))?(?:\s*\[\s*[^\]\n]*\s*\])?)\s*\.\s*setAttribute\s*\(/gi;

/** Calls that set an attribute by name and namespace. */
const SET_ATTRIBUTE_NS_PATTERN =
  /([A-Za-z_$][\w$]*(?:\s*\.\s*[A-Za-z_$][\w$]*)*(?:\s*\([^()\n]*\))?(?:\s*\[\s*[^\]\n]*\s*\])?)\s*\.\s*setAttributeNS\s*\(/gi;

/**
 * Assignments to the `value` property of an attribute node.
 *
 * `element.attributes.href.value = '/sub/'` writes the `href` attribute of the
 * element exactly like `element.setAttribute('href','/sub/')` does.
 */
const ATTRIBUTE_VALUE_ASSIGNMENT_PATTERN =
  /([A-Za-z_$][\w$]*(?:\s*\.\s*[A-Za-z_$][\w$]*)*(?:\s*\([^()\n]*\))?(?:\s*\[\s*[^\]\n]*\s*\])?)\s*\.\s*attributes\s*(?:\.\s*([A-Za-z_$][\w$]*)|\[\s*([^\]\n]*)\s*\])\s*\.\s*value\b\s*(?:\*\*=|<<=|>>=|\|\|=|&&=|\?\?=|\+=|-=|\*=|\/=|%=|=(?![=>]))/gi;

/**
 * The collection an indexed receiver reads from, and the index it reads.
 *
 * `document.querySelectorAll('base')[0]` reads the first base element of the
 * collection, so the collection decides which element the receiver is.
 */
function indexedReceiver(receiver: string): { collection: string; index: string } | null {
  const match = /^(.*?)\s*\[\s*([^\]]*)\s*\]$/.exec(receiver.trim());
  if (!match) return null;
  return { collection: (match[1] ?? '').trim(), index: (match[2] ?? '').trim() };
}

/** True when a selector can name a base element. */
function selectorNamesBase(selector: string, baseIds: Set<string>): boolean {
  const normalized = selector.trim();
  if (/(?:^|[\s>+~])base(?:$|[#.\[])/i.test(normalized)) return true;

  for (const id of baseIds) {
    const escaped = id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`#${escaped}(?![\\w-])`).test(normalized)) return true;
    if (new RegExp(`\\[\\s*id\\s*=\\s*['\"]?${escaped}(?:['\"]|\\s|\\])`, 'i').test(normalized)) {
      return true;
    }
  }

  return false;
}

/** True when an expression resolves to a base element. */
function expressionNamesBase(
  expression: string,
  baseIds: Set<string>,
  baseVariables: Set<string>
): boolean {
  const normalized = expression.trim();
  if (baseVariables.has(normalized)) return true;

  // A base the runtime creates is a base element too.
  if (/\bcreateElement\s*\(\s*['"`]base['"`]\s*\)/i.test(normalized)) return true;

  const elementId = /\bgetElementById\s*\(\s*(['"`])(.*?)\1\s*\)/.exec(normalized);
  if (elementId) return baseIds.has(elementId[2] ?? '');

  const selector = /\bquerySelector(?:All)?\s*\(\s*(['"`])(.*?)\1\s*\)/.exec(normalized);
  if (selector) return selectorNamesBase(selector[2] ?? '', baseIds);

  const tagName = /\bgetElementsByTagName\s*\(\s*(['"`])(.*?)\1\s*\)/.exec(normalized);
  return tagName?.[2]?.toLowerCase() === 'base';
}

/** True when an expression resolves to an element that is not the base. */
function expressionNamesOtherElement(
  expression: string,
  baseIds: Set<string>,
  baseVariables: Set<string>,
  otherVariables: Set<string>
): boolean {
  const normalized = expression.trim();
  if (baseVariables.has(normalized)) return false;
  if (otherVariables.has(normalized)) return true;

  const elementId = /\bgetElementById\s*\(\s*(['"`])(.*?)\1\s*\)/.exec(normalized);
  if (elementId) return !baseIds.has(elementId[2] ?? '');

  const tagName = /\bgetElementsByTagName\s*\(\s*(['"`])(.*?)\1\s*\)/.exec(normalized);
  if (tagName) return tagName[2]?.toLowerCase() !== 'base';

  const selector = /\bquerySelector(?:All)?\s*\(\s*(['"`])(.*?)\1\s*\)/.exec(normalized);
  if (selector) {
    const value = selector[2] ?? '';
    if (selectorNamesBase(value, baseIds)) return false;
    const explicitId = /#([A-Za-z_][\w-]*)/.exec(value);
    if (explicitId) return !baseIds.has(explicitId[1] ?? '');
    const explicitTag = /^[A-Za-z][\w-]*/.exec(value);
    if (explicitTag) return explicitTag[0].toLowerCase() !== 'base';
  }

  return false;
}

/** The variables that hold the base element and those that hold another element. */
function elementVariables(
  content: string,
  baseIds: Set<string>
): { base: Set<string>; other: Set<string> } {
  const variables = { base: new Set<string>(), other: new Set<string>() };
  const assignments = /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*([^;\n]+)/g;

  // An alias of a base variable is a base variable too.
  for (let depth = 0; depth < 3; depth++) {
    let changed = false;
    for (const match of content.matchAll(assignments)) {
      const name = match[1] ?? '';
      const expression = match[2] ?? '';
      if (variables.base.has(name) || variables.other.has(name)) continue;
      if (expressionNamesBase(expression, baseIds, variables.base)) {
        variables.base.add(name);
        changed = true;
      } else if (
        expressionNamesOtherElement(expression, baseIds, variables.base, variables.other)
      ) {
        variables.other.add(name);
        changed = true;
      }
    }
    if (!changed) break;
  }

  return variables;
}

/** True when a mutation receiver may be the document's base element. */
function receiverMayBeBase(
  receiver: string,
  baseIds: Set<string>,
  variables: { base: Set<string>; other: Set<string> },
  runtimeBase: boolean
): boolean {
  const normalized = receiver.trim();

  // An indexed receiver reads an element of a collection: the collection
  // decides which element it is, and the analyser cannot know that the index
  // picks the base element.
  const indexed = indexedReceiver(normalized);
  if (indexed) {
    return receiverMayBeBase(indexed.collection, baseIds, variables, runtimeBase);
  }

  if (variables.base.has(normalized)) return true;
  if (variables.other.has(normalized)) return false;
  if (/^(?:window|document)\.location$/i.test(normalized)) return false;

  const elementId = /\bgetElementById\s*\(\s*(['"`])(.*?)\1\s*\)/.exec(normalized);
  if (elementId) return baseIds.has(elementId[2] ?? '');

  const selector = /\bquerySelector(?:All)?\s*\(\s*(['"`])(.*?)\1\s*\)/.exec(normalized);
  if (selector) {
    if (selectorNamesBase(selector[2] ?? '', baseIds)) return true;
    return !expressionNamesOtherElement(normalized, baseIds, variables.base, variables.other);
  }

  const tagName = /\bgetElementsByTagName\s*\(\s*(['"`])(.*?)\1\s*\)/.exec(normalized);
  if (tagName) return tagName[2]?.toLowerCase() === 'base';

  // An unresolved receiver may still hold the base element — but only when the
  // document has a base the analyser cannot name. A base the runtime creates is
  // known: the variable that holds it.
  return !runtimeBase;
}

/**
 * True when a script creates a base element at runtime.
 *
 * A document without a `<base>` element can still get one: the runtime creates
 * it and assigns its `href`, and the browser loads its stylesheet from there.
 */
function scriptCreatesBase(content: string): boolean {
  return /\bcreateElement\s*\(\s*['"`]base['"`]\s*\)/i.test(content);
}

/**
 * True when runtime code can change the href of the document's base element.
 *
 * Every statically resolvable way of writing the attribute counts: the `href`
 * property, `setAttribute('href', …)`, `setAttributeNS(…, 'href', …)` and the
 * `value` of an attribute node. A base the runtime creates is a base element
 * too, so the variable that holds it is read as the base.
 */
function scriptMutatesBaseHref(
  scripts: string[],
  baseIds: Set<string>,
  runtimeBase: boolean
): boolean {
  const content = scripts.join('\n');
  const variables = elementVariables(content, baseIds);

  for (const match of content.matchAll(HREF_PROPERTY_ASSIGNMENT_PATTERN)) {
    if (receiverMayBeBase(match[1] ?? '', baseIds, variables, runtimeBase)) return true;
  }

  for (const match of content.matchAll(SET_ATTRIBUTE_PATTERN)) {
    const args = readCallArguments(content, match.index + match[0].length);
    const name = writtenAttributeName('setAttribute', args);
    if (name !== null && name.toLowerCase() !== 'href') continue;
    if (receiverMayBeBase(match[1] ?? '', baseIds, variables, runtimeBase)) return true;
  }

  for (const match of content.matchAll(SET_ATTRIBUTE_NS_PATTERN)) {
    const args = readCallArguments(content, match.index + match[0].length);
    // The namespace is the first argument; the attribute name is the second.
    const name = writtenAttributeName('setAttributeNS', args);
    if (name !== null && name.toLowerCase() !== 'href') continue;
    if (receiverMayBeBase(match[1] ?? '', baseIds, variables, runtimeBase)) return true;
  }

  for (const match of content.matchAll(ATTRIBUTE_VALUE_ASSIGNMENT_PATTERN)) {
    const attribute = match[2] ?? match[3] ?? null;
    const name = attribute === null ? null : resolveStringExpression(attribute.trim());
    if (name !== null && name.toLowerCase() !== 'href') continue;
    if (receiverMayBeBase(match[1] ?? '', baseIds, variables, runtimeBase)) return true;
  }

  return false;
}

/** True when a selector read names one of the attributes. */
function scriptSelectorNamesAttribute(content: string, names: Set<string>): boolean {
  const wanted = new Set([...names].map(name => name.toLowerCase()));

  for (const read of selectorNameReads(content)) {
    if (read.name === null) continue;
    if (selectorAttributes(read.name).names.some(name => wanted.has(name))) return true;
  }

  return false;
}

/**
 * True when a script names one of the attributes the fix adds.
 *
 * A script that reads an attribute the fix adds and then mutates an element
 * reacts to the fix: the mutation it performs is invisible to the isolated
 * verification browser. A name the script builds at runtime counts as well:
 * `'a' + 'lt'` is the name of the attribute the fix adds.
 *
 * The word search is a proxy for a read of the attribute, so it only applies
 * to a script that reads an attribute of an element that may be the patched
 * one: a read of another element's attribute does not name the attribute the
 * fix adds.
 */
function scriptNamesAttribute(
  content: string,
  names: Set<string>,
  bindings: ElementBindings,
  patched: { tag: string; id: string | null; classes: Set<string> }
): boolean {
  const reads = attributeReadCalls(content);
  if (reads.length > 0 && !reads.some(read => readMayBePatched(read, bindings, patched))) {
    return false;
  }

  // A property read on a `dataset` receiver names a dataset key, so the
  // dataset reads are masked before the name is searched: `img.dataset.alt`
  // names the `data-alt` attribute, not the attribute the fix adds.
  const masked = maskDatasetMemberReads(content);

  for (const name of names) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`\\b${escaped}\\b`, 'i').test(masked)) return true;
  }

  const wanted = new Set([...names].map(name => name.toLowerCase()));
  for (const read of attributeNameReads(content)) {
    if (read.name !== null && wanted.has(read.name.toLowerCase())) return true;
  }

  return scriptSelectorNamesAttribute(content, names);
}

/**
 * True when a script reads one of the attributes by its DOM API.
 *
 * The crude word search of `scriptNamesAttribute()` is not used for the
 * attributes an added element carries: a name like `for` is a word in almost
 * every script, and the word says nothing about the attribute.
 */
function scriptReadsIntroducedAttribute(content: string, names: Set<string>): boolean {
  const wanted = new Set([...names].map(name => name.toLowerCase()));

  for (const read of attributeNameReads(content)) {
    if (read.name !== null && wanted.has(read.name.toLowerCase())) return true;
  }

  return scriptReadsAttributeProperty(content, names);
}

/** The DOM property names that reflect an attribute. */
function attributePropertyAliases(name: string): string[] {
  const lower = name.toLowerCase();
  const aliases: string[] = [];

  if (lower.startsWith('data-')) {
    const key = name
      .slice(5)
      .replace(/-([a-z0-9])/gi, (_, character: string) => character.toUpperCase());
    if (key) aliases.push(`dataset.${key}`);
  } else {
    aliases.push(name.replace(/-([a-z0-9])/gi, (_, character: string) => character.toUpperCase()));
    if (lower === 'class') aliases.push('className');
    if (lower === 'for') aliases.push('htmlFor');
  }

  return aliases;
}

/** The attribute a dataset key reflects. */
function attributeOfDatasetKey(key: string): string {
  return `data-${key.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase()}`;
}

/** A member chain such as `img['dataset']['state']` or `img.dataset?.state`. */
const MEMBER_CHAIN_PATTERN = new RegExp(
  `[A-Za-z_$][\\w$]*(?:${MEMBER_ACCESS_SOURCE})+`,
  'g'
);

/**
 * The dataset keys a script reads, and the ones it cannot resolve.
 *
 * The chain is read as a chain: `dataset.state`, `dataset['state']`,
 * `dataset?.state`, `el['dataset']['state']` and `el['data'+'set']['state']`
 * all read the same `data-state` attribute. A key the analyser cannot resolve
 * is `null`, and the read fails closed.
 */
function datasetKeyReads(content: string): (string | null)[] {
  const keys: (string | null)[] = [];

  for (const match of content.matchAll(MEMBER_CHAIN_PATTERN)) {
    const members = calleeMembers(match[0]);
    for (let index = 0; index < members.length - 1; index++) {
      const member = members[index];
      if (member.name === null || member.name.toLowerCase() !== 'dataset') continue;
      const key = members[index + 1];
      keys.push(key?.name ?? null);
    }
  }

  return keys;
}

/**
 * True when a script reads a `data-*` attribute through the dataset.
 *
 * `dataset.state`, `dataset['state']`, `dataset?.state`,
 * `el['dataset']['state']` and `Reflect.get(el.dataset,'state')` all read the
 * `data-state` attribute.
 */
function scriptReadsDatasetAttribute(content: string, names: Set<string>): boolean {
  const wanted = new Set(
    [...names]
      .filter(name => name.toLowerCase().startsWith('data-'))
      .map(name => name.toLowerCase())
  );
  if (wanted.size === 0) return false;

  for (const key of datasetKeyReads(content)) {
    // A key the analyser cannot resolve may be the attribute the fix adds.
    if (key === null) return true;
    if (wanted.has(attributeOfDatasetKey(key).toLowerCase())) return true;
  }

  for (const read of reflectPropertyReads(content)) {
    const members = calleeMembers(read.receiver);
    const receiver = members[members.length - 1];
    if (!receiver || receiver.name === null || receiver.name.toLowerCase() !== 'dataset') continue;
    if (read.name === null) continue;
    if (wanted.has(attributeOfDatasetKey(read.name).toLowerCase())) return true;
  }

  return false;
}

/**
 * The content with every read of a `dataset` member masked.
 *
 * `img.dataset.alt`, `img.dataset?.alt`, `img.dataset['alt']`,
 * `img['dataset'].alt` and `img['dataset']['alt']` read a `data-*` attribute
 * of the element, not an attribute of the element itself, so the read must
 * not be matched as a property of the element. The chain is read as a chain:
 * the `dataset` has to be a member of something (`img.dataset.alt`), so a
 * variable that is merely named `dataset` (`dataset['alt']`) stays a property
 * read of the object it holds. The dataset path reads the key itself
 * (`scriptReadsDatasetAttribute`), so masking the read loses nothing.
 */
function maskDatasetMemberReads(content: string): string {
  let masked = content;

  for (const match of content.matchAll(MEMBER_CHAIN_PATTERN)) {
    const members = calleeMembers(match[0]);
    for (let index = 1; index < members.length - 1; index++) {
      const member = members[index];
      if (member.name === null || member.name.toLowerCase() !== 'dataset') continue;
      // The chain reads a member of the dataset: mask the whole read.
      masked = masked.split(match[0]).join('__dataset_read__');
      break;
    }
  }

  return masked;
}

/**
 * True when a script reads an attribute through the DOM property that
 * reflects it.
 */
function scriptReadsAttributeProperty(content: string, names: Set<string>): boolean {
  // A property read on a `dataset` receiver names a dataset key, so the
  // dataset reads are masked before the element's property aliases are
  // matched.
  const masked = maskDatasetMemberReads(content);

  for (const name of names) {
    for (const alias of attributePropertyAliases(name)) {
      const [object, property] = alias.includes('.') ? alias.split('.', 2) : ['', alias];
      const escapedProperty = property.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const expression = object
        ? `\\.\\s*${object}\\s*\\.\\s*${escapedProperty}\\b`
        : `\\.\\s*${escapedProperty}\\b`;
      if (new RegExp(expression, 'i').test(masked)) return true;
    }
  }

  for (const read of propertyNameReads(masked)) {
    if (read.name === null) continue;
    const propertyName = read.name;
    for (const name of names) {
      const aliases = attributePropertyAliases(name).filter(alias => !alias.includes('.'));
      if (aliases.some(alias => alias.toLowerCase() === propertyName.toLowerCase())) return true;
    }
  }

  for (const read of reflectPropertyReads(content)) {
    if (read.name === null) continue;
    const propertyName = read.name.toLowerCase();
    for (const name of names) {
      if (name.toLowerCase() === propertyName) return true;
      const aliases = attributePropertyAliases(name).filter(alias => !alias.includes('.'));
      if (aliases.some(alias => alias.toLowerCase() === propertyName)) return true;
    }
  }

  return scriptReadsDatasetAttribute(content, names);
}

/**
 * The syntax of a preprocessor that the analyser cannot resolve: an
 * interpolated selector or value (`#{$x}`, `@{x}`), a variable (`$x`, `@x`)
 * and an escaped import (`~"x"`). A stylesheet that uses it is not judged.
 */
const PREPROCESSOR_SYNTAX = /#\{|@\{|\$[@a-zA-Z_]|~["']|\b[a-z-]+\(\s*[@$]/i;

/**
 * True when a blob holds binary data.
 *
 * A NUL byte cannot appear in a text file, and the browser replaces it, so the
 * markup around it is not markup. A blob that holds one is not part of the
 * scan — no matter what its name says: a `.dat` file may hold anything.
 */
function isBinaryBlob(content: string): boolean {
  return content.includes('\u0000');
}

/** How many files of the tree are read at the same time. */
const SCAN_CONCURRENCY = 8;

/**
 * Resolve a stylesheet reference against the tree.
 *
 * A reference to a file outside the repository (a CDN stylesheet, an absolute
 * path of another site) cannot be judged: the destination is unprovable and no
 * source patch may be written into it.
 */
function resolveRepositoryPath(basePath: string, reference: string, baseUrl?: URL): string | null {
  const href = reference.trim().split('#')[0]?.split('?')[0] ?? '';
  if (!href) return null;
  // A reference with a scheme or a protocol-relative URL is not in the tree.
  if (/^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith('//')) return null;

  try {
    const base = baseUrl ?? new URL(basePath, URI_BASE);
    const resolved = new URL(href, base);
    if (resolved.origin !== REPOSITORY_ORIGIN) return null;
    return decodeURIComponent(resolved.pathname.replace(/^\/+/, '')) || null;
  } catch {
    return null;
  }
}

export interface RepositoryFixPlan {
  /** The files to write and their patched content. */
  fileWrites: Array<{ path: string; content: string; message: string; fixesApplied: number }>;
  /** The ids of the fixes that will be written into a source file. */
  appliedFixIds: string[];
  /** The ids of the candidates the destination or the runtime analysis refused. */
  refusedFixIds: string[];
  /** The ids of the candidates that need a human review (no provable source file). */
  reviewFixIds: string[];
  /**
   * Every runtime script of the repository — script files, inline scripts and
   * event handlers — whatever the static analysis made of them. The runtime
   * survival check (`src/lib/runtime-survival.ts`) runs these against the
   * patched element and measures whether the fix survives, so the set is
   * deliberately not filtered by the static predictor: a script the predictor
   * could not read is exactly the script the measurement must not skip. Each
   * carries the path it was collected at, so the check can serve the
   * repository's own ES modules and an `import` resolves to its file.
   */
  runtimeScripts: RuntimeScriptFile[];
}

interface RepositoryFixCandidate {
  id: string;
  ruleId: string;
  elementHtml?: string | null;
  remediationCode?: string | null;
}

/**
 * The runtime survival measurement the create-PR route injects into the plan.
 *
 * It runs the repository's own scripts against a patched element in the
 * sandboxed verification browser and reads back whether the fix survives — the
 * measurement that replaces the brittle static prediction of "will a script
 * destroy the fix". `destroyed` refuses the fix; `survived` lets it through;
 * `unverified` (the measurement could not run) refuses it, so the gate fails
 * closed. The route supplies this from `verifyRuntimeSurvival`
 * (`src/lib/runtime-survival.ts`); a caller that does not inject it — the unit
 * tests — falls back to the static prediction alone, so this module stays free
 * of any browser dependency.
 */
export interface RuntimeSurvivalInput {
  id: string;
  ruleId: string;
  elementHtml: string | null;
  remediationCode: string | null;
}

export interface RuntimeSurvivalOutcome {
  status: 'survived' | 'destroyed' | 'unverified';
  reason: string;
}

/**
 * The repository's real page for the full-page reproduction (structural fix
 * phase 2): the file the fix lands in, with the fix applied, plus the repository
 * files the check may serve so the page's own `<script>` tags — inline, classic,
 * `type="module"`, and linked `src` — load and run the way the customer's browser
 * runs them. Rendering the real page, not a fragment, is what closes the four
 * fail-open edges the twenty-eighth review measured on the synthetic-target
 * module path. This is a plain data structure — the planner stays free of any
 * browser dependency; the route turns it into a browser measurement.
 */
export interface RuntimeSurvivalPageContext {
  /** The repository path of the page file (e.g. `index.html`). */
  path: string;
  /** The page's content with the fix applied. */
  content: string;
  /**
   * The repository files the check may serve, by path — the page's linked
   * scripts and their module graph. Everything not named is still aborted.
   */
  files: Map<string, string>;
}

export type RuntimeSurvivalRunner = (
  input: RuntimeSurvivalInput,
  scripts: RuntimeScriptFile[],
  page?: RuntimeSurvivalPageContext
) => Promise<RuntimeSurvivalOutcome>;

/** Plan repository source changes before the first irreversible GitHub write. */
export async function planRepositoryFixes(
  token: string,
  owner: string,
  repo: string,
  ref: string,
  violations: RepositoryFixCandidate[],
  runtimeSurvival?: RuntimeSurvivalRunner
): Promise<RepositoryFixPlan> {
  const octokit = getOctokit(token);
  const fileWrites: RepositoryFixPlan['fileWrites'] = [];
  const appliedFixIds = new Set<string>();
  const refusedFixIds = new Set<string>();
  const reviewFixIds = new Set<string>();
  // Every runtime script the repository carries — with the path it was collected
  // at — returned for the runtime survival check to measure against the fix and,
  // for an ES module, to serve so its imports resolve.
  const allRuntimeScripts: RuntimeScriptFile[] = [];

  const { applyFixesToFile, fixOccurrenceKey, validateFixCandidate, conflictingRemediationKeys } =
    await import('@/lib/github-pr');
  const { locateElement, isPatchableFile, countElementOccurrences } =
    await import('@/lib/ast-patch');
  // The ancestor reader carries the TypeScript compiler, so it is loaded the
  // same way the element locator is: the compiler stays out of the hot path.
  const { elementAncestors } = await import('@/lib/element-ancestors');
  const { buildCssContext, destinationCssHarm, collectDocumentStyleSources, extractCssImports, stripCssLineComments, describeElements, introducedElements } =
    await import('@/lib/css-context');

  const candidates = violations.filter(v => v.remediationCode && v.elementHtml);
  // The source patch budget is ten; the rest stay review documents after the
  // same safety analysis every source candidate receives.
  const sourceCandidateIds = new Set(candidates.slice(0, 10).map(violation => violation.id));
  const pendingFixIds = new Set<string>();
  for (const violation of candidates) {
    if (!validateFixCandidate(violation).valid) {
      refusedFixIds.add(violation.id);
      continue;
    }
    pendingFixIds.add(violation.id);
  }
  for (const violation of violations) {
    if (!violation.remediationCode || !violation.elementHtml) {
      refusedFixIds.add(violation.id);
    }
  }

  const finishPlan = (): RepositoryFixPlan => {
    // An unresolved candidate has no provable source file: it needs review.
    for (const id of pendingFixIds) reviewFixIds.add(id);
    return {
      fileWrites,
      appliedFixIds: [...appliedFixIds],
      refusedFixIds: [...refusedFixIds],
      reviewFixIds: [...reviewFixIds],
      runtimeScripts: [...allRuntimeScripts],
    };
  };

  // List source files in the default branch tree
  const { data: tree } = await octokit.git.getTree({ owner, repo, tree_sha: ref, recursive: '1' });

  // A truncated tree is an incomplete list: an element may live in a file that
  // is not in it, so no match can be proven unique and nothing is patched.
  if (tree.truncated) {
    return finishPlan();
  }

  // Every text file of the tree is scanned, even the ones a fix is never
  // written into: a duplicate in an omitted file would make the remaining
  // match look unique. A file with an extension the writer does not know (a
  // template, a partial) can hold the same element, and a submodule holds a
  // tree of its own — both make the scan incomplete.
  let scanIncomplete = false;
  const textFiles: Array<{ path: string; size?: number }> = [];
  for (const entry of tree.tree || []) {
    if (!entry.path) continue;
    if (entry.type === 'tree') continue;
    if (entry.type !== 'blob') {
      // A submodule (`type: "commit"`) holds files the tree does not list.
      scanIncomplete = true;
      continue;
    }
    // A binary file cannot hold markup.
    if (BINARY_FILE_PATTERN.test(entry.path)) continue;
    textFiles.push({ path: entry.path, size: entry.size });
  }

  // The complete tree is scanned: uniqueness may only be decided on it. A
  // truncated scan patched the wrong file before.
  const treeBytes = textFiles.reduce((sum, file) => sum + (file.size ?? 0), 0);
  if (treeBytes > MAX_SOURCE_SCAN_BYTES) {
    return finishPlan();
  }

  if (textFiles.length === 0) return finishPlan();

  // One fetch per file: the content is cached so several fixes can land in the same
  // file without the later write overwriting the earlier fix.
  const contentCache = new Map<string, string>();
  const binaryFiles = new Set<string>();
  const assignments = new Map<string, RepositoryFixCandidate[]>();
  const localOccurrence = new Map<string, number>();
  let scannedBytes = 0;
  let scanTruncated = false;

  const loadFile = async (path: string): Promise<string | undefined> => {
    if (binaryFiles.has(path)) return undefined;
    const cached = contentCache.get(path);
    if (cached !== undefined) return cached;
    try {
      const { data } = await octokit.repos.getContent({ owner, repo, path, ref });
      if (!('content' in data)) {
        // The file exists but its content is not readable (a symlink or a
        // submodule). The scan is incomplete: the element may be in it.
        scanIncomplete = true;
        return undefined;
      }
      if (data.encoding === 'none') {
        // The API could not inline the file (too large or binary). The empty
        // content is not a scanned file: the element may be in it, so the scan
        // is incomplete and nothing may be patched elsewhere.
        scanIncomplete = true;
        return undefined;
      }
      const content = Buffer.from(data.content, 'base64').toString('utf8');
      // A blob that holds binary data is not markup, even when its name does
      // not say so. It cannot hold the element, so it is not part of the scan
      // and it does not use the scan budget.
      if (isBinaryBlob(content)) {
        binaryFiles.add(path);
        return undefined;
      }
      if (scannedBytes + content.length > MAX_SOURCE_SCAN_BYTES) {
        // The budget is exhausted: the scan is incomplete, so no match can be
        // proven unique and nothing is patched.
        scanTruncated = true;
        return undefined;
      }
      scannedBytes += content.length;
      contentCache.set(path, content);
      return content;
    } catch {
      // The file could not be read. The scan is incomplete for the same
      // reason: the element may be in this file, so it must not be patched in
      // another one.
      scanIncomplete = true;
      return undefined;
    }
  };

  // The whole tree is read before the first match is judged: a file that is
  // not read may hold the element, and the repository's stylesheets have to be
  // known before a fix can be written into the repository.
  const queue = [...textFiles];
  const workers = Array.from({ length: Math.min(SCAN_CONCURRENCY, queue.length) }, async () => {
    while (queue.length > 0) {
      const file = queue.shift();
      if (!file) break;
      await loadFile(file.path);
    }
  });
  await Promise.all(workers);
  if (scannedBytes > MAX_SOURCE_SCAN_BYTES) scanTruncated = true;

  // The repository's stylesheets are part of the destination: a rule the
  // repository applies to the patched element is invisible to the isolated
  // verification. Every style source the repository owns is read: the
  // stylesheet files (including the preprocessors), the `<style>` blocks of
  // every file, the stylesheets a file links and the stylesheets they import.
  // A style source that cannot be read makes the destination unprovable, and an
  // unprovable destination never receives a source patch.
  const cssFiles = new Map<string, string>();
  const referencedCss = new Set<string>();
  const styleProblems: string[] = [];
  const documentBases = new Map<string, URL>();
  const documentBaseInfo = new Map<string, { ids: Set<string>; hasBase: boolean }>();
  const runtimeMutationScripts: string[] = [];
  // The scripts that read a state and mutate an element. The bindings travel
  // with them: the reader judges a read by the element it reads.
  const conditionalMutationScripts: Array<{ content: string; bindings: ElementBindings }> = [];
  const selectorMutationScripts: string[] = [];
  const genericStateReadMutationScripts: string[] = [];
  // The scripts that write to the page, by the spelling of the write. The
  // writer decides by reach and effect, not by a list of DOM methods.
  const runtimeWriteScripts: RuntimeScript[] = [];

  /**
   * The CSS a style source applies, with the imports before its own rules.
   *
   * A browser applies the sheet an `@import` rule names before the sheet that
   * imports it, so the imported CSS comes first.
   */
  const cssTextOf = (
    path: string,
    css: string,
    baseUrl: URL | undefined,
    seen: Set<string>
  ): string[] => {
    const texts: string[] = [];

    for (const imported of extractCssImports(css)) {
      const target = resolveRepositoryPath(path, imported, baseUrl);
      if (!target || !cssFiles.has(target)) {
        styleProblems.push(`the stylesheet ${path} imports ${imported}, which is not part of the repository`);
        continue;
      }
      referencedCss.add(target);
      if (seen.has(target)) continue;
      seen.add(target);
      texts.push(...cssTextOf(target, cssFiles.get(target) as string, undefined, seen));
    }

    texts.push(css);
    return texts;
  };

  const inspectRuntimeScript = (sourcePath: string, content: string): void => {
    // Every script is collected for the runtime survival check, whatever the
    // static analysis below makes of it: the measurement must not skip a script
    // the predictor could not read, because that is exactly the hole it hides.
    // The path travels with it so the check can serve an ES module's imports.
    allRuntimeScripts.push({ path: sourcePath, content });
    // Runtime code owns effects the isolated verification browser cannot see.
    if (RUNTIME_STYLE_PATTERN.test(content)) {
      styleProblems.push(`the script ${sourcePath} creates a style at runtime, which the analyser cannot resolve`);
    }
    if (SERVICE_WORKER_PATTERN.test(content)) {
      styleProblems.push(`the script ${sourcePath} can deliver styles at runtime, which the analyser cannot resolve`);
    }
    if (CSS_IN_JS_PATTERN.test(content)) {
      styleProblems.push(`the script ${sourcePath} builds CSS at runtime, which the analyser cannot resolve`);
    }
    const bindings = elementBindings(content);
    const mutation = runtimeMutations(content, bindings);
    if (mutation.mutates) {
      // A script that mutates an element can take the patched element over
      // even without a state read, so the scripts are kept for the check
      // that decides whether the fix activates them.
      runtimeMutationScripts.push(content);
      if (
        RUNTIME_STATE_READ_PATTERN.test(content) ||
        attributeReadCalls(content).length > 0 ||
        readsElementProperty(content, bindings)
      ) {
        conditionalMutationScripts.push({ content, bindings });
      }
      if (selectorNameReads(content).length > 0) {
        selectorMutationScripts.push(content);
      }
      if (RUNTIME_GENERIC_STATE_READ_PATTERN.test(content)) {
        genericStateReadMutationScripts.push(content);
      }
      if (scriptReadsDynamicAttribute(content)) {
        // The script reads an attribute whose name it builds at runtime: the
        // read may be the attribute the fix adds.
        genericStateReadMutationScripts.push(content);
      }
      if (scriptReadsDynamicProperty(content) || scriptReadsDynamicSelector(content)) {
        // A computed property or selector may read the state the fix adds.
        genericStateReadMutationScripts.push(content);
      }
      if (mutation.dynamic) {
        // The script writes a name the analyser cannot read: the mutation may
        // write the attribute the fix adds, so the script fails closed like a
        // generic state read.
        genericStateReadMutationScripts.push(content);
      }
    }

    // The writes of the script, whatever their spelling: the writer decides
    // by reach and effect, so a write the analyser cannot follow fails closed.
    const writes = scriptWrites(content, bindings);
    if (writes.length > 0) {
      runtimeWriteScripts.push({ content, writes, bindings });
    }
  };

  // The stylesheet files of the repository. A stylesheet the browser never
  // applies is still read: the page that applies it may be one the analyser
  // cannot name.
  for (const [path, content] of contentCache) {
    if (!CSS_FILE_PATTERN.test(path)) continue;
    const preprocessor = PREPROCESSOR_FILE_PATTERN.test(path);
    if (preprocessor && PREPROCESSOR_SYNTAX.test(content)) {
      // The preprocessor resolves the syntax into CSS the analyser cannot
      // see, so the destination is unprovable.
      styleProblems.push(`the stylesheet ${path} uses syntax the analyser cannot resolve`);
    }
    cssFiles.set(path, preprocessor ? stripCssLineComments(content) : content);
  }

  for (const [path, content] of contentCache) {
    // A script file is runtime code, not a document: it carries no base.
    if (!SCRIPT_FILE_PATTERN.test(path)) {
      const extracted = extractEventHandlerAttributes(content);
      documentBaseInfo.set(path, {
        ids: new Set(extracted.baseIds),
        hasBase: extracted.hasBase,
      });
    }
    const base = resolveDocumentBase(path, SCRIPT_FILE_PATTERN.test(path) ? null : content);
    if (!base.url) {
      styleProblems.push(`the document base in ${path} ${base.problem ?? 'cannot be resolved'}`);
      continue;
    }
    documentBases.set(path, base.url);
  }

  // The script targets of the repository. A browser executes the response of a
  // `<script src>` by its MIME type, so the name of the file says nothing:
  // every target is runtime code and is inspected as such.
  const scriptTargets = new Set<string>();
  const documentScriptTargets = new Map<string, Set<string>>();
  for (const [path, content] of contentCache) {
    const base = documentBases.get(path);
    if (!base) continue;
    for (const source of extractScriptSources(content)) {
      const target = resolveRepositoryPath(path, source, base);
      if (!target || !contentCache.has(target)) {
        styleProblems.push(`the script ${source} is not part of the repository`);
        continue;
      }
      scriptTargets.add(target);
      const targets = documentScriptTargets.get(path) ?? new Set<string>();
      targets.add(target);
      documentScriptTargets.set(path, targets);
    }
  }

  // Runtime code can change the base after the static markup was read. The
  // effective base is then unknowable, so the destination is unprovable and the
  // document URL is not a safe fallback. A document without a `<base>` element
  // is inspected as well when the runtime creates one.
  for (const [path, content] of contentCache) {
    const info = documentBaseInfo.get(path);

    const inline = extractInlineScripts(content);
    const handlers = extractEventHandlerAttributes(content);
    const linked = [...(documentScriptTargets.get(path) ?? [])]
      .map(target => contentCache.get(target))
      .filter((script): script is string => script !== undefined);
    const runtime = [...inline.scripts, ...handlers.handlers, ...linked];

    const createsBase = runtime.some(script => scriptCreatesBase(script));
    if (!info?.hasBase && !createsBase) continue;
    // A base the runtime creates is known: only the variable that holds it is
    // the base, so an unresolved receiver is another element.
    const runtimeBase = !info?.hasBase && createsBase;

    if (scriptMutatesBaseHref(runtime, info?.ids ?? new Set(), runtimeBase)) {
      documentBases.delete(path);
      styleProblems.push(
        `the document base in ${path} is changed by repository runtime, which the analyser cannot resolve`
      );
    }
  }

  // The stylesheets of the repository, one cascade per document.
  //
  // A browser applies the `<style>` blocks and the `<link rel="stylesheet">`
  // elements of a document in the order the document applies them, and the
  // stylesheets of two documents never share one cascade. Every document
  // therefore gets its own cascade, in the order the document applies it.
  const documentTexts: string[] = [];

  for (const [path, content] of contentCache) {
    // Every `<style>` block is a style source of the file that holds it: its
    // imports are relative to that file.
    const texts: string[] = [];
    for (const source of collectDocumentStyleSources(content)) {
      if (source.unprovable !== null) {
        styleProblems.push(`the stylesheet link in ${path} is unprovable: ${source.unprovable}`);
        continue;
      }
      if (source.dynamic) {
        styleProblems.push(`the stylesheet ${path} uses a dynamic style source the analyser cannot resolve`);
        continue;
      }
      if (source.href !== null) {
        const base = documentBases.get(path);
        if (!base) continue;
        const target = resolveRepositoryPath(path, source.href, base);
        const linked = target === null ? undefined : contentCache.get(target);
        if (target === null || linked === undefined) {
          styleProblems.push(`the stylesheet ${source.href} is not part of the repository`);
          continue;
        }
        // A stylesheet the document links is one the browser applies, whatever
        // its name says.
        if (!cssFiles.has(target)) cssFiles.set(target, linked);
        referencedCss.add(target);
        texts.push(...cssTextOf(target, cssFiles.get(target) as string, undefined, new Set()));
        continue;
      }
      texts.push(
        ...cssTextOf(path, source.css ?? '', documentBases.get(path), new Set())
      );
    }
    documentTexts.push(texts.join('\n'));

    if (SCRIPT_FILE_PATTERN.test(path) || scriptTargets.has(path)) {
      inspectRuntimeScript(path, content);
    } else {
      // Inline script blocks carry the same runtime code as a linked script.
      const inline = extractInlineScripts(content);
      if (inline.incomplete) {
        styleProblems.push(`the inline script in ${path} is incomplete, which the analyser cannot resolve`);
      }
      inline.scripts.forEach((script, index) => {
        inspectRuntimeScript(`${path}#inline-script-${index + 1}`, script);
      });
      const handlers = extractEventHandlerAttributes(inline.markup);
      if (handlers.incomplete) {
        styleProblems.push(`an event handler in ${path} is incomplete, which the analyser cannot resolve`);
      }
      handlers.handlers.forEach((handler, index) => {
        inspectRuntimeScript(`${path}#event-handler-${index + 1}`, handler);
      });
    }
  }

  // The stylesheets no document references: they belong to a page the analyser
  // cannot name, and their order among themselves is unknown, so each of them
  // is judged on its own. A stylesheet another stylesheet imports belongs to
  // the importer's cascade, so it is judged there and not on its own — the
  // name of a file may not decide the verdict.
  const orphans = [...cssFiles.keys()].filter(path => !referencedCss.has(path)).sort();
  const importedByOrphan = new Set<string>();
  for (const path of orphans) {
    for (const imported of extractCssImports(cssFiles.get(path) as string)) {
      const target = resolveRepositoryPath(path, imported, undefined);
      if (target && cssFiles.has(target)) importedByOrphan.add(target);
    }
  }
  const roots = orphans.filter(path => !importedByOrphan.has(path));
  const cssContexts: CssContext[] = documentTexts.map(text => buildCssContext(text));
  for (const path of roots.length > 0 ? roots : orphans) {
    cssContexts.push(
      buildCssContext(
        cssTextOf(path, cssFiles.get(path) as string, undefined, new Set()).join('\n')
      )
    );
  }

  // Selected fixes for the same element with different remediations cannot be
  // mapped to the occurrences of that element.
  const conflictingKeys = conflictingRemediationKeys(violations);

  /**
   * The elements that contain an element of the repository.
   *
   * A runtime that removes one of them removes the fix with it, so the chain
   * is read from the repository's own markup. Only a file that can hold markup
   * contributes a chain — a module or a stylesheet holds no element — and an
   * element the scan cannot place leaves the relation unprovable.
   */
  const containersOf = (elementHtml: string): ElementContext[] | null => {
    const containers = new Map<string, ElementContext>();
    let located = false;

    for (const file of textFiles) {
      if (!isPatchableFile(file.path)) continue;
      const content = contentCache.get(file.path);
      if (content === undefined) continue;
      const occurrences = countElementOccurrences(content, file.path, elementHtml);
      for (let occurrence = 0; occurrence < occurrences; occurrence++) {
        const chain = elementAncestors(content, file.path, elementHtml, occurrence);
        if (chain === null) continue;
        located = true;
        for (const container of chain) {
          containers.set(
            `${container.tag}|${container.id ?? ''}|${container.classes.join(' ')}`,
            container
          );
        }
      }
    }

    return located ? [...containers.values()] : null;
  };

  for (const violation of candidates) {
    if (!pendingFixIds.has(violation.id)) continue;

    // A script that names the patched element can take it over at runtime even
    // without a state read, so this destination cannot be proved safe.
    const originalElement = describeElements(violation.elementHtml ?? '')[0];
    const patchedElements = describeElements(violation.remediationCode ?? '');
    const patchedElement = patchedElements[0];
    // The element the remediation patches and the elements it introduces. The
    // patched element is paired with the original by its id, or by its kind
    // when the original carries no id.
    const pairing = introducedElements(violation.elementHtml ?? '', violation.remediationCode ?? '');
    if (originalElement && patchedElement) {
      if (
        originalElement.id &&
        runtimeMutationScripts.some(content => scriptRefersToElementId(content, originalElement.id as string))
      ) {
        pendingFixIds.delete(violation.id);
        refusedFixIds.add(violation.id);
        continue;
      }

      // The remediation may add elements of its own. A script that finds one
      // of them by its id, or reads one of its attributes, reaches it only
      // after the fix: what it does to the page is invisible to the isolated
      // verification browser.
      const introducedIds = new Set<string>();
      const introducedAttributes = new Set<string>();
      for (const element of patchedElements) {
        // A new id on the patched target is an introduced id too: the script
        // finds the element by that id only after the fix.
        if (element.id && element.id !== originalElement.id) introducedIds.add(element.id);
      }
      for (const element of pairing.introduced) {
        for (const name of element.attributes.keys()) {
          // The id is judged by the id check above, which needs the literal
          // id in a selector and not a property read.
          if (name !== 'id') introducedAttributes.add(name);
        }
      }

      if (
        introducedIds.size > 0 &&
        runtimeMutationScripts.some(content =>
          [...introducedIds].some(id => scriptRefersToElementId(content, id, true))
        )
      ) {
        pendingFixIds.delete(violation.id);
        refusedFixIds.add(violation.id);
        continue;
      }

      // A script that selects one of the elements the remediation introduced
      // reaches it only after the fix: a literal selector names an element by
      // its tag, its id, one of its classes or one of its attributes.
      if (
        pairing.introduced.length > 0 &&
        runtimeMutationScripts.some(content =>
          scriptSelectsIntroducedElement(content, pairing.introduced)
        )
      ) {
        pendingFixIds.delete(violation.id);
        refusedFixIds.add(violation.id);
        continue;
      }

      // A script that reads an attribute the fix adds and then mutates an
      // element reacts to the fix: what it does to the page is invisible to
      // the isolated verification browser.
      const added = new Set<string>();
      for (const [name, value] of patchedElement.attributes) {
        if (originalElement.attributes.get(name) !== value) added.add(name);
      }
      // The classes the fix adds: a write of the class list removes them.
      const addedClasses = new Set<string>();
      for (const name of patchedElement.classes) {
        if (!originalElement.classes.has(name)) addedClasses.add(name);
      }
      if (
        added.size > 0 &&
        (conditionalMutationScripts.some(script =>
          scriptNamesAttribute(script.content, added, script.bindings, patchedElement)
        ) ||
          selectorMutationScripts.some(content => scriptSelectorNamesAttribute(content, added)) ||
          runtimeMutationScripts.some(content => scriptReadsAttributeProperty(content, added)) ||
          genericStateReadMutationScripts.length > 0)
      ) {
        pendingFixIds.delete(violation.id);
        refusedFixIds.add(violation.id);
        continue;
      }

      // The runtime reacts to the fix: it reads the attribute the fix adds (or
      // the state of the page generically) and then writes to the page. The
      // write is judged by reach and effect, not by a list of DOM methods.
      if (
        added.size > 0 &&
        runtimeWriteScripts.some(script =>
          scriptReactsToFix(
            script,
            scriptReadsFixAttribute(script.content, added, script.bindings, patchedElement) ||
              scriptReadsGenericState(script.content, pairing.introduced.length > 0)
          )
        )
      ) {
        pendingFixIds.delete(violation.id);
        refusedFixIds.add(violation.id);
        continue;
      }

      // The runtime neutralises the fix: it writes the attribute or the class
      // the fix adds, or it destroys the patched element, one of its
      // containers or the page.
      const destroys = runtimeWriteScripts.some(script =>
        script.writes.some(write => write.destroys)
      );
      const containers = destroys
        ? containersOf(violation.elementHtml ?? '')
        : [];
      if (
        runtimeWriteScripts.some(script =>
          scriptNeutralisesFix(script, added, addedClasses, patchedElement, containers)
        )
      ) {
        pendingFixIds.delete(violation.id);
        refusedFixIds.add(violation.id);
        continue;
      }

      if (
        introducedAttributes.size > 0 &&
        (runtimeMutationScripts.some(content =>
          scriptReadsIntroducedAttribute(content, introducedAttributes)
        ) ||
          runtimeMutationScripts.some(content =>
            scriptSelectorNamesAttribute(content, introducedAttributes)
          ) ||
          genericStateReadMutationScripts.length > 0 ||
          runtimeWriteScripts.some(script =>
            scriptReactsToFix(
              script,
              scriptReadsIntroducedAttribute(script.content, introducedAttributes) ||
                scriptReadsGenericState(script.content, pairing.introduced.length > 0)
            )
          ))
      ) {
        pendingFixIds.delete(violation.id);
        refusedFixIds.add(violation.id);
        continue;
      }
    }

    // The repository's own stylesheet can restyle the patched element: the
    // isolated verification does not see it. A refused destination gets no
    // artifact at all. Every document has its own cascade, so a stylesheet
    // that another page applies cannot decide the verdict of this one.
    if (
      styleProblems.length > 0 ||
      cssContexts.some(context =>
        destinationCssHarm(context, violation.elementHtml, violation.remediationCode)
      )
    ) {
      pendingFixIds.delete(violation.id);
      refusedFixIds.add(violation.id);
      continue;
    }

    if (!sourceCandidateIds.has(violation.id)) {
      pendingFixIds.delete(violation.id);
      reviewFixIds.add(violation.id);
      continue;
    }

    if (conflictingKeys.has(fixOccurrenceKey(violation))) {
      pendingFixIds.delete(violation.id);
      reviewFixIds.add(violation.id);
      continue;
    }

    // Find every file that contains the element. If it exists in more than one
    // file the match is ambiguous: the fix is left as a review suggestion instead
    // of patching an arbitrary file.
    const containing: string[] = [];

    for (const file of textFiles) {
      const original = await loadFile(file.path);
      if (original === undefined) continue;
      if (!locateElement(original, file.path, violation.elementHtml!, 0)) continue;
      containing.push(file.path);
    }

    if (containing.length !== 1 || scanTruncated || scanIncomplete) {
      pendingFixIds.delete(violation.id);
      reviewFixIds.add(violation.id);
      continue; // no match, ambiguous or incomplete: review file only
    }

    const path = containing[0];
    // The destination context has to be provable. A TypeScript module or a
    // component file that mixes markup and code has none: the element text can
    // sit inside a string or an expression there, and the fix would become
    // code. Such a fix ships as a review suggestion.
    if (!isPatchableFile(path)) {
      pendingFixIds.delete(violation.id);
      reviewFixIds.add(violation.id);
      continue;
    }

    const key = `${path}::${fixOccurrenceKey(violation)}`;
    const occurrence = localOccurrence.get(key) ?? 0;
    const original = contentCache.get(path);
    if (original === undefined) {
      pendingFixIds.delete(violation.id);
      reviewFixIds.add(violation.id);
      continue;
    }
    if (!locateElement(original, path, violation.elementHtml!, occurrence)) {
      pendingFixIds.delete(violation.id);
      reviewFixIds.add(violation.id);
      continue;
    }

    // The runtime survival check — the measurement, not the prediction. The
    // repository's own scripts are run against the patched element in the
    // sandboxed browser and its DOM read back: a fix a script destroys is
    // refused here, before the file is patched, so a hole the static prediction
    // could not read — a factory, a getter, a bound method, a subclass, an
    // iteration — can no longer reach the customer repository. The measurement
    // fails closed: a fix it cannot verify is refused like any other unprovable
    // candidate. A caller that injected no runner (the unit tests) keeps the
    // static prediction as the only runtime gate.
    if (runtimeSurvival) {
      // The full-page reproduction (structural fix phase 2): when the fix lands
      // in an HTML document, hand the check the real page — the file with the fix
      // applied, plus the repository files its scripts load — so a module is
      // measured the way the customer's browser runs it. The patched content is
      // produced with the same trusted AST patcher the write uses, for this one
      // candidate. A file that is not a renderable HTML document (a component or
      // script source) has no page to render, so it keeps the synthetic-target
      // measurement; a candidate whose single-fix patch does not apply cleanly has
      // no page either, for the same reason.
      let page: RuntimeSurvivalPageContext | undefined;
      if (/\.(html|htm)$/i.test(path)) {
        const patched = applyFixesToFile(original, [violation], path);
        if (patched.fixesApplied === 1) {
          page = { path, content: patched.content, files: new Map(contentCache) };
        }
      }
      const survival = await runtimeSurvival(
        {
          id: violation.id,
          ruleId: violation.ruleId,
          elementHtml: violation.elementHtml ?? null,
          remediationCode: violation.remediationCode ?? null,
        },
        allRuntimeScripts,
        page
      );
      if (survival.status !== 'survived') {
        pendingFixIds.delete(violation.id);
        refusedFixIds.add(violation.id);
        continue;
      }
    }

    const list = assignments.get(path) ?? [];
    list.push(violation);
    assignments.set(path, list);
    localOccurrence.set(key, occurrence + 1);
  }

  for (const [path, list] of assignments) {
    const original = contentCache.get(path);
    if (original === undefined) {
      for (const violation of list) {
        pendingFixIds.delete(violation.id);
        reviewFixIds.add(violation.id);
      }
      continue;
    }

    const result = applyFixesToFile(original, list, path);
    if (result.fixesApplied !== list.length) {
      // A partial or failed patch cannot prove which candidate reached the
      // source file, so the whole file stays for human review.
      for (const violation of list) {
        pendingFixIds.delete(violation.id);
        reviewFixIds.add(violation.id);
      }
      continue;
    }

    fileWrites.push({
      path,
      content: result.content,
      message: `fix(a11y): ${list[0].ruleId}`,
      fixesApplied: result.fixesApplied,
    });
    for (const violation of list) {
      pendingFixIds.delete(violation.id);
      appliedFixIds.add(violation.id);
    }
  }

  return finishPlan();
}

/** Write only the source files that the plan proved. */
export async function applyRepositoryFixPlan(
  token: string,
  owner: string,
  repo: string,
  branch: string,
  plan: RepositoryFixPlan
): Promise<{
  filesModified: Array<{ path: string; fixesApplied: number }>;
  fixesAppliedTotal: number;
  /** Ids of the fixes that were written into a source file. */
  appliedFixIds: string[];
}> {
  const filesModified: Array<{ path: string; fixesApplied: number }> = [];
  const appliedFixIds: string[] = [];
  let fixesAppliedTotal = 0;
  let fixIdOffset = 0;

  for (const write of plan.fileWrites) {
    // The planner emits ids in file-write order, so a refused write cannot
    // make the next accepted file claim its fixes.
    const fixIds = plan.appliedFixIds.slice(fixIdOffset, fixIdOffset + write.fixesApplied);
    fixIdOffset += write.fixesApplied;

    const written = await createFile(
      token,
      owner,
      repo,
      write.path,
      write.content,
      write.message,
      branch
    );
    if (!written) continue;

    filesModified.push({ path: write.path, fixesApplied: write.fixesApplied });
    fixesAppliedTotal += write.fixesApplied;
    // Only an accepted write proves that its fixes reached the repository.
    appliedFixIds.push(...fixIds);
  }

  return { filesModified, fixesAppliedTotal, appliedFixIds };
}

/** Keep the original writer contract while separating proof from mutation. */
export async function applyFixesToRepository(
  token: string,
  owner: string,
  repo: string,
  branch: string,
  ref: string,
  violations: RepositoryFixCandidate[]
): Promise<{
  filesModified: Array<{ path: string; fixesApplied: number }>;
  fixesAppliedTotal: number;
  /** Ids of the fixes that were written into a source file. */
  appliedFixIds: string[];
}> {
  const plan = await planRepositoryFixes(token, owner, repo, ref, violations);
  return applyRepositoryFixPlan(token, owner, repo, branch, plan);
}

// Revoke GitHub OAuth token
export async function revokeToken(token: string): Promise<boolean> {
  try {
    const clientId = process.env.GITHUB_CLIENT_ID;
    const clientSecret = process.env.GITHUB_CLIENT_SECRET;
    
    if (!clientId || !clientSecret) {
      return false;
    }
    
    // Delete the OAuth application grant
    const response = await fetch(`https://api.github.com/applications/${clientId}/grant`, {
      method: 'DELETE',
      headers: {
        'Authorization': `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}`,
        'X-GitHub-Api-Version': '2022-11-28',
      },
      body: JSON.stringify({ access_token: token }),
    });
    
    return response.status === 204 || response.status === 202;
  } catch {
    return false;
  }
}

// Get pull request status
export async function getPullRequestStatus(token: string, owner: string, repo: string, prNumber: number): Promise<{
  state: string;
  merged: boolean;
  html_url: string;
} | null> {
  try {
    const octokit = getOctokit(token);
    const { data } = await octokit.pulls.get({ owner, repo, pull_number: prNumber });
    return {
      state: data.state,
      merged: data.merged || false,
      html_url: data.html_url,
    };
  } catch {
    return null;
  }
}

// Get multiple PR statuses
export async function getMultiplePRStatuses(token: string, prs: Array<{ owner: string; repo: string; prNumber: number }>): Promise<Map<string, { state: string; merged: boolean }>> {
  const results = new Map<string, { state: string; merged: boolean }>();
  
  for (const pr of prs) {
    const status = await getPullRequestStatus(token, pr.owner, pr.repo, pr.prNumber);
    if (status) {
      results.set(`${pr.owner}/${pr.repo}/${pr.prNumber}`, { state: status.state, merged: status.merged });
    }
  }
  
  return results;
}
