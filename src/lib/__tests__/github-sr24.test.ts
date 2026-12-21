import { describe, it, expect, vi, beforeEach } from 'vitest';

const mocks = vi.hoisted(() => ({
  getTree: vi.fn(),
  getContent: vi.fn(),
  createOrUpdateFileContents: vi.fn(),
}));

vi.mock('@octokit/rest', () => ({
  Octokit: class {
    git = { getTree: mocks.getTree, getRef: vi.fn(), createRef: vi.fn() };
    repos = {
      getContent: mocks.getContent,
      createOrUpdateFileContents: mocks.createOrUpdateFileContents,
      listForAuthenticatedUser: vi.fn(),
      get: vi.fn(),
    };
    users = { getAuthenticated: vi.fn() };
    pulls = { create: vi.fn(), get: vi.fn() };
  },
}));

import { planRepositoryFixes } from '@/lib/github';

function tree(paths: string[]) {
  mocks.getTree.mockResolvedValue({
    data: { tree: paths.map(path => ({ type: 'blob', path })) },
  });
}

const fileContents = new Map<string, string>();

function fileContent(path: string, content: string) {
  fileContents.set(path, content);
  mocks.getContent.mockImplementation(async ({ path: requested }: { path: string }) => {
    const body = fileContents.get(requested);
    if (body === undefined) throw new Error('not found');
    return { data: { content: Buffer.from(body, 'utf8').toString('base64') } };
  });
}

function holderRepository(script: string) {
  tree(['index.html', 'app.js']);
  fileContent(
    'index.html',
    '<html><body><img id="target" class="card" src="x"><span id="other"></span></body></html>'
  );
  fileContent('app.js', script);
}

async function verdict(script: string): Promise<string> {
  const plan = await planRepositoryFixes('token', 'owner', 'repo', 'main', [
    {
      id: 'v1',
      ruleId: 'image-alt',
      elementHtml: '<img id="target" class="card" src="x">',
      remediationCode: '<img id="target" class="card" src="x" alt="Photo">',
    },
  ]);
  if (plan.refusedFixIds.length > 0) return 'refused';
  if (plan.appliedFixIds.length > 0) return 'written';
  return 'review';
}

const CASES: { id: string; script: string; want: 'refused' | 'written' }[] = [
  // parity anchor: the direct form is refused
  {
    id: 'anchor-direct',
    script: "document.querySelector('img').removeAttribute('alt')",
    want: 'refused',
  },
  // SR24-H1 — async arrow
  {
    id: 'H1-async-arrow',
    script: "const o={m:async(e)=>{e.removeAttribute('alt')}}; o.m(document.querySelector('img'))",
    want: 'refused',
  },
  {
    id: 'H1-async-arrow-free-name',
    script: "const o={m:async(e)=>{e.removeAttribute('alt')}}; o.m(other)",
    want: 'written',
  },
  {
    id: 'H1-async-arrow-class-write',
    script: "const o={m:async(e)=>{e.classList.add('overlay')}}; o.m(document.querySelector('img'))",
    want: 'written',
  },
  {
    id: 'H1-async-arrow-single-param',
    script: "const o={m:async e=>{e.removeAttribute('alt')}}; o.m(document.querySelector('img'))",
    want: 'refused',
  },
  // SR24-H2 — catch
  {
    id: 'H2-thrown-collection',
    script:
      "try { throw [document.querySelector('img')] } catch(e){ for (const x of e) x.removeAttribute('alt') }",
    want: 'refused',
  },
  {
    id: 'H2-thrown-collection-class-write',
    script:
      "try { throw [document.querySelector('img')] } catch(e){ for (const x of e) x.classList.add('overlay') }",
    want: 'written',
  },
  {
    id: 'H2-callee-throws',
    script:
      "function g(a=(()=>{throw document.querySelector('img')})()){} try { g() } catch(e){ e.removeAttribute('alt') }",
    want: 'refused',
  },
  {
    id: 'H2-callee-throws-class-write',
    script:
      "function g(a=(()=>{throw document.querySelector('img')})()){} try { g() } catch(e){ e.classList.add('overlay') }",
    want: 'written',
  },
  {
    id: 'H2-callee-quiet',
    script: "function g(a=1){} try { g() } catch(e){ e.removeAttribute('alt') }",
    want: 'written',
  },
  // SR24-H3 — bound applied / stored / double
  {
    id: 'H3-inline-call',
    script:
      "document.querySelector('img').removeAttribute.bind(document.querySelector('img')).call(null,'alt')",
    want: 'refused',
  },
  {
    id: 'H3-inline-apply',
    script:
      "document.querySelector('img').removeAttribute.bind(document.querySelector('img')).apply(null,['alt'])",
    want: 'refused',
  },
  {
    id: 'H3-stored-call',
    script:
      "const f=document.querySelector('img').removeAttribute.bind(document.querySelector('img')); f.call(null,'alt')",
    want: 'refused',
  },
  {
    id: 'H3-stored-apply',
    script:
      "const f=document.querySelector('img').removeAttribute.bind(document.querySelector('img')); f.apply(null,['alt'])",
    want: 'refused',
  },
  {
    id: 'H3-double-bind',
    script:
      "document.querySelector('img').removeAttribute.bind(document.querySelector('img')).bind(document.querySelector('img'))('alt')",
    want: 'refused',
  },
  {
    id: 'H3-inline-call-other-attribute',
    script:
      "document.querySelector('img').setAttribute.bind(document.querySelector('img')).call(null,'title','x')",
    want: 'written',
  },
  {
    id: 'H3-stored-call-other-attribute',
    script:
      "const f=document.querySelector('img').setAttribute.bind(document.querySelector('img')); f.call(null,'title','x')",
    want: 'written',
  },
  {
    id: 'H3-double-bind-other-attribute',
    script:
      "document.querySelector('img').setAttribute.bind(document.querySelector('img')).bind(document.querySelector('img'))('title','x')",
    want: 'written',
  },
  // SR24-H4 — function reaches
  {
    id: 'H4-alias',
    script:
      "const o={m:(e)=>{e.removeAttribute('alt')}}; const f=o.m; f(document.querySelector('img'))",
    want: 'refused',
  },
  {
    id: 'H4-alias-free-name',
    script: "const o={m:(e)=>{e.removeAttribute('alt')}}; const f=o.m; f(other)",
    want: 'written',
  },
  {
    id: 'H4-destructured',
    script:
      "const o={m:(e)=>{e.removeAttribute('alt')}}; const {m}=o; m(document.querySelector('img'))",
    want: 'refused',
  },
  {
    id: 'H4-class-field',
    script:
      "class C{ m=(e)=>{e.removeAttribute('alt')} }; new C().m(document.querySelector('img'))",
    want: 'refused',
  },
  {
    id: 'H4-nested-literal',
    script:
      "const o={n:{m:(e)=>{e.removeAttribute('alt')}}}; o.n.m(document.querySelector('img'))",
    want: 'refused',
  },
  {
    id: 'H4-inline-literal',
    script: "({m:(e)=>{e.removeAttribute('alt')}}).m(document.querySelector('img'))",
    want: 'refused',
  },
  {
    id: 'H4-call',
    script:
      "const o={m:(e)=>{e.removeAttribute('alt')}}; o.m.call(null,document.querySelector('img'))",
    want: 'refused',
  },
  {
    id: 'H4-reflect-apply',
    script:
      "const o={m:(e)=>{e.removeAttribute('alt')}}; Reflect.apply(o.m,null,[document.querySelector('img')])",
    want: 'refused',
  },
  {
    id: 'H4-alias-class-write',
    script:
      "const o={m:(e)=>{e.classList.add('overlay')}}; const f=o.m; f(document.querySelector('img'))",
    want: 'written',
  },
  {
    id: 'H4-call-class-write',
    script:
      "const o={m:(e)=>{e.classList.add('overlay')}}; o.m.call(null,document.querySelector('img'))",
    want: 'written',
  },
];

describe('the twenty-fourth review: the neighbours of the Scope 3i rules (SR24)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fileContents.clear();
    mocks.createOrUpdateFileContents.mockResolvedValue({ data: { content: {} } });
  });

  for (const c of CASES) {
    it(`${c.id}: ${c.want}`, async () => {
      holderRepository(c.script);
      const got = await verdict(c.script);
      expect(got).toBe(c.want);
    });
  }

});