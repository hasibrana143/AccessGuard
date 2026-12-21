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
  // SR25-H1 — an async arrow held by a name with no space after async
  {
    id: 'H1-async-no-space-const',
    script: "const f=async(e)=>{e.removeAttribute('alt')}; f(document.querySelector('img'))",
    want: 'refused',
  },
  {
    id: 'H1-async-no-space-let',
    script: "let f=async(e)=>{e.removeAttribute('alt')}; f(document.querySelector('img'))",
    want: 'refused',
  },
  {
    id: 'H1-async-no-space-free-name',
    script: "const f=async(e)=>{e.removeAttribute('alt')}; f(other)",
    want: 'written',
  },
  {
    id: 'H1-async-no-space-class-write',
    script: "const f=async(e)=>{e.classList.add('overlay')}; f(document.querySelector('img'))",
    want: 'written',
  },
  // SR25-H2 — a catch parameter when the callee is called reflectively or two calls deep
  {
    id: 'H2-callee-reflect',
    script:
      "function g(){ throw document.querySelector('img') } try { g.call(null) } catch(e){ e.removeAttribute('alt') }",
    want: 'refused',
  },
  {
    id: 'H2-callee-reflect-class-write',
    script:
      "function g(){ throw document.querySelector('img') } try { g.call(null) } catch(e){ e.classList.add('overlay') }",
    want: 'written',
  },
  {
    id: 'H2-deep-callee',
    script:
      "function inner(){ throw document.querySelector('img') } function outer(){ inner() } try { outer() } catch(e){ e.removeAttribute('alt') }",
    want: 'refused',
  },
  {
    id: 'H2-deep-callee-class-write',
    script:
      "function inner(){ throw document.querySelector('img') } function outer(){ inner() } try { outer() } catch(e){ e.classList.add('overlay') }",
    want: 'written',
  },
  // SR25-H3 — a bound method through Reflect.apply, a second alias, or a stored re-binding
  {
    id: 'H3-reflect-apply-bound',
    script:
      "Reflect.apply(document.querySelector('img').removeAttribute.bind(document.querySelector('img')),null,['alt'])",
    want: 'refused',
  },
  {
    id: 'H3-second-alias',
    script:
      "const f=document.querySelector('img').removeAttribute.bind(document.querySelector('img')); const g=f; g('alt')",
    want: 'refused',
  },
  {
    id: 'H3-stored-rebind',
    script:
      "const f=document.querySelector('img').removeAttribute.bind(document.querySelector('img')); f.bind(document.querySelector('img'))('alt')",
    want: 'refused',
  },
  {
    id: 'H3-second-alias-set-attribute',
    script:
      "const f=document.querySelector('img').setAttribute.bind(document.querySelector('img')); const g=f; g('title','x')",
    want: 'written',
  },
  {
    id: 'H3-stored-rebind-set-attribute',
    script:
      "const f=document.querySelector('img').setAttribute.bind(document.querySelector('img')); f.bind(document.querySelector('img'))('title','x')",
    want: 'written',
  },
  {
    id: 'H3-stored-rebind-simple-holder',
    script:
      "const img=document.querySelector('img'); const f=img.removeAttribute.bind(img); f.bind(img)('alt')",
    want: 'refused',
  },
  {
    id: 'H3-stored-rebind-simple-holder-set-attribute',
    script:
      "const img=document.querySelector('img'); const f=img.setAttribute.bind(img); f.bind(img)('title','x')",
    want: 'written',
  },
  {
    id: 'H3-reflect-apply-bound-other-attribute',
    script:
      "Reflect.apply(document.querySelector('img').setAttribute.bind(document.querySelector('img')),null,['title','x'])",
    want: 'written',
  },
  // SR25-H4 — a function reached through further forms
  {
    id: 'H4-rename-destructure',
    script:
      "const o={m:(e)=>{e.removeAttribute('alt')}}; const {m:f}=o; f(document.querySelector('img'))",
    want: 'refused',
  },
  {
    id: 'H4-array-destructure',
    script: "const a=[(e)=>{e.removeAttribute('alt')}]; const [f]=a; f(document.querySelector('img'))",
    want: 'refused',
  },
  {
    id: 'H4-instance-alias',
    script:
      "class C{ m(e){ e.removeAttribute('alt') } }; const c=new C(); const f=c.m; f(document.querySelector('img'))",
    want: 'refused',
  },
  {
    id: 'H4-instance-direct',
    script: "class C{ m(e){ e.removeAttribute('alt') } }; const c=new C(); c.m(document.querySelector('img'))",
    want: 'refused',
  },
  {
    id: 'H4-prototype-destructure',
    script: "class C{ m(e){ e.removeAttribute('alt') } }; const {m}=C.prototype; m(document.querySelector('img'))",
    want: 'refused',
  },
  {
    id: 'H4-member-assign',
    script: "const o={}; o.m=(e)=>{e.removeAttribute('alt')}; o.m(document.querySelector('img'))",
    want: 'refused',
  },
  {
    id: 'H4-comma-alias',
    script: "const o={m:(e)=>{e.removeAttribute('alt')}}; const f=(0,o.m); f(document.querySelector('img'))",
    want: 'refused',
  },
  {
    id: 'H4-rename-destructure-free-name',
    script: "const o={m:(e)=>{e.removeAttribute('alt')}}; const {m:f}=o; f(other)",
    want: 'written',
  },
  {
    id: 'H4-instance-alias-class-write',
    script:
      "class C{ m(e){ e.classList.add('overlay') } }; const c=new C(); const f=c.m; f(document.querySelector('img'))",
    want: 'written',
  },
];

describe('the twenty-fifth review: the neighbours of the Scope 3j rules (SR25)', () => {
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
