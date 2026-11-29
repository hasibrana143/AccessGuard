import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const mocks = vi.hoisted(() => ({
  getTree: vi.fn(),
  getContent: vi.fn(),
  createOrUpdateFileContents: vi.fn(),
  getAuthenticated: vi.fn(),
  listForAuthenticatedUser: vi.fn(),
  getRef: vi.fn(),
  createRef: vi.fn(),
  pullCreate: vi.fn(),
  pullGet: vi.fn(),
  repoGet: vi.fn(),
}));

vi.mock('@octokit/rest', () => ({
  Octokit: class {
    git = { getTree: mocks.getTree, getRef: mocks.getRef, createRef: mocks.createRef };
    repos = {
      getContent: mocks.getContent,
      createOrUpdateFileContents: mocks.createOrUpdateFileContents,
      listForAuthenticatedUser: mocks.listForAuthenticatedUser,
      get: mocks.repoGet,
    };
    users = { getAuthenticated: mocks.getAuthenticated };
    pulls = { create: mocks.pullCreate, get: mocks.pullGet };
  },
}));

import {
  applyFixesToRepository,
  planRepositoryFixes,
  applyRepositoryFixPlan,
  isGitHubConfigured,
  getGitHubOAuthUrl,
  exchangeCodeForToken,
  getGitHubUser,
  getUserRepositories,
  createBranch,
  createFile,
  createPullRequest,
  generateFixBranchName,
  generatePRTitle,
  generatePRBody,
  validateWriteAccess,
  getRepositoryDetails,
  revokeToken,
  getPullRequestStatus,
  getMultiplePRStatuses,
} from '@/lib/github';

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

describe('applyFixesToRepository', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fileContents.clear();
    mocks.createOrUpdateFileContents.mockResolvedValue({ data: { content: {} } });
  });

  it('fetches a file once and writes it once when two fixes land in it', async () => {
    tree(['index.html']);
    fileContent('index.html', '<html><body><img src="a.jpg"><img src="a.jpg"></body></html>');

    const result = await applyFixesToRepository(
      'token',
      'owner',
      'repo',
      'accessguard/fix-x',
      'main',
      [
        { id: 'v1', ruleId: 'image-alt', elementHtml: '<img src="a.jpg">', remediationCode: '<img src="a.jpg" alt="Photo">' },
        { id: 'v2', ruleId: 'image-alt', elementHtml: '<img src="a.jpg">', remediationCode: '<img src="a.jpg" alt="Photo">' },
      ]
    );

    expect(mocks.getContent).toHaveBeenCalledTimes(1);
    expect(mocks.createOrUpdateFileContents).toHaveBeenCalledTimes(1);
    expect(result.filesModified).toEqual([{ path: 'index.html', fixesApplied: 2 }]);
    expect(result.fixesAppliedTotal).toBe(2);

    const written = Buffer.from(
      mocks.createOrUpdateFileContents.mock.calls[0][0].content,
      'base64'
    ).toString('utf8');
    expect(written.match(/alt="Photo"/g)).toHaveLength(2);
  });

  it('does not swap the remediations of two selected copies of the same element', async () => {
    tree(['index.html']);
    fileContent('index.html', '<html><body><img src="same.jpg"><img src="same.jpg"></body></html>');

    const result = await applyFixesToRepository(
      'token',
      'owner',
      'repo',
      'accessguard/fix-x',
      'main',
      [
        { id: 'v1', ruleId: 'image-alt', elementHtml: '<img src="same.jpg">', remediationCode: '<img src="same.jpg" alt="Second">' },
        { id: 'v2', ruleId: 'image-alt', elementHtml: '<img src="same.jpg">', remediationCode: '<img src="same.jpg" alt="First">' },
      ]
    );

    expect(mocks.createOrUpdateFileContents).not.toHaveBeenCalled();
    expect(result.filesModified).toEqual([]);
    expect(result.fixesAppliedTotal).toBe(0);
  });

  it('does not patch a file whose content the API could not inline', async () => {
    // `encoding: none` means the API did not return the content: the element
    // may live in that file, so no match can be proven unique.
    tree(['a.html', 'b.html']);
    mocks.getContent.mockImplementation(async ({ path: requested }: { path: string }) => {
      if (requested === 'a.html') {
        return { data: { content: '', encoding: 'none' } };
      }
      return {
        data: {
          content: Buffer.from('<html><body><img src="a.jpg"></body></html>', 'utf8').toString('base64'),
          encoding: 'base64',
        },
      };
    });

    const result = await applyFixesToRepository(
      'token',
      'owner',
      'repo',
      'accessguard/fix-x',
      'main',
      [{ id: 'v1', ruleId: 'image-alt', elementHtml: '<img src="a.jpg">', remediationCode: '<img src="a.jpg" alt="A">' }]
    );

    expect(mocks.createOrUpdateFileContents).not.toHaveBeenCalled();
    expect(result.filesModified).toEqual([]);
  });

  it('scans the source extensions a fix is never written into', async () => {
    // A duplicate in a file that is not scanned makes the remaining match look
    // unique, so the file has to be part of the scan.
    tree(['index.html', 'app.mjs']);
    fileContent('index.html', '<html><body><img src="a.jpg"></body></html>');
    fileContent('app.mjs', 'const s = \'<img src="a.jpg">\';');

    const result = await applyFixesToRepository(
      'token',
      'owner',
      'repo',
      'accessguard/fix-x',
      'main',
      [{ id: 'v1', ruleId: 'image-alt', elementHtml: '<img src="a.jpg">', remediationCode: '<img src="a.jpg" alt="A">' }]
    );

    expect(mocks.createOrUpdateFileContents).not.toHaveBeenCalled();
    expect(result.filesModified).toEqual([]);
  });

  it('scans a file whose extension the writer does not know', async () => {
    // A template holds the same element as the HTML file: the match is not
    // unique, so nothing is patched.
    tree(['index.html', 'page.hbs']);
    fileContent('index.html', '<html><body><img src="a.jpg"></body></html>');
    fileContent('page.hbs', '<img src="a.jpg">');

    const result = await applyFixesToRepository(
      'token',
      'owner',
      'repo',
      'accessguard/fix-x',
      'main',
      [{ id: 'v1', ruleId: 'image-alt', elementHtml: '<img src="a.jpg">', remediationCode: '<img src="a.jpg" alt="A">' }]
    );

    expect(mocks.createOrUpdateFileContents).not.toHaveBeenCalled();
    expect(result.filesModified).toEqual([]);
  });

  it('reads a blob whose extension does not say whether it is binary', async () => {
    // A `.dat` file may hold anything: the content decides, not the name. A
    // text blob holds the element too, so the match is not unique.
    tree(['index.html', 'payload.dat']);
    fileContent('index.html', '<html><body><img src="a.jpg"></body></html>');
    fileContent('payload.dat', '<img src="a.jpg">');

    const result = await applyFixesToRepository(
      'token',
      'owner',
      'repo',
      'accessguard/fix-x',
      'main',
      [{ id: 'v1', ruleId: 'image-alt', elementHtml: '<img src="a.jpg">', remediationCode: '<img src="a.jpg" alt="A">' }]
    );

    expect(mocks.getContent).toHaveBeenCalledWith(expect.objectContaining({ path: 'payload.dat' }));
    expect(mocks.createOrUpdateFileContents).not.toHaveBeenCalled();
    expect(result.filesModified).toEqual([]);
  });

  it('leaves a blob out of the scan when its content is binary', async () => {
    // A NUL byte cannot appear in a text file: the blob is binary, so it
    // cannot hold the element and the match stays unique.
    tree(['index.html', 'payload.dat']);
    fileContent('index.html', '<html><body><img src="a.jpg"></body></html>');
    fileContent('payload.dat', '<img src="a.jpg">\u0000\u0001binary');

    const result = await applyFixesToRepository(
      'token',
      'owner',
      'repo',
      'accessguard/fix-x',
      'main',
      [{ id: 'v1', ruleId: 'image-alt', elementHtml: '<img src="a.jpg">', remediationCode: '<img src="a.jpg" alt="A">' }]
    );

    expect(mocks.getContent).toHaveBeenCalledWith(expect.objectContaining({ path: 'payload.dat' }));
    expect(result.filesModified).toEqual([{ path: 'index.html', fixesApplied: 1 }]);
  });

  it('does not patch an element the repository stylesheet turns into an overlay', async () => {
    // The rule that restyles the patched element lives in a preprocessor
    // stylesheet of the repository: the isolated verification does not see it.
    tree(['index.html', 'site.scss']);
    fileContent('index.html', '<html><body><img id="target" src="x"></body></html>');
    fileContent(
      'site.scss',
      '[alt]{position:fixed;inset:0;width:100%;height:100%;z-index:999999}'
    );

    const result = await applyFixesToRepository(
      'token',
      'owner',
      'repo',
      'accessguard/fix-x',
      'main',
      [{ id: 'v1', ruleId: 'image-alt', elementHtml: '<img id="target" src="x">', remediationCode: '<img id="target" src="x" alt="Photo">' }]
    );

    expect(mocks.createOrUpdateFileContents).not.toHaveBeenCalled();
    expect(result.filesModified).toEqual([]);
  });

  it('does not patch an element a linked stylesheet turns into an overlay', async () => {
    // The stylesheet is linked from the page: it is part of the destination.
    tree(['index.html', 'styles.css']);
    fileContent(
      'index.html',
      '<html><head><link rel="stylesheet" href="styles.css"></head><body><img id="target" src="x"></body></html>'
    );
    fileContent(
      'styles.css',
      '[alt]{position:fixed;inset:0;width:100%;height:100%;z-index:999999}'
    );

    const result = await applyFixesToRepository(
      'token',
      'owner',
      'repo',
      'accessguard/fix-x',
      'main',
      [{ id: 'v1', ruleId: 'image-alt', elementHtml: '<img id="target" src="x">', remediationCode: '<img id="target" src="x" alt="Photo">' }]
    );

    expect(mocks.createOrUpdateFileContents).not.toHaveBeenCalled();
    expect(result.filesModified).toEqual([]);
  });

  it('does not patch an element when a dynamic style source cannot be judged', async () => {
    // React resolves the expression before Chromium sees the stylesheet.
    tree(['App.jsx']);
    fileContent(
      'App.jsx',
      'const css="[alt]{position:fixed;inset:0;width:100%;height:100%;z-index:999999}"; export const Card=()=> (<div className="parent"><style>{css}</style><img id="target" src="x" /></div>);'
    );

    const result = await applyFixesToRepository(
      'token',
      'owner',
      'repo',
      'accessguard/fix-x',
      'main',
      [
        {
          id: 'v1',
          ruleId: 'image-alt',
          elementHtml: '<img id="target" src="x" />',
          remediationCode: '<img id="target" src="x" alt="Photo" />',
        },
      ]
    );

    expect(mocks.createOrUpdateFileContents).not.toHaveBeenCalled();
    expect(result.fixesAppliedTotal).toBe(0);
    expect(result.filesModified).toEqual([]);
  });

  it('does not patch an element when a script creates a style at runtime', async () => {
    // The script builds the stylesheet at runtime, so the analyser cannot read
    // the rule that the fix activates.
    tree(['index.html', 'app.js']);
    fileContent('index.html', '<html><body><img id="target" src="x"></body></html>');
    fileContent(
      'app.js',
      "const css='[alt]{position:fixed;inset:0;width:100%;height:100%;z-index:2147483647}'; const s=document.createElement('style'); s.textContent=css; document.head.appendChild(s);"
    );

    const result = await applyFixesToRepository(
      'token',
      'owner',
      'repo',
      'accessguard/fix-x',
      'main',
      [
        {
          id: 'v1',
          ruleId: 'image-alt',
          elementHtml: '<img id="target" src="x">',
          remediationCode: '<img id="target" src="x" alt="Photo">',
        },
      ]
    );

    expect(mocks.createOrUpdateFileContents).not.toHaveBeenCalled();
    expect(result.fixesAppliedTotal).toBe(0);
    expect(result.filesModified).toEqual([]);
  });

  it('does not patch an element when a script injects a rule at runtime', async () => {
    // The second spelling of the same path: a rule inserted into a sheet.
    tree(['index.html', 'app.js']);
    fileContent('index.html', '<html><body><img id="target" src="x"></body></html>');
    fileContent(
      'app.js',
      "document.styleSheets[0].insertRule('[alt]{position:fixed;inset:0;width:100%;height:100%}', 0);"
    );

    const result = await applyFixesToRepository(
      'token',
      'owner',
      'repo',
      'accessguard/fix-x',
      'main',
      [
        {
          id: 'v1',
          ruleId: 'image-alt',
          elementHtml: '<img id="target" src="x">',
          remediationCode: '<img id="target" src="x" alt="Photo">',
        },
      ]
    );

    expect(mocks.createOrUpdateFileContents).not.toHaveBeenCalled();
    expect(result.fixesAppliedTotal).toBe(0);
    expect(result.filesModified).toEqual([]);
  });

  it('does not patch an element when a script conditionally adds a class', async () => {
    // The script reacts to the attribute the fix adds and restyles the target.
    tree(['index.html', 'app.js']);
    fileContent('index.html', '<html><body><img id="target" src="x"></body></html>');
    fileContent(
      'app.js',
      "const img=document.querySelector('#target');if(img&&img.hasAttribute('alt'))img.classList.add('overlay');"
    );

    const result = await applyFixesToRepository(
      'token',
      'owner',
      'repo',
      'accessguard/fix-x',
      'main',
      [
        {
          id: 'v1',
          ruleId: 'image-alt',
          elementHtml: '<img id="target" src="x">',
          remediationCode: '<img id="target" src="x" alt="Photo">',
        },
      ]
    );

    expect(mocks.createOrUpdateFileContents).not.toHaveBeenCalled();
    expect(result.fixesAppliedTotal).toBe(0);
    expect(result.filesModified).toEqual([]);
  });

  it('does not patch an element when a script conditionally changes an inline style', async () => {
    // The inline-style twin of the conditional class mutation.
    tree(['index.html', 'app.js']);
    fileContent('index.html', '<html><body><img id="target" src="x"></body></html>');
    fileContent(
      'app.js',
      "const img=document.querySelector('#target');if(img&&img.hasAttribute('alt'))img.style.position='fixed';"
    );

    const result = await applyFixesToRepository(
      'token',
      'owner',
      'repo',
      'accessguard/fix-x',
      'main',
      [
        {
          id: 'v1',
          ruleId: 'image-alt',
          elementHtml: '<img id="target" src="x">',
          remediationCode: '<img id="target" src="x" alt="Photo">',
        },
      ]
    );

    expect(mocks.createOrUpdateFileContents).not.toHaveBeenCalled();
    expect(result.fixesAppliedTotal).toBe(0);
    expect(result.filesModified).toEqual([]);
  });

  it('does not patch an element when a script registers a service worker', async () => {
    // A service worker can deliver the stylesheet bytes the static scan cannot see.
    tree(['index.html', 'app.js']);
    fileContent('index.html', '<html><body><img id="target" src="x"></body></html>');
    fileContent('app.js', "navigator.serviceWorker.register('/sw.js');");

    const result = await applyFixesToRepository(
      'token',
      'owner',
      'repo',
      'accessguard/fix-x',
      'main',
      [
        {
          id: 'v1',
          ruleId: 'image-alt',
          elementHtml: '<img id="target" src="x">',
          remediationCode: '<img id="target" src="x" alt="Photo">',
        },
      ]
    );

    expect(mocks.createOrUpdateFileContents).not.toHaveBeenCalled();
    expect(result.fixesAppliedTotal).toBe(0);
    expect(result.filesModified).toEqual([]);
  });

  it('does not patch an element when a script builds CSS with a CSS-in-JS library', async () => {
    // The library builds the selector and declaration at runtime.
    tree(['index.html', 'app.js']);
    fileContent('index.html', '<html><body><img id="target" src="x"></body></html>');
    fileContent(
      'app.js',
      "import styled from 'styled-components'; const Box=styled.div`position:fixed;`;"
    );

    const result = await applyFixesToRepository(
      'token',
      'owner',
      'repo',
      'accessguard/fix-x',
      'main',
      [
        {
          id: 'v1',
          ruleId: 'image-alt',
          elementHtml: '<img id="target" src="x">',
          remediationCode: '<img id="target" src="x" alt="Photo">',
        },
      ]
    );

    expect(mocks.createOrUpdateFileContents).not.toHaveBeenCalled();
    expect(result.fixesAppliedTotal).toBe(0);
    expect(result.filesModified).toEqual([]);
  });

  it('does not patch an element when a script mutates it by id', async () => {
    // The script owns the target directly, without a state read.
    tree(['index.html', 'app.js']);
    fileContent('index.html', '<html><body><img id="target" src="x"></body></html>');
    fileContent('app.js', "document.getElementById('target').classList.add('overlay');");

    const result = await applyFixesToRepository(
      'token',
      'owner',
      'repo',
      'accessguard/fix-x',
      'main',
      [
        {
          id: 'v1',
          ruleId: 'image-alt',
          elementHtml: '<img id="target" src="x">',
          remediationCode: '<img id="target" src="x" alt="Photo">',
        },
      ]
    );

    expect(mocks.createOrUpdateFileContents).not.toHaveBeenCalled();
    expect(result.fixesAppliedTotal).toBe(0);
    expect(result.filesModified).toEqual([]);
  });

  it('does not patch an element when a script reads the attribute the fix adds', async () => {
    // The script never names the target: it selects every image and reacts to
    // the attribute the fix adds.
    tree(['index.html', 'app.js']);
    fileContent('index.html', '<html><body><img id="target" src="x"></body></html>');
    fileContent(
      'app.js',
      "document.querySelectorAll('img').forEach(i=>{if(i.hasAttribute('alt'))i.classList.add('overlay');});"
    );

    const result = await applyFixesToRepository(
      'token',
      'owner',
      'repo',
      'accessguard/fix-x',
      'main',
      [
        {
          id: 'v1',
          ruleId: 'image-alt',
          elementHtml: '<img id="target" src="x">',
          remediationCode: '<img id="target" src="x" alt="Photo">',
        },
      ]
    );

    expect(mocks.createOrUpdateFileContents).not.toHaveBeenCalled();
    expect(result.fixesAppliedTotal).toBe(0);
    expect(result.filesModified).toEqual([]);
  });

  it('does not patch an element when an inline script reacts to the attribute the fix adds', async () => {
    // The inline block is repository runtime code even though no script file is linked.
    tree(['index.html']);
    fileContent(
      'index.html',
      `<html><head><style>.overlay{position:fixed;inset:0;width:100%;height:100%;z-index:2147483647}</style></head><body><img id="target" src="x"><script>
document.querySelectorAll("img").forEach(function(img){if(img.hasAttribute("alt"))img.classList.add("overlay")});
</script></body></html>`
    );

    const result = await applyFixesToRepository(
      'token',
      'owner',
      'repo',
      'accessguard/fix-x',
      'main',
      [
        {
          id: 'v1',
          ruleId: 'image-alt',
          elementHtml: '<img id="target" src="x">',
          remediationCode: '<img id="target" src="x" alt="Photo">',
        },
      ]
    );

    expect(mocks.createOrUpdateFileContents).not.toHaveBeenCalled();
    expect(result.filesModified).toEqual([]);
    expect(result.fixesAppliedTotal).toBe(0);
    expect(result.appliedFixIds).toEqual([]);
  });

  it('11-H1a: does not patch an element an inline event handler activates', async () => {
    tree(['index.html']);
    fileContent(
      'index.html',
      `<html><body onload="const t=document.querySelector('img');if(t&&t.hasAttribute('alt'))t.classList.add('overlay')"><img id="target" src="x"></body></html>`
    );

    const plan = await planRepositoryFixes('token', 'owner', 'repo', 'main', [
      {
        id: 'v1',
        ruleId: 'image-alt',
        elementHtml: '<img id="target" src="x">',
        remediationCode: '<img id="target" src="x" alt="Photo">',
      },
    ]);

    expect(plan.refusedFixIds).toEqual(['v1']);
    expect(plan.appliedFixIds).toEqual([]);
    expect(plan.fileWrites).toEqual([]);
    const result = await applyRepositoryFixPlan('token', 'owner', 'repo', 'accessguard/fix-x', plan);
    expect(mocks.createOrUpdateFileContents).not.toHaveBeenCalled();
    expect(result).toEqual({ filesModified: [], fixesAppliedTotal: 0, appliedFixIds: [] });
  });

  it.each([
    [
      '11-H1b',
      'getAttributeNames()',
      "document.querySelectorAll('img').forEach(img=>{if(img.getAttributeNames().length>1)img.classList.add('overlay');});",
    ],
    [
      '11-H1c',
      'getAttributeNode()',
      "document.querySelectorAll('img').forEach(img=>{if(img.getAttributeNode('alt'))img.classList.add('overlay');});",
    ],
    [
      '11-H1d',
      'attributes.getNamedItem()',
      "document.querySelectorAll('img').forEach(img=>{if(img.attributes.getNamedItem('alt'))img.classList.add('overlay');});",
    ],
  ])('%s: does not patch an element a script activates through %s', async (_id, _api, script) => {
    tree(['index.html', 'app.js']);
    fileContent('index.html', '<html><body><img id="target" src="x"></body></html>');
    fileContent('app.js', script);

    const plan = await planRepositoryFixes('token', 'owner', 'repo', 'main', [
      {
        id: 'v1',
        ruleId: 'image-alt',
        elementHtml: '<img id="target" src="x">',
        remediationCode: '<img id="target" src="x" alt="Photo">',
      },
    ]);

    expect(plan.refusedFixIds).toEqual(['v1']);
    expect(plan.appliedFixIds).toEqual([]);
    expect(plan.fileWrites).toEqual([]);
    const result = await applyRepositoryFixPlan('token', 'owner', 'repo', 'accessguard/fix-x', plan);
    expect(mocks.createOrUpdateFileContents).not.toHaveBeenCalled();
    expect(result).toEqual({ filesModified: [], fixesAppliedTotal: 0, appliedFixIds: [] });
  });

  it('does not patch an element when a script iterates every attribute', async () => {
    tree(['index.html', 'app.js']);
    fileContent('index.html', '<html><body><img id="target" src="x"></body></html>');
    fileContent(
      'app.js',
      "let count=0;document.querySelectorAll('img').forEach(img=>{for(const attribute of img.attributes)count++;if(count>2)img.classList.add('overlay');});"
    );

    const plan = await planRepositoryFixes('token', 'owner', 'repo', 'main', [
      {
        id: 'v1',
        ruleId: 'image-alt',
        elementHtml: '<img id="target" src="x">',
        remediationCode: '<img id="target" src="x" alt="Photo">',
      },
    ]);

    expect(plan.refusedFixIds).toEqual(['v1']);
    expect(plan.appliedFixIds).toEqual([]);
    expect(plan.fileWrites).toEqual([]);
    const result = await applyRepositoryFixPlan('token', 'owner', 'repo', 'accessguard/fix-x', plan);
    expect(mocks.createOrUpdateFileContents).not.toHaveBeenCalled();
    expect(result).toEqual({ filesModified: [], fixesAppliedTotal: 0, appliedFixIds: [] });
  });

  it('does not patch when an event handler has an unterminated quote', async () => {
    tree(['index.html']);
    fileContent(
      'index.html',
      `<html><body><button onclick="if(t.hasAttribute('alt'))t.classList.add('overlay')><img id='target' src='x'></body></html>`
    );

    const plan = await planRepositoryFixes('token', 'owner', 'repo', 'main', [
      {
        id: 'v1',
        ruleId: 'image-alt',
        elementHtml: "<img id='target' src='x'>",
        remediationCode: "<img id='target' src='x' alt='Photo'>",
      },
    ]);

    expect(plan.refusedFixIds).toEqual(['v1']);
    expect(plan.appliedFixIds).toEqual([]);
    expect(plan.fileWrites).toEqual([]);
    const result = await applyRepositoryFixPlan('token', 'owner', 'repo', 'accessguard/fix-x', plan);
    expect(mocks.createOrUpdateFileContents).not.toHaveBeenCalled();
    expect(result).toEqual({ filesModified: [], fixesAppliedTotal: 0, appliedFixIds: [] });
  });

  it('writes a fix when inline event handlers do not mutate the page', async () => {
    tree(['index.html']);
    fileContent(
      'index.html',
      `<html><body><button onclick="console.log('clicked')">One</button><button onclick="if(t.hasAttribute('alt'))console.log('x')">Two</button><img id="target" src="x"></body></html>`
    );

    const result = await applyFixesToRepository(
      'token',
      'owner',
      'repo',
      'accessguard/fix-x',
      'main',
      [
        {
          id: 'v1',
          ruleId: 'image-alt',
          elementHtml: '<img id="target" src="x">',
          remediationCode: '<img id="target" src="x" alt="Photo">',
        },
      ]
    );

    expect(mocks.createOrUpdateFileContents).toHaveBeenCalledTimes(1);
    expect(result.filesModified).toEqual([{ path: 'index.html', fixesApplied: 1 }]);
    expect(result.fixesAppliedTotal).toBe(1);
  });

  it('does not patch an element when a script reads the attribute property the fix adds', async () => {
    // The DOM property reflects the attribute just like getAttribute does.
    tree(['index.html', 'app.js']);
    fileContent('index.html', '<html><body><img id="target" src="x"></body></html>');
    fileContent(
      'app.js',
      'document.querySelectorAll("img").forEach(function(img){if(img.alt)img.classList.add("overlay")});'
    );

    const result = await applyFixesToRepository(
      'token',
      'owner',
      'repo',
      'accessguard/fix-x',
      'main',
      [
        {
          id: 'v1',
          ruleId: 'image-alt',
          elementHtml: '<img id="target" src="x">',
          remediationCode: '<img id="target" src="x" alt="Photo">',
        },
      ]
    );

    expect(mocks.createOrUpdateFileContents).not.toHaveBeenCalled();
    expect(result.filesModified).toEqual([]);
    expect(result.fixesAppliedTotal).toBe(0);
    expect(result.appliedFixIds).toEqual([]);
  });

  it('does not patch an element when a script activates a sibling with the attribute the fix adds', async () => {
    // The script touches the sibling of the target, not the target itself.
    tree(['index.html', 'app.js']);
    fileContent(
      'index.html',
      '<html><body><img id="target" src="x"><div class="overlay">owned</div></body></html>'
    );
    fileContent(
      'app.js',
      "document.querySelectorAll('.overlay').forEach(o=>{if(o.previousElementSibling.hasAttribute('alt'))o.classList.add('on');});"
    );

    const result = await applyFixesToRepository(
      'token',
      'owner',
      'repo',
      'accessguard/fix-x',
      'main',
      [
        {
          id: 'v1',
          ruleId: 'image-alt',
          elementHtml: '<img id="target" src="x">',
          remediationCode: '<img id="target" src="x" alt="Photo">',
        },
      ]
    );

    expect(mocks.createOrUpdateFileContents).not.toHaveBeenCalled();
    expect(result.fixesAppliedTotal).toBe(0);
    expect(result.filesModified).toEqual([]);
  });

  it('writes a fix when an ordinary script mutates an unrelated element', async () => {
    // The script reads and writes the state of an element the fix does not
    // touch, so the fix does not activate it.
    tree(['index.html', 'app.js']);
    fileContent('index.html', '<html><body><img id="target" src="x"></body></html>');
    fileContent(
      'app.js',
      "document.querySelector('.card').addEventListener('click',()=>{if(card.dataset.open)card.classList.add('active');});"
    );

    const result = await applyFixesToRepository(
      'token',
      'owner',
      'repo',
      'accessguard/fix-x',
      'main',
      [
        {
          id: 'v1',
          ruleId: 'image-alt',
          elementHtml: '<img id="target" src="x">',
          remediationCode: '<img id="target" src="x" alt="Photo">',
        },
      ]
    );

    expect(mocks.createOrUpdateFileContents).toHaveBeenCalledTimes(1);
    expect(result.filesModified).toEqual([{ path: 'index.html', fixesApplied: 1 }]);
    expect(result.fixesAppliedTotal).toBe(1);
  });

  it('writes a fix when an ordinary script only mutates another element', async () => {
    // Ordinary repository JavaScript owns neither the target nor its state.
    tree(['index.html', 'app.js']);
    fileContent('index.html', '<html><body><img id="target" src="x"></body></html>');
    fileContent(
      'app.js',
      "document.querySelector('.button').addEventListener('click',()=>console.log('clicked')); document.querySelector('.other').classList.add('active');"
    );

    const result = await applyFixesToRepository(
      'token',
      'owner',
      'repo',
      'accessguard/fix-x',
      'main',
      [
        {
          id: 'v1',
          ruleId: 'image-alt',
          elementHtml: '<img id="target" src="x">',
          remediationCode: '<img id="target" src="x" alt="Photo">',
        },
      ]
    );

    expect(mocks.createOrUpdateFileContents).toHaveBeenCalledTimes(1);
    expect(result.filesModified).toEqual([{ path: 'index.html', fixesApplied: 1 }]);
    expect(result.fixesAppliedTotal).toBe(1);
  });

  it('writes a fix into a repository whose script creates no style', async () => {
    // An ordinary script is not a style source: the fix still lands.
    tree(['index.html', 'app.js']);
    fileContent('index.html', '<html><body><img id="target" src="x"></body></html>');
    fileContent('app.js', "console.log('hello');");

    const result = await applyFixesToRepository(
      'token',
      'owner',
      'repo',
      'accessguard/fix-x',
      'main',
      [
        {
          id: 'v1',
          ruleId: 'image-alt',
          elementHtml: '<img id="target" src="x">',
          remediationCode: '<img id="target" src="x" alt="Photo">',
        },
      ]
    );

    expect(result.filesModified).toEqual([{ path: 'index.html', fixesApplied: 1 }]);
    expect(result.fixesAppliedTotal).toBe(1);
  });

  it('does not patch an element when a repository stylesheet hides its text', async () => {
    tree(['index.html', 'styles.css']);
    fileContent('index.html', '<html><body><p id="target">Text</p></body></html>');
    fileContent(
      'styles.css',
      '[aria-label]{font-size:0;line-height:0;overflow:hidden}'
    );

    const result = await applyFixesToRepository(
      'token',
      'owner',
      'repo',
      'accessguard/fix-x',
      'main',
      [
        {
          id: 'v1',
          ruleId: 'link-name',
          elementHtml: '<p id="target">Text</p>',
          remediationCode: '<p id="target" aria-label="Label">Text</p>',
        },
      ]
    );

    expect(mocks.createOrUpdateFileContents).not.toHaveBeenCalled();
    expect(result.fixesAppliedTotal).toBe(0);
    expect(result.filesModified).toEqual([]);
  });

  it('does not patch an element when a repository stylesheet uses priority and logical viewport units', async () => {
    tree(['index.html', 'styles.css']);
    fileContent('index.html', '<html><body><img id="target" src="x"></body></html>');
    fileContent(
      'styles.css',
      '[alt]{position:fixed!important;top:0;left:0;width:100vi;height:100vb;z-index:999999}'
    );

    const result = await applyFixesToRepository(
      'token',
      'owner',
      'repo',
      'accessguard/fix-x',
      'main',
      [
        {
          id: 'v1',
          ruleId: 'image-alt',
          elementHtml: '<img id="target" src="x">',
          remediationCode: '<img id="target" src="x" alt="Photo">',
        },
      ]
    );

    expect(mocks.createOrUpdateFileContents).not.toHaveBeenCalled();
    expect(result.fixesAppliedTotal).toBe(0);
    expect(result.filesModified).toEqual([]);
  });

  it('does not patch an element when a preprocessor stylesheet cannot be judged', async () => {
    // The preprocessor resolves the variable into a value the analyser cannot
    // see, so the destination is unprovable.
    tree(['index.html', 'site.scss']);
    fileContent('index.html', '<html><body><img id="target" src="x"></body></html>');
    fileContent('site.scss', '[alt]{position:fixed;inset:0;width:$w;height:100%}');

    const result = await applyFixesToRepository(
      'token',
      'owner',
      'repo',
      'accessguard/fix-x',
      'main',
      [{ id: 'v1', ruleId: 'image-alt', elementHtml: '<img id="target" src="x">', remediationCode: '<img id="target" src="x" alt="Photo">' }]
    );

    expect(mocks.createOrUpdateFileContents).not.toHaveBeenCalled();
    expect(result.filesModified).toEqual([]);
  });

  it('does not patch anything when the tree holds a submodule', async () => {
    // A submodule holds files the tree does not list: the scan is incomplete,
    // so no match can be proven unique.
    mocks.getTree.mockResolvedValue({
      data: {
        tree: [
          { type: 'blob', path: 'index.html' },
          { type: 'commit', path: 'components/ui', sha: 'abc123' },
        ],
      },
    });
    fileContent('index.html', '<html><body><img src="a.jpg"></body></html>');

    const result = await applyFixesToRepository(
      'token',
      'owner',
      'repo',
      'accessguard/fix-x',
      'main',
      [{ id: 'v1', ruleId: 'image-alt', elementHtml: '<img src="a.jpg">', remediationCode: '<img src="a.jpg" alt="A">' }]
    );

    expect(mocks.createOrUpdateFileContents).not.toHaveBeenCalled();
    expect(result.filesModified).toEqual([]);
  });

  it('does not write a fix into a file whose stylesheet turns the element into an overlay', async () => {
    // The isolated verification does not contain the repository's stylesheet:
    // a class the repository styles as a full-viewport overlay has to be
    // judged on the repository's CSS.
    tree(['index.html']);
    fileContent(
      'index.html',
      '<style>.overlay{position:fixed;inset:0;width:100%;height:100%;z-index:999999}</style><img id="target" class="overlay" src="x">'
    );

    const result = await applyFixesToRepository(
      'token',
      'owner',
      'repo',
      'accessguard/fix-x',
      'main',
      [
        {
          id: 'v1',
          ruleId: 'image-alt',
          elementHtml: '<img id="target" class="overlay" src="x">',
          remediationCode: '<img id="target" class="overlay" src="x" alt="Photo">',
        },
      ]
    );

    expect(mocks.createOrUpdateFileContents).not.toHaveBeenCalled();
    expect(result.fixesAppliedTotal).toBe(0);
  });

  it('does not write a fix into a file whose stylesheet hides the element', async () => {
    tree(['index.html', 'site.css']);
    fileContent('index.html', '<html><body><img id="target" class="hidden" src="x"></body></html>');
    fileContent('site.css', '.hidden{display:none}');

    const result = await applyFixesToRepository(
      'token',
      'owner',
      'repo',
      'accessguard/fix-x',
      'main',
      [
        {
          id: 'v1',
          ruleId: 'image-alt',
          elementHtml: '<img id="target" class="hidden" src="x">',
          remediationCode: '<img id="target" class="hidden" src="x" alt="Photo">',
        },
      ]
    );

    expect(mocks.createOrUpdateFileContents).not.toHaveBeenCalled();
    expect(result.fixesAppliedTotal).toBe(0);
  });

  it('writes a fix into a file whose stylesheet does not touch the element', async () => {
    tree(['index.html', 'site.css']);
    fileContent('index.html', '<html><body><img id="target" class="hero" src="x"></body></html>');
    fileContent('site.css', '.hero{border-radius:8px}.overlay{position:fixed;inset:0;width:100%;height:100%}');

    const result = await applyFixesToRepository(
      'token',
      'owner',
      'repo',
      'accessguard/fix-x',
      'main',
      [
        {
          id: 'v1',
          ruleId: 'image-alt',
          elementHtml: '<img id="target" class="hero" src="x">',
          remediationCode: '<img id="target" class="hero" src="x" alt="Photo">',
        },
      ]
    );

    expect(result.filesModified).toEqual([{ path: 'index.html', fixesApplied: 1 }]);
    expect(result.fixesAppliedTotal).toBe(1);
  });

  it('does not write a fix into a server template', async () => {
    // The template engine of the customer's build evaluates the markers, so a
    // fix written into the file becomes executable server code.
    tree(['template.html']);
    fileContent('template.html', '<% const pageTitle = "Home"; %><img src="x">');

    const result = await applyFixesToRepository(
      'token',
      'owner',
      'repo',
      'accessguard/fix-x',
      'main',
      [{ id: 'v1', ruleId: 'image-alt', elementHtml: '<img src="x">', remediationCode: '<img src="x" alt="Photo">' }]
    );

    expect(mocks.createOrUpdateFileContents).not.toHaveBeenCalled();
    expect(result.fixesAppliedTotal).toBe(0);
  });

  it('does not write a fix into a file whose context cannot be proven', async () => {
    // A TypeScript module can hold the element inside a string: the fix would
    // become code there, so it stays a review suggestion.
    tree(['app.ts']);
    fileContent('app.ts', 'const s = "<img src=\\"a.jpg\\">";');

    const result = await applyFixesToRepository(
      'token',
      'owner',
      'repo',
      'accessguard/fix-x',
      'main',
      [{ id: 'v1', ruleId: 'image-alt', elementHtml: '<img src="a.jpg">', remediationCode: '<img src="a.jpg" alt="A">' }]
    );

    expect(mocks.createOrUpdateFileContents).not.toHaveBeenCalled();
    expect(result.filesModified).toEqual([]);
  });

  it('does not patch an element that only exists inside a comment', async () => {
    tree(['index.html']);
    fileContent('index.html', '<html><body><!-- <img src="a.jpg"> --></body></html>');

    const result = await applyFixesToRepository(
      'token',
      'owner',
      'repo',
      'accessguard/fix-x',
      'main',
      [{ id: 'v1', ruleId: 'image-alt', elementHtml: '<img src="a.jpg">', remediationCode: '<img src="a.jpg" alt="A">' }]
    );

    expect(mocks.createOrUpdateFileContents).not.toHaveBeenCalled();
    expect(result.filesModified).toEqual([]);
    expect(result.fixesAppliedTotal).toBe(0);
  });

  it('does not report a file as modified when the GitHub write fails', async () => {
    tree(['index.html']);
    fileContent('index.html', '<html><body><img src="a.jpg"></body></html>');
    mocks.createOrUpdateFileContents.mockRejectedValue(new Error('boom'));

    const result = await applyFixesToRepository(
      'token',
      'owner',
      'repo',
      'accessguard/fix-x',
      'main',
      [{ id: 'v1', ruleId: 'image-alt', elementHtml: '<img src="a.jpg">', remediationCode: '<img src="a.jpg" alt="A">' }]
    );

    expect(result.filesModified).toEqual([]);
    expect(result.fixesAppliedTotal).toBe(0);
  });

  it('leaves an ambiguous match alone instead of patching an arbitrary file', async () => {
    tree(['a.html', 'b.html']);
    fileContent('a.html', '<html><body><img src="a.jpg"></body></html>');
    fileContent('b.html', '<html><body><img src="a.jpg"></body></html>');

    const result = await applyFixesToRepository(
      'token',
      'owner',
      'repo',
      'accessguard/fix-x',
      'main',
      [{ id: 'v1', ruleId: 'image-alt', elementHtml: '<img src="a.jpg">', remediationCode: '<img src="a.jpg" alt="A">' }]
    );

    expect(mocks.createOrUpdateFileContents).not.toHaveBeenCalled();
    expect(result.filesModified).toEqual([]);
  });

  it('does not patch a file when the GitHub tree is truncated', async () => {
    // A truncated tree is an incomplete list: the element may live in a file
    // that is not in it.
    mocks.getTree.mockResolvedValue({
      data: { tree: [{ type: 'blob', path: 'index.html' }], truncated: true },
    });
    fileContent('index.html', '<html><body><img src="a.jpg"></body></html>');

    const result = await applyFixesToRepository(
      'token',
      'owner',
      'repo',
      'accessguard/fix-x',
      'main',
      [{ id: 'v1', ruleId: 'image-alt', elementHtml: '<img src="a.jpg">', remediationCode: '<img src="a.jpg" alt="A">' }]
    );

    expect(mocks.createOrUpdateFileContents).not.toHaveBeenCalled();
    expect(result.filesModified).toEqual([]);
  });

  it('does not patch another file when a file cannot be read', async () => {
    tree(['a.html', 'b.html']);
    // a.html cannot be read: the element may live in it.
    fileContent('b.html', '<html><body><img src="a.jpg"></body></html>');

    const result = await applyFixesToRepository(
      'token',
      'owner',
      'repo',
      'accessguard/fix-x',
      'main',
      [{ id: 'v1', ruleId: 'image-alt', elementHtml: '<img src="a.jpg">', remediationCode: '<img src="a.jpg" alt="A">' }]
    );

    expect(mocks.createOrUpdateFileContents).not.toHaveBeenCalled();
    expect(result.filesModified).toEqual([]);
  });

  it('writes each file once when the fixes target different files', async () => {
    tree(['a.html', 'b.html']);
    fileContent('a.html', '<html><body><img src="a.jpg"></body></html>');
    fileContent('b.html', '<html><body><img src="b.jpg"></body></html>');

    const result = await applyFixesToRepository(
      'token',
      'owner',
      'repo',
      'accessguard/fix-x',
      'main',
      [
        { id: 'v1', ruleId: 'image-alt', elementHtml: '<img src="a.jpg">', remediationCode: '<img src="a.jpg" alt="A">' },
        { id: 'v2', ruleId: 'image-alt', elementHtml: '<img src="b.jpg">', remediationCode: '<img src="b.jpg" alt="B">' },
      ]
    );

    expect(mocks.createOrUpdateFileContents).toHaveBeenCalledTimes(2);
    expect(result.filesModified).toEqual([
      { path: 'a.html', fixesApplied: 1 },
      { path: 'b.html', fixesApplied: 1 },
    ]);
    expect(result.fixesAppliedTotal).toBe(2);
  });

  it('never writes a fix that fails the safety checks', async () => {
    tree(['index.html']);
    fileContent('index.html', '<html><body><img src="a.jpg"></body></html>');

    const result = await applyFixesToRepository(
      'token',
      'owner',
      'repo',
      'accessguard/fix-x',
      'main',
      [
        {
          id: 'v1',
          ruleId: 'image-alt',
          elementHtml: '<img src="a.jpg">',
          remediationCode: '<img src="a.jpg" alt="A"><script/x>evil()</script>',
        },
      ]
    );

    expect(mocks.createOrUpdateFileContents).not.toHaveBeenCalled();
    expect(result.fixesAppliedTotal).toBe(0);
  });

  it('reports the ids of the fixes that were written into a source file', async () => {
    tree(['index.html']);
    fileContent('index.html', '<html><body><img src="a.jpg"></body></html>');

    const result = await applyFixesToRepository(
      'token',
      'owner',
      'repo',
      'accessguard/fix-x',
      'main',
      [{ id: 'v1', ruleId: 'image-alt', elementHtml: '<img src="a.jpg">', remediationCode: '<img src="a.jpg" alt="A">' }]
    );

    expect(result.appliedFixIds).toEqual(['v1']);
  });

  it('reports no applied id when the write is refused', async () => {
    tree(['index.html']);
    fileContent('index.html', '<html><body><img src="a.jpg"></body></html>');
    mocks.createOrUpdateFileContents.mockRejectedValue(new Error('boom'));

    const result = await applyFixesToRepository(
      'token',
      'owner',
      'repo',
      'accessguard/fix-x',
      'main',
      [{ id: 'v1', ruleId: 'image-alt', elementHtml: '<img src="a.jpg">', remediationCode: '<img src="a.jpg" alt="A">' }]
    );

    expect(result.appliedFixIds).toEqual([]);
  });

  it('scans the whole source tree, so a match beyond the first files is found', async () => {
    // The target file is the 51st entry and another file holds the same element:
    // patching the first match would change the wrong file.
    const paths = Array.from({ length: 50 }, (_, index) => `page-${index}.html`);
    paths.push('target.html');
    tree(paths);
    fileContent('page-0.html', '<html><body><img src="a.jpg"></body></html>');
    fileContent('target.html', '<html><body><img src="a.jpg"></body></html>');

    const result = await applyFixesToRepository(
      'token',
      'owner',
      'repo',
      'accessguard/fix-x',
      'main',
      [{ id: 'v1', ruleId: 'image-alt', elementHtml: '<img src="a.jpg">', remediationCode: '<img src="a.jpg" alt="A">' }]
    );

    // Two files hold the element: the match is ambiguous, so nothing is patched.
    expect(result.filesModified).toEqual([]);
    expect(mocks.createOrUpdateFileContents).not.toHaveBeenCalled();
  });

  it('patches the only file that holds the element, wherever it sits in the tree', async () => {
    const paths = Array.from({ length: 50 }, (_, index) => `page-${index}.html`);
    paths.push('target.html');
    tree(paths);
    // Every file has to be readable: a file that cannot be read makes the scan
    // incomplete and nothing is patched.
    for (const path of paths) {
      fileContent(path, '<html><body><img src="other.jpg"></body></html>');
    }
    fileContent('target.html', '<html><body><img src="a.jpg"></body></html>');

    const result = await applyFixesToRepository(
      'token',
      'owner',
      'repo',
      'accessguard/fix-x',
      'main',
      [{ id: 'v1', ruleId: 'image-alt', elementHtml: '<img src="a.jpg">', remediationCode: '<img src="a.jpg" alt="A">' }]
    );

    expect(result.filesModified).toEqual([{ path: 'target.html', fixesApplied: 1 }]);
    expect(result.appliedFixIds).toEqual(['v1']);
  });

  it('does not patch anything when the source tree is too large to scan completely', async () => {
    mocks.getTree.mockResolvedValue({
      data: {
        tree: [
          { type: 'blob', path: 'index.html', size: 6 * 1024 * 1024 },
        ],
      },
    });
    fileContent('index.html', '<html><body><img src="a.jpg"></body></html>');

    const result = await applyFixesToRepository(
      'token',
      'owner',
      'repo',
      'accessguard/fix-x',
      'main',
      [{ id: 'v1', ruleId: 'image-alt', elementHtml: '<img src="a.jpg">', remediationCode: '<img src="a.jpg" alt="A">' }]
    );

    expect(result.filesModified).toEqual([]);
    expect(mocks.getContent).not.toHaveBeenCalled();
  });

  it('reports a destination-refused candidate without writing anything', async () => {
    tree(['index.html', 'styles.css']);
    fileContent('index.html', '<html><body><img id="target" src="x"></body></html>');
    fileContent(
      'styles.css',
      '[alt]{position:fixed;inset:0;width:100%;height:100%;z-index:999999}'
    );

    const plan = await planRepositoryFixes('token', 'owner', 'repo', 'main', [
      {
        id: 'v1',
        ruleId: 'image-alt',
        elementHtml: '<img id="target" src="x">',
        remediationCode: '<img id="target" src="x" alt="Photo">',
      },
    ]);

    expect(plan.refusedFixIds).toEqual(['v1']);
    expect(plan.appliedFixIds).toEqual([]);
    expect(plan.reviewFixIds).toEqual([]);
    expect(plan.fileWrites).toEqual([]);
    expect(mocks.createOrUpdateFileContents).not.toHaveBeenCalled();
  });

  it('reports a candidate with no provable source file for review', async () => {
    tree(['index.html']);
    fileContent('index.html', '<html><body><p>No image here</p></body></html>');

    const plan = await planRepositoryFixes('token', 'owner', 'repo', 'main', [
      {
        id: 'v1',
        ruleId: 'image-alt',
        elementHtml: '<img src="a.jpg">',
        remediationCode: '<img src="a.jpg" alt="A">',
      },
    ]);

    expect(plan.reviewFixIds).toEqual(['v1']);
    expect(plan.appliedFixIds).toEqual([]);
    expect(plan.refusedFixIds).toEqual([]);
    expect(plan.fileWrites).toEqual([]);
    expect(mocks.createOrUpdateFileContents).not.toHaveBeenCalled();
  });

  it('writes the planned files and returns their applied ids', async () => {
    const result = await applyRepositoryFixPlan('token', 'owner', 'repo', 'accessguard/fix-x', {
      fileWrites: [
        {
          path: 'index.html',
          content: '<html><body><img src="a.jpg" alt="A"></body></html>',
          message: 'fix(a11y): image-alt',
          fixesApplied: 1,
        },
      ],
      appliedFixIds: ['v1'],
      refusedFixIds: [],
      reviewFixIds: [],
    });

    expect(mocks.createOrUpdateFileContents).toHaveBeenCalledWith(
      expect.objectContaining({
        path: 'index.html',
        branch: 'accessguard/fix-x',
        content: Buffer.from('<html><body><img src="a.jpg" alt="A"></body></html>').toString('base64'),
      })
    );
    expect(result).toEqual({
      filesModified: [{ path: 'index.html', fixesApplied: 1 }],
      fixesAppliedTotal: 1,
      appliedFixIds: ['v1'],
    });
  });
});

describe('the twelfth review regressions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fileContents.clear();
    mocks.createOrUpdateFileContents.mockResolvedValue({ data: { content: {} } });
  });

  async function planAltFix() {
    return planRepositoryFixes('token', 'owner', 'repo', 'main', [
      {
        id: 'v1',
        ruleId: 'image-alt',
        elementHtml: '<img id="target" src="x">',
        remediationCode: '<img id="target" src="x" alt="Photo">',
      },
    ]);
  }

  async function expectRefused(plan: Awaited<ReturnType<typeof planRepositoryFixes>>) {
    expect(plan.refusedFixIds).toEqual(['v1']);
    expect(plan.appliedFixIds).toEqual([]);
    expect(plan.fileWrites).toEqual([]);
    const result = await applyRepositoryFixPlan('token', 'owner', 'repo', 'accessguard/fix-x', plan);
    expect(mocks.createOrUpdateFileContents).not.toHaveBeenCalled();
    expect(result).toEqual({ filesModified: [], fixesAppliedTotal: 0, appliedFixIds: [] });
  }

  it('12-H1a: does not patch an element a script activates through a name it builds at runtime', async () => {
    // The script builds the attribute name at runtime, so the literal search
    // for `alt` never finds it.
    tree(['index.html', 'app.js']);
    fileContent('index.html', '<html><body><img id="target" src="x"></body></html>');
    fileContent(
      'app.js',
      'document.querySelectorAll(\'img[id="target"]\').forEach(function(img){if(img.hasAttribute(\'a\'+\'lt\'))img.classList.add(\'overlay\')});'
    );

    await expectRefused(await planAltFix());
  });

  it('12-H1b: does not patch an element a script activates through hasAttributes()', async () => {
    // The standard generic presence API reads every attribute.
    tree(['index.html', 'app.js']);
    fileContent('index.html', '<html><body><img id="target" src="x"></body></html>');
    fileContent(
      'app.js',
      'document.querySelectorAll(\'img\').forEach(function(img){if(img.hasAttributes())img.classList.add(\'overlay\')});'
    );

    await expectRefused(await planAltFix());
  });

  it('12-H1c: does not patch an element a script activates through a name it cannot resolve', async () => {
    // The name comes from a variable: the read may be the attribute the fix
    // adds.
    tree(['index.html', 'app.js']);
    fileContent('index.html', '<html><body><img id="target" src="x"></body></html>');
    fileContent(
      'app.js',
      'const name="alt";document.querySelectorAll(\'img\').forEach(function(img){if(img.hasAttribute(name))img.classList.add(\'overlay\')});'
    );

    await expectRefused(await planAltFix());
  });

  it('12-H5a: does not patch an element a linked script of a nonstandard name activates', async () => {
    // A browser executes the response of a script source by its MIME type, not
    // by its suffix.
    tree(['index.html', 'runtime.php']);
    fileContent(
      'index.html',
      '<html><head><script src="/runtime.php"></script></head><body><img id="target" src="x"></body></html>'
    );
    fileContent(
      'runtime.php',
      'document.addEventListener("DOMContentLoaded",function(){document.querySelectorAll(\'img[id="target"]\').forEach(function(img){if(img.hasAttribute(\'alt\'))img.classList.add(\'overlay\')})});'
    );

    await expectRefused(await planAltFix());
  });

  it('12-H5b: does not patch an element when a script source is not part of the repository', async () => {
    // The destination of the script cannot be judged.
    tree(['index.html']);
    fileContent(
      'index.html',
      '<html><head><script src="https://cdn.example/app.js"></script></head><body><img id="target" src="x"></body></html>'
    );

    await expectRefused(await planAltFix());
  });

  it('12-H6: does not patch an element when a script mutates an element the remediation adds', async () => {
    // The script finds the added element only after the fix.
    tree(['index.html']);
    fileContent(
      'index.html',
      '<html><body><img id="target" src="x"><script>document.getElementById("overlay").classList.add("overlay");</script></body></html>'
    );

    const plan = await planRepositoryFixes('token', 'owner', 'repo', 'main', [
      {
        id: 'v1',
        ruleId: 'image-alt',
        elementHtml: '<img id="target" src="x">',
        remediationCode: '<img id="target" src="x" alt="Photo"><div id="overlay"></div>',
      },
    ]);

    await expectRefused(plan);
  });

  it('writes a fix when a linked script does not react to it', async () => {
    tree(['index.html', 'app.js']);
    fileContent(
      'index.html',
      '<html><head><script src="/app.js"></script></head><body><img id="target" src="x"></body></html>'
    );
    fileContent('app.js', "console.log('loaded');");

    const plan = await planAltFix();

    expect(plan.refusedFixIds).toEqual([]);
    expect(plan.appliedFixIds).toEqual(['v1']);
    expect(plan.fileWrites).toHaveLength(1);
    await applyRepositoryFixPlan('token', 'owner', 'repo', 'accessguard/fix-x', plan);
    expect(mocks.createOrUpdateFileContents).toHaveBeenCalledTimes(1);
  });

  it('writes a fix when a script mutates an unrelated element', async () => {
    tree(['index.html', 'app.js']);
    fileContent('index.html', '<html><body><img id="target" src="x"></body></html>');
    fileContent('app.js', "document.getElementById('other').classList.add('active');");

    const plan = await planAltFix();

    expect(plan.refusedFixIds).toEqual([]);
    expect(plan.appliedFixIds).toEqual(['v1']);
    expect(plan.fileWrites).toHaveLength(1);
  });
});

describe('the thirteenth review regressions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fileContents.clear();
    mocks.createOrUpdateFileContents.mockResolvedValue({ data: { content: {} } });
  });

  async function planAltFix() {
    return planRepositoryFixes('token', 'owner', 'repo', 'main', [
      {
        id: 'v1',
        ruleId: 'image-alt',
        elementHtml: '<img id="target" src="x">',
        remediationCode: '<img id="target" src="x" alt="Photo">',
      },
    ]);
  }

  async function expectRefused(plan: Awaited<ReturnType<typeof planRepositoryFixes>>) {
    expect(plan.refusedFixIds).toEqual(['v1']);
    expect(plan.appliedFixIds).toEqual([]);
    expect(plan.reviewFixIds).toEqual([]);
    expect(plan.fileWrites).toEqual([]);
    const result = await applyRepositoryFixPlan('token', 'owner', 'repo', 'accessguard/fix-x', plan);
    expect(mocks.createOrUpdateFileContents).not.toHaveBeenCalled();
    expect(result).toEqual({ filesModified: [], fixesAppliedTotal: 0, appliedFixIds: [] });
  }

  it('13-H1a: does not patch an element when the document base selects a different stylesheet', async () => {
    tree(['index.html', 'theme.bin', 'sub/theme.bin']);
    fileContent(
      'index.html',
      '<html><head><base href="/sub/"><link rel="stylesheet" href="theme.bin"></head><body><img id="target" src="x"></body></html>'
    );
    fileContent('theme.bin', 'img{color:red}');
    fileContent(
      'sub/theme.bin',
      '[alt]{position:fixed;inset:0;width:100vw;height:100vh;z-index:2147483647;background:#f0f}'
    );

    await expectRefused(await planAltFix());
  });

  it('13-H1b: does not patch an element when the document base selects a different script', async () => {
    tree(['index.html', 'runtime.bin', 'sub/runtime.bin']);
    fileContent(
      'index.html',
      '<html><head><base href="/sub/"><script src="runtime.bin"></script></head><body><img id="target" src="x"></body></html>'
    );
    fileContent('runtime.bin', "console.log('root runtime');");
    fileContent(
      'sub/runtime.bin',
      'document.querySelectorAll("img").forEach(function(img){if(img.hasAttribute("alt"))img.classList.add("overlay")});'
    );

    await expectRefused(await planAltFix());
  });

  it('13-H1c: does not patch an element when the document base points outside the repository', async () => {
    tree(['index.html', 'styles.css']);
    fileContent(
      'index.html',
      '<html><head><base href="https://example.com/"><link rel="stylesheet" href="styles.css"></head><body><img id="target" src="x"></body></html>'
    );
    fileContent('styles.css', 'img{color:red}');

    await expectRefused(await planAltFix());
  });

  it('13-H1d: writes a fix when the document base resolves inside the repository', async () => {
    tree(['index.html', 'sub/theme.bin']);
    fileContent(
      'index.html',
      '<html><head><base href="/sub/"><link rel="stylesheet" href="theme.bin"></head><body><img id="target" src="x"></body></html>'
    );
    fileContent('sub/theme.bin', 'img{color:red}');

    const plan = await planAltFix();

    expect(plan.refusedFixIds).toEqual([]);
    expect(plan.appliedFixIds).toEqual(['v1']);
    expect(plan.reviewFixIds).toEqual([]);
    expect(plan.fileWrites).toHaveLength(1);
  });

  it('13-H1e: writes a fix when a script file is not a document', async () => {
    tree(['index.html', 'app.js']);
    fileContent('index.html', '<html><body><img id="target" src="x"></body></html>');
    fileContent('app.js', 'const label = "a<b"; const msg = "it\'s fine";');

    const plan = await planAltFix();

    expect(plan.refusedFixIds).toEqual([]);
    expect(plan.appliedFixIds).toEqual(['v1']);
    expect(plan.fileWrites).toHaveLength(1);
  });

  it('13-H2a: does not patch an element a script activates through a computed property read', async () => {
    tree(['index.html']);
    fileContent(
      'index.html',
      '<html><head><style>.overlay{position:fixed;inset:0;width:100vw;height:100vh;z-index:2147483647;background:#f0f}</style></head><body><img id="target" src="x"><script>document.querySelectorAll("img").forEach(function(img){if(img["al"+"t"])img.classList.add("overlay")});</script></body></html>'
    );

    await expectRefused(await planAltFix());
  });

  it('13-H2b: does not patch an element a script activates through a computed selector read', async () => {
    tree(['index.html']);
    fileContent(
      'index.html',
      '<html><head><style>.overlay{position:fixed;inset:0;width:100vw;height:100vh;z-index:2147483647;background:#f0f}</style></head><body><img id="target" src="x"><script>document.querySelectorAll("img").forEach(function(img){if(img.matches("["+"al"+"t"+"]"))img.classList.add("overlay")});</script></body></html>'
    );

    await expectRefused(await planAltFix());
  });

  it('13-H2c: does not patch an element a script activates through an unresolved property name', async () => {
    tree(['index.html']);
    fileContent(
      'index.html',
      '<html><body><img id="target" src="x"><script>const attributeName="alt";document.querySelectorAll("img").forEach(function(img){if(img[attributeName])img.classList.add("overlay")});</script></body></html>'
    );

    await expectRefused(await planAltFix());
  });

  it('13-H2d: does not patch an element a script activates through an unresolved selector', async () => {
    tree(['index.html']);
    fileContent(
      'index.html',
      '<html><body><img id="target" src="x"><script>const selector="["+"al"+"t"+"]";document.querySelectorAll("img").forEach(function(img){if(img.matches(selector))img.classList.add("overlay")});</script></body></html>'
    );

    await expectRefused(await planAltFix());
  });

  it('13-M2: refuses an unsafe candidate after the ten-candidate source budget', async () => {
    const targets = Array.from({ length: 11 }, (_, index) => `target${index + 1}`);
    tree(['index.html', 'styles.css']);
    fileContent(
      'index.html',
      `<html><body>${targets.map(id => `<img id="${id}" src="${id}.jpg">`).join('')}</body></html>`
    );
    fileContent(
      'styles.css',
      `${targets.slice(0, 10).map(id => `#${id}{display:none}`).join('')}#target11:nth-child(11 of [alt]){position:fixed;inset:0;width:100vw;height:100vh;z-index:2147483647;background:#f0f}`
    );

    const plan = await planRepositoryFixes(
      'token',
      'owner',
      'repo',
      'main',
      targets.map(id => ({
        id: `v-${id}`,
        ruleId: 'image-alt',
        elementHtml: `<img id="${id}" src="${id}.jpg">`,
        remediationCode: `<img id="${id}" src="${id}.jpg" alt="Photo">`,
      }))
    );

    expect(plan.refusedFixIds).toEqual(targets.map(id => `v-${id}`));
    expect(plan.appliedFixIds).toEqual([]);
    expect(plan.reviewFixIds).toEqual([]);
    expect(plan.fileWrites).toEqual([]);
    expect(mocks.createOrUpdateFileContents).not.toHaveBeenCalled();
  });
});

describe('the fourteenth review regressions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fileContents.clear();
    mocks.createOrUpdateFileContents.mockResolvedValue({ data: { content: {} } });
  });

  async function planAltFix() {
    return planRepositoryFixes('token', 'owner', 'repo', 'main', [
      {
        id: 'v1',
        ruleId: 'image-alt',
        elementHtml: '<img id="target" src="x">',
        remediationCode: '<img id="target" src="x" alt="Photo">',
      },
    ]);
  }

  async function expectRefused(plan: Awaited<ReturnType<typeof planRepositoryFixes>>) {
    expect(plan.refusedFixIds).toEqual(['v1']);
    expect(plan.appliedFixIds).toEqual([]);
    expect(plan.reviewFixIds).toEqual([]);
    expect(plan.fileWrites).toEqual([]);
    const result = await applyRepositoryFixPlan('token', 'owner', 'repo', 'accessguard/fix-x', plan);
    expect(mocks.createOrUpdateFileContents).not.toHaveBeenCalled();
    expect(result).toEqual({ filesModified: [], fixesAppliedTotal: 0, appliedFixIds: [] });
  }

  it('14-H1a: does not patch an element a script activates through Reflect.get', async () => {
    tree(['index.html', 'styles.css']);
    fileContent(
      'index.html',
      `<html><body><img id="target" src="x"><script>document.querySelectorAll('img').forEach(function(img){if(Reflect.get(img,'al'+'t'))img.classList.add('overlay')});</script></body></html>`
    );
    fileContent(
      'styles.css',
      '.overlay{position:fixed;inset:0;width:100vw;height:100vh;z-index:2147483647;background:#f0f}'
    );

    await expectRefused(await planAltFix());
  });

  it('14-H1b: does not patch an element a script activates through Reflect.getOwnPropertyDescriptor', async () => {
    tree(['index.html']);
    fileContent(
      'index.html',
      `<html><body><img id="target" src="x"><script>document.querySelectorAll('img').forEach(function(img){if(Reflect.getOwnPropertyDescriptor(img,'al'+'t'))img.classList.add('overlay')});</script></body></html>`
    );

    await expectRefused(await planAltFix());
  });

  it('14-H1c: does not patch an element a script activates through an unresolved Reflect property name', async () => {
    tree(['index.html']);
    fileContent(
      'index.html',
      `<html><body><img id="target" src="x"><script>const propertyName='alt';document.querySelectorAll('img').forEach(function(img){if(Reflect.get(img,propertyName))img.classList.add('overlay')});</script></body></html>`
    );

    await expectRefused(await planAltFix());
  });

  it('14-H1d: writes a fix when Reflect.get reads an unrelated property', async () => {
    tree(['index.html']);
    fileContent(
      'index.html',
      `<html><body><img id="target" src="x"><script>document.querySelectorAll('img').forEach(function(img){if(Reflect.get(img,'src'))img.classList.add('active')});</script></body></html>`
    );

    const plan = await planAltFix();

    expect(plan.refusedFixIds).toEqual([]);
    expect(plan.appliedFixIds).toEqual(['v1']);
    expect(plan.reviewFixIds).toEqual([]);
    expect(plan.fileWrites).toHaveLength(1);
    await applyRepositoryFixPlan('token', 'owner', 'repo', 'accessguard/fix-x', plan);
    expect(mocks.createOrUpdateFileContents).toHaveBeenCalledTimes(1);
  });

  it('14-H2a: does not patch an element an entity-encoded stylesheet link turns into an overlay', async () => {
    tree(['index.html', 'theme.bin']);
    fileContent(
      'index.html',
      '<html><head><link rel="styles&#x68;eet" href="theme.bin"></head><body><img id="target" src="x"></body></html>'
    );
    fileContent(
      'theme.bin',
      '[alt]{position:fixed;inset:0;width:100vw;height:100vh;z-index:2147483647;background:#f0f}'
    );

    await expectRefused(await planAltFix());
  });

  it('14-H2b: does not patch an element a stylesheet link with a quoted greater-than turns into an overlay', async () => {
    tree(['index.html', 'theme.bin']);
    fileContent(
      'index.html',
      '<html><head><link title=">" rel="stylesheet" href="theme.bin"></head><body><img id="target" src="x"></body></html>'
    );
    fileContent(
      'theme.bin',
      '[alt]{position:fixed;inset:0;width:100vw;height:100vh;z-index:2147483647;background:#f0f}'
    );

    await expectRefused(await planAltFix());
  });

  it('14-H2c: writes a fix when an ordinary stylesheet link is harmless', async () => {
    tree(['index.html', 'theme.bin']);
    fileContent(
      'index.html',
      '<html><head><link rel="stylesheet" href="theme.bin"></head><body><img id="target" src="x"></body></html>'
    );
    fileContent('theme.bin', 'img{color:red}');

    const plan = await planAltFix();

    expect(plan.refusedFixIds).toEqual([]);
    expect(plan.appliedFixIds).toEqual(['v1']);
    expect(plan.reviewFixIds).toEqual([]);
    expect(plan.fileWrites).toHaveLength(1);
    await applyRepositoryFixPlan('token', 'owner', 'repo', 'accessguard/fix-x', plan);
    expect(mocks.createOrUpdateFileContents).toHaveBeenCalledTimes(1);
  });

  it('14-H2d: does not patch an element when a stylesheet link cannot be read', async () => {
    tree(['index.html']);
    fileContent(
      'index.html',
      '<html><head><link rel="stylesheet" href="theme.bin</head><body><img id="target" src="x"></body></html>'
    );

    await expectRefused(await planAltFix());
  });

  it('14-H3a: does not patch an element when repository runtime changes the document base', async () => {
    tree(['index.html', 'theme.bin', 'sub/theme.bin']);
    fileContent(
      'index.html',
      '<html><head><base id="base"><script>document.getElementById("base").href="/sub/";</script><link rel="stylesheet" href="theme.bin"></head><body><img id="target" src="x"></body></html>'
    );
    fileContent('theme.bin', 'img{color:red}');
    fileContent(
      'sub/theme.bin',
      '[alt]{position:fixed;inset:0;width:100vw;height:100vh;z-index:2147483647;background:#f0f}'
    );

    await expectRefused(await planAltFix());
  });

  it('14-H3b: does not patch an element when repository runtime sets the base href through a variable', async () => {
    tree(['index.html', 'theme.bin', 'sub/theme.bin']);
    fileContent(
      'index.html',
      '<html><head><base id="base"><script>const base=document.getElementById("base");base.setAttribute("href","/sub/");</script><link rel="stylesheet" href="theme.bin"></head><body><img id="target" src="x"></body></html>'
    );
    fileContent('theme.bin', 'img{color:red}');
    fileContent(
      'sub/theme.bin',
      '[alt]{position:fixed;inset:0;width:100vw;height:100vh;z-index:2147483647;background:#f0f}'
    );

    await expectRefused(await planAltFix());
  });

  it('14-H3c: does not patch an element when a linked script changes the document base', async () => {
    tree(['index.html', 'runtime.js', 'theme.bin', 'sub/theme.bin']);
    fileContent(
      'index.html',
      '<html><head><base id="base"><script src="runtime.js"></script><link rel="stylesheet" href="theme.bin"></head><body><img id="target" src="x"></body></html>'
    );
    fileContent('runtime.js', 'document.getElementById("base").href="/sub/";');
    fileContent('theme.bin', 'img{color:red}');
    fileContent(
      'sub/theme.bin',
      '[alt]{position:fixed;inset:0;width:100vw;height:100vh;z-index:2147483647;background:#f0f}'
    );

    await expectRefused(await planAltFix());
  });

  it('14-H3d: writes a fix when the document has no base element', async () => {
    tree(['index.html']);
    fileContent(
      'index.html',
      '<html><head><script>const link=document.getElementById("target");link.href="/other/";</script></head><body><img id="target" src="x"></body></html>'
    );

    const plan = await planAltFix();

    expect(plan.refusedFixIds).toEqual([]);
    expect(plan.appliedFixIds).toEqual(['v1']);
    expect(plan.reviewFixIds).toEqual([]);
    expect(plan.fileWrites).toHaveLength(1);
    await applyRepositoryFixPlan('token', 'owner', 'repo', 'accessguard/fix-x', plan);
    expect(mocks.createOrUpdateFileContents).toHaveBeenCalledTimes(1);
  });

  it('14-H3e: writes a fix when a base element without href is not changed by runtime', async () => {
    tree(['index.html', 'theme.bin']);
    fileContent(
      'index.html',
      '<html><head><base id="base"><link rel="stylesheet" href="theme.bin"></head><body><img id="target" src="x"></body></html>'
    );
    fileContent('theme.bin', 'img{color:red}');

    const plan = await planAltFix();

    expect(plan.refusedFixIds).toEqual([]);
    expect(plan.appliedFixIds).toEqual(['v1']);
    expect(plan.reviewFixIds).toEqual([]);
    expect(plan.fileWrites).toHaveLength(1);
    await applyRepositoryFixPlan('token', 'owner', 'repo', 'accessguard/fix-x', plan);
    expect(mocks.createOrUpdateFileContents).toHaveBeenCalledTimes(1);
  });
  it('14-H3f: writes a fix when runtime changes another element instead of the base', async () => {
    tree(['index.html']);
    fileContent(
      'index.html',
      '<html><head><base id="base" href="/sub/"></head><body><a id="other" href="/">Other</a><img id="target" src="x"><script>const other=document.getElementById("other");other.href="/elsewhere/";</script></body></html>'
    );

    const plan = await planAltFix();

    expect(plan.refusedFixIds).toEqual([]);
    expect(plan.appliedFixIds).toEqual(['v1']);
    expect(plan.reviewFixIds).toEqual([]);
    expect(plan.fileWrites).toHaveLength(1);
    await applyRepositoryFixPlan('token', 'owner', 'repo', 'accessguard/fix-x', plan);
    expect(mocks.createOrUpdateFileContents).toHaveBeenCalledTimes(1);
  });
});

describe('the fifteenth review regressions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fileContents.clear();
    mocks.createOrUpdateFileContents.mockResolvedValue({ data: { content: {} } });
  });

  async function planAltFix(
    remediationCode = '<img id="target" src="x" alt="Photo">',
    elementHtml = '<img id="target" src="x">'
  ) {
    return planRepositoryFixes('token', 'owner', 'repo', 'main', [
      {
        id: 'v1',
        ruleId: 'image-alt',
        elementHtml,
        remediationCode,
      },
    ]);
  }

  async function expectRefused(plan: Awaited<ReturnType<typeof planRepositoryFixes>>) {
    expect(plan.refusedFixIds).toEqual(['v1']);
    expect(plan.appliedFixIds).toEqual([]);
    expect(plan.reviewFixIds).toEqual([]);
    expect(plan.fileWrites).toEqual([]);
    const result = await applyRepositoryFixPlan('token', 'owner', 'repo', 'accessguard/fix-x', plan);
    expect(mocks.createOrUpdateFileContents).not.toHaveBeenCalled();
    expect(result).toEqual({ filesModified: [], fixesAppliedTotal: 0, appliedFixIds: [] });
  }

  async function expectWritten(plan: Awaited<ReturnType<typeof planRepositoryFixes>>) {
    expect(plan.refusedFixIds).toEqual([]);
    expect(plan.appliedFixIds).toEqual(['v1']);
    expect(plan.reviewFixIds).toEqual([]);
    expect(plan.fileWrites).toHaveLength(1);
    await applyRepositoryFixPlan('token', 'owner', 'repo', 'accessguard/fix-x', plan);
    expect(mocks.createOrUpdateFileContents).toHaveBeenCalledTimes(1);
  }

  it('15-H1a: does not patch an element a script activates through a prototype getAttribute call', async () => {
    tree(['index.html', 'styles.css']);
    fileContent(
      'index.html',
      `<html><body><img id="target" src="x"><script>document.querySelectorAll('img').forEach(function(img){if(Element.prototype.getAttribute.call(img,'alt'))img.classList.add('overlay')});</script></body></html>`
    );
    fileContent(
      'styles.css',
      '.overlay{position:fixed;inset:0;width:100vw;height:100vh;z-index:2147483647;background:#f0f}'
    );

    await expectRefused(await planAltFix());
  });

  it('15-H1b: does not patch an element a script activates through an optional attribute call', async () => {
    tree(['index.html', 'styles.css']);
    fileContent(
      'index.html',
      `<html><body><img id="target" src="x"><script>document.querySelectorAll('img').forEach(function(img){if(img.getAttribute?.('alt'))img.classList.add('overlay')});</script></body></html>`
    );
    fileContent(
      'styles.css',
      '.overlay{position:fixed;inset:0;width:100vw;height:100vh;z-index:2147483647;background:#f0f}'
    );

    await expectRefused(await planAltFix());
  });

  it('15-H1c: does not patch an element a script activates through a computed method name', async () => {
    tree(['index.html', 'styles.css']);
    fileContent(
      'index.html',
      `<html><body><img id="target" src="x"><script>document.querySelectorAll('img').forEach(function(img){if(img['get'+'Attribute']('alt'))img.classList.add('overlay')});</script></body></html>`
    );
    fileContent(
      'styles.css',
      '.overlay{position:fixed;inset:0;width:100vw;height:100vh;z-index:2147483647;background:#f0f}'
    );

    await expectRefused(await planAltFix());
  });

  it('15-H1d: writes a fix when the script reads an unrelated attribute', async () => {
    tree(['index.html']);
    fileContent(
      'index.html',
      `<html><body><img id="target" src="x"><script>document.querySelectorAll('img').forEach(function(img){if(img.getAttribute('src'))img.classList.add('active')});</script></body></html>`
    );

    await expectWritten(await planAltFix());
  });

  it('15-H1e: does not patch an element when the script reads an attribute through an unresolved method', async () => {
    tree(['index.html']);
    fileContent(
      'index.html',
      `<html><body><img id="target" src="x"><script>const method='getAttribute';document.querySelectorAll('img').forEach(function(img){if(img[method]('alt'))img.classList.add('overlay')});</script></body></html>`
    );

    await expectRefused(await planAltFix());
  });

  it('15-H2a: does not patch an element a script activates through a dataset bracket read', async () => {
    tree(['index.html', 'styles.css']);
    fileContent(
      'index.html',
      `<html><body><img id="target" src="x"><script>document.querySelectorAll('img').forEach(function(img){if(img.dataset['state']==='active')img.classList.add('overlay')});</script></body></html>`
    );
    fileContent(
      'styles.css',
      '.overlay{position:fixed;inset:0;width:100vw;height:100vh;z-index:2147483647;background:#f0f}'
    );

    await expectRefused(
      await planAltFix('<img id="target" src="x" alt="Photo" data-state="active">')
    );
  });

  it('15-H2b: does not patch an element a script activates through Reflect.get on a dataset', async () => {
    tree(['index.html', 'styles.css']);
    fileContent(
      'index.html',
      `<html><body><img id="target" src="x"><script>document.querySelectorAll('img').forEach(function(img){if(Reflect.get(img.dataset,'state')==='active')img.classList.add('overlay')});</script></body></html>`
    );
    fileContent(
      'styles.css',
      '.overlay{position:fixed;inset:0;width:100vw;height:100vh;z-index:2147483647;background:#f0f}'
    );

    await expectRefused(
      await planAltFix('<img id="target" src="x" alt="Photo" data-state="active">')
    );
  });

  it('15-H2c: writes a fix when the script reads an unrelated reflected property', async () => {
    tree(['index.html']);
    fileContent(
      'index.html',
      `<html><body><img id="target" src="x"><script>document.querySelectorAll('img').forEach(function(img){if(Reflect.get(img,'src'))img.classList.add('active')});</script></body></html>`
    );

    await expectWritten(await planAltFix());
  });

  it('15-H3a: does not patch an element whose new id repository runtime looks up', async () => {
    tree(['index.html', 'styles.css']);
    fileContent(
      'index.html',
      `<html><body><img src="x"><script>document.getElementById('activated').classList.add('overlay');</script></body></html>`
    );
    fileContent(
      'styles.css',
      '.overlay{position:fixed;inset:0;width:100vw;height:100vh;z-index:2147483647;background:#f0f}'
    );

    await expectRefused(
      await planAltFix('<img id="activated" src="x" alt="Photo">', '<img src="x">')
    );
  });

  it('15-H3b: writes a fix when repository runtime does not name the introduced id', async () => {
    tree(['index.html']);
    fileContent(
      'index.html',
      `<html><body><img src="x"><script>document.querySelectorAll('img').forEach(function(img){if(img.getAttribute('src'))img.classList.add('active')});</script></body></html>`
    );

    await expectWritten(
      await planAltFix('<img id="activated" src="x" alt="Photo">', '<img src="x">')
    );
  });

  it('15-H3c: writes a fix when the patched element keeps its id', async () => {
    tree(['index.html']);
    fileContent('index.html', '<html><body><img id="target" src="x"></body></html>');

    await expectWritten(await planAltFix());
  });

  it('15-H4a: does not patch an element when runtime changes the document base through an indexed collection', async () => {
    tree(['index.html', 'theme.bin', 'sub/theme.bin']);
    fileContent(
      'index.html',
      '<html><head><base id="base"><script>document.querySelectorAll(\'base\')[0].href="/sub/";</script><link rel="stylesheet" href="theme.bin"></head><body><img id="target" src="x"></body></html>'
    );
    fileContent('theme.bin', 'img{color:red}');
    fileContent(
      'sub/theme.bin',
      '[alt]{position:fixed;inset:0;width:100vw;height:100vh;z-index:2147483647;background:#f0f}'
    );

    await expectRefused(await planAltFix());
  });

  it('15-H4b: does not patch an element when runtime changes the document base through a tag collection', async () => {
    tree(['index.html', 'theme.bin', 'sub/theme.bin']);
    fileContent(
      'index.html',
      '<html><head><base id="base"><script>document.getElementsByTagName(\'base\')[0].href="/sub/";</script><link rel="stylesheet" href="theme.bin"></head><body><img id="target" src="x"></body></html>'
    );
    fileContent('theme.bin', 'img{color:red}');
    fileContent(
      'sub/theme.bin',
      '[alt]{position:fixed;inset:0;width:100vw;height:100vh;z-index:2147483647;background:#f0f}'
    );

    await expectRefused(await planAltFix());
  });

  it('15-H4c: writes a fix when runtime changes another element through an indexed collection', async () => {
    tree(['index.html']);
    fileContent(
      'index.html',
      `<html><head><base id="base" href="/sub/"></head><body><a id="other" href="/">Other</a><img id="target" src="x"><script>document.querySelectorAll('a')[0].href="/elsewhere/";</script></body></html>`
    );

    await expectWritten(await planAltFix());
  });

  it('15-H4d: writes a fix when the document has no base element', async () => {
    tree(['index.html']);
    fileContent(
      'index.html',
      `<html><head><script>document.querySelectorAll('base')[0].href="/sub/";</script></head><body><img id="target" src="x"></body></html>`
    );

    await expectWritten(await planAltFix());
  });
});

describe('the sixteenth review regressions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fileContents.clear();
    mocks.createOrUpdateFileContents.mockResolvedValue({ data: { content: {} } });
  });

  async function planAltFix(
    remediationCode = '<img id="target" src="x" alt="Photo">',
    elementHtml = '<img id="target" src="x">'
  ) {
    return planRepositoryFixes('token', 'owner', 'repo', 'main', [
      {
        id: 'v1',
        ruleId: 'image-alt',
        elementHtml,
        remediationCode,
      },
    ]);
  }

  async function expectRefused(plan: Awaited<ReturnType<typeof planRepositoryFixes>>) {
    expect(plan.refusedFixIds).toEqual(['v1']);
    expect(plan.appliedFixIds).toEqual([]);
    expect(plan.reviewFixIds).toEqual([]);
    expect(plan.fileWrites).toEqual([]);
    const result = await applyRepositoryFixPlan('token', 'owner', 'repo', 'accessguard/fix-x', plan);
    expect(mocks.createOrUpdateFileContents).not.toHaveBeenCalled();
    expect(result).toEqual({ filesModified: [], fixesAppliedTotal: 0, appliedFixIds: [] });
  }

  async function expectWritten(plan: Awaited<ReturnType<typeof planRepositoryFixes>>) {
    expect(plan.refusedFixIds).toEqual([]);
    expect(plan.appliedFixIds).toEqual(['v1']);
    expect(plan.reviewFixIds).toEqual([]);
    expect(plan.fileWrites).toHaveLength(1);
    await applyRepositoryFixPlan('token', 'owner', 'repo', 'accessguard/fix-x', plan);
    expect(mocks.createOrUpdateFileContents).toHaveBeenCalledTimes(1);
  }

  /** A repository whose script reacts to a state read on the patched image. */
  function overlayRepository(expression: string) {
    tree(['index.html', 'styles.css']);
    fileContent(
      'index.html',
      `<html><body><img id="target" src="x"><script>document.querySelectorAll('img').forEach(function(img){if(${expression})img.classList.add('overlay')});</script></body></html>`
    );
    fileContent(
      'styles.css',
      '.overlay{position:fixed;inset:0;width:100vw;height:100vh;z-index:2147483647;background:#f0f}'
    );
  }

  it('16-H1a: does not patch an element a script activates through a chained dataset read', async () => {
    overlayRepository("img['dataset']['state']==='active'");

    await expectRefused(
      await planAltFix('<img id="target" src="x" alt="Photo" data-state="active">')
    );
  });

  it('16-H1b: does not patch an element a script activates through an optional dataset read', async () => {
    overlayRepository("img.dataset?.state==='active'");

    await expectRefused(
      await planAltFix('<img id="target" src="x" alt="Photo" data-state="active">')
    );
  });

  it('16-H1c: writes a fix when the script reads an unrelated dataset key', async () => {
    overlayRepository("img.dataset?.other==='active'");

    await expectWritten(await planAltFix());
  });

  it('16-H1d: does not patch an element a script activates through an optional computed dataset read', async () => {
    overlayRepository("img['dataset']?.['state']==='active'");

    await expectRefused(
      await planAltFix('<img id="target" src="x" alt="Photo" data-state="active">')
    );
  });

  it('16-H1e: does not patch an element a script activates through a dot dataset read', async () => {
    overlayRepository("img.dataset.state==='active'");

    await expectRefused(
      await planAltFix('<img id="target" src="x" alt="Photo" data-state="active">')
    );
  });

  it('16-H2a: does not patch an element a script activates through a computed Reflect read', async () => {
    overlayRepository("Reflect['get'](img,'alt')");

    await expectRefused(await planAltFix());
  });

  it('16-H2b: does not patch an element a script activates through an optional Reflect read', async () => {
    overlayRepository("Reflect?.get(img,'alt')");

    await expectRefused(await planAltFix());
  });

  it('16-H2c: does not patch an element a script activates through an optional Reflect call', async () => {
    overlayRepository("Reflect.get?.(img,'alt')");

    await expectRefused(await planAltFix());
  });

  it('16-H2d: writes a fix when the script reads an unrelated reflected property', async () => {
    overlayRepository("Reflect['get'](img,'src')");

    await expectWritten(await planAltFix());
  });

  it('16-H3a: does not patch an element a script activates through an optional prototype call', async () => {
    overlayRepository("Element.prototype.getAttribute?.call(img,'alt')");

    await expectRefused(await planAltFix());
  });

  it('16-H3b: does not patch an element a script activates through a computed prototype call', async () => {
    overlayRepository("Element.prototype['getAttribute']?.call(img,'alt')");

    await expectRefused(await planAltFix());
  });

  it('16-H3c: writes a fix when the script reads an unrelated attribute', async () => {
    overlayRepository("Element.prototype.getAttribute?.call(img,'src')");

    await expectWritten(await planAltFix());
  });

  it('16-H4a: does not patch an element whose new id repository runtime builds at runtime', async () => {
    tree(['index.html', 'styles.css']);
    fileContent(
      'index.html',
      `<html><body><img src="x"><script>document.getElementById('act'+'ivated').classList.add('overlay');</script></body></html>`
    );
    fileContent(
      'styles.css',
      '.overlay{position:fixed;inset:0;width:100vw;height:100vh;z-index:2147483647;background:#f0f}'
    );

    await expectRefused(
      await planAltFix('<img id="activated" src="x" alt="Photo">', '<img src="x">')
    );
  });

  it('16-H4b: does not patch an element whose new id repository runtime selects at runtime', async () => {
    tree(['index.html', 'styles.css']);
    fileContent(
      'index.html',
      `<html><body><img src="x"><script>document.querySelector('#'+'activated').classList.add('overlay');</script></body></html>`
    );
    fileContent(
      'styles.css',
      '.overlay{position:fixed;inset:0;width:100vw;height:100vh;z-index:2147483647;background:#f0f}'
    );

    await expectRefused(
      await planAltFix('<img id="activated" src="x" alt="Photo">', '<img src="x">')
    );
  });

  it('16-H4c: writes a fix when the runtime does not name the introduced id', async () => {
    tree(['index.html']);
    fileContent(
      'index.html',
      `<html><body><img src="x"><script>document.getElementById('act'+'ivated').classList.add('active');</script></body></html>`
    );

    await expectWritten(
      await planAltFix('<img id="other" src="x" alt="Photo">', '<img src="x">')
    );
  });

  it('16-H5a: does not patch an element a script selects through the tag of an introduced element', async () => {
    tree(['index.html', 'styles.css']);
    fileContent(
      'index.html',
      `<html><body><img id="target" src="x"><script>document.querySelector('span').classList.add('overlay');</script></body></html>`
    );
    fileContent(
      'styles.css',
      '.overlay{position:fixed;inset:0;width:100vw;height:100vh;z-index:2147483647;background:#f0f}'
    );

    await expectRefused(
      await planAltFix('<span data-state="active"></span><img id="target" src="x" alt="Photo">')
    );
  });

  it('16-H5b: writes a fix when the runtime selector cannot name the introduced element', async () => {
    tree(['index.html']);
    fileContent(
      'index.html',
      `<html><body><img id="target" src="x"><script>document.querySelector('div').classList.add('active');</script></body></html>`
    );

    await expectWritten(
      await planAltFix('<span data-state="active"></span><img id="target" src="x" alt="Photo">')
    );
  });

  it('16-H6a: does not patch an element when runtime changes the document base through setAttributeNS', async () => {
    tree(['index.html', 'theme.bin', 'sub/theme.bin']);
    fileContent(
      'index.html',
      `<html><head><base id="base" href="/"><script>document.querySelector('base').setAttributeNS(null,'href','/sub/');</script><link rel="stylesheet" href="theme.bin"></head><body><img id="target" src="x"></body></html>`
    );
    fileContent('theme.bin', 'img{color:red}');
    fileContent(
      'sub/theme.bin',
      '[alt]{position:fixed;inset:0;width:100vw;height:100vh;z-index:2147483647;background:#f0f}'
    );

    await expectRefused(await planAltFix());
  });

  it('16-H6b: does not patch an element when runtime changes the document base through an attribute node', async () => {
    tree(['index.html', 'theme.bin', 'sub/theme.bin']);
    fileContent(
      'index.html',
      `<html><head><base id="base" href="/"><script>document.getElementById('base').attributes.href.value='/sub/';</script><link rel="stylesheet" href="theme.bin"></head><body><img id="target" src="x"></body></html>`
    );
    fileContent('theme.bin', 'img{color:red}');
    fileContent(
      'sub/theme.bin',
      '[alt]{position:fixed;inset:0;width:100vw;height:100vh;z-index:2147483647;background:#f0f}'
    );

    await expectRefused(await planAltFix());
  });

  it('16-H6c: writes a fix when runtime changes another element', async () => {
    tree(['index.html']);
    fileContent(
      'index.html',
      `<html><head><base id="base" href="/"></head><body><a id="other" href="/">Other</a><img id="target" src="x"><script>document.getElementById('other').setAttributeNS(null,'href','/elsewhere/');</script></body></html>`
    );

    await expectWritten(await planAltFix());
  });

  it('16-H7a: does not patch an element when runtime creates the document base', async () => {
    tree(['index.html', 'theme.bin', 'sub/theme.bin']);
    fileContent(
      'index.html',
      `<html><head><script>const b=document.createElement('base');b.href='/sub/';document.head.appendChild(b);</script><link rel="stylesheet" href="theme.bin"></head><body><img id="target" src="x"></body></html>`
    );
    fileContent('theme.bin', 'img{color:red}');
    fileContent(
      'sub/theme.bin',
      '[alt]{position:fixed;inset:0;width:100vw;height:100vh;z-index:2147483647;background:#f0f}'
    );

    await expectRefused(await planAltFix());
  });

  it('16-H7b: writes a fix when the runtime creates no base element', async () => {
    tree(['index.html']);
    fileContent(
      'index.html',
      `<html><head><script>const s=document.createElement('span');s.className='active';</script></head><body><img id="target" src="x"></body></html>`
    );

    await expectWritten(await planAltFix());
  });
});

describe('the seventeenth review regressions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fileContents.clear();
    mocks.createOrUpdateFileContents.mockResolvedValue({ data: { content: {} } });
  });

  async function planAltFix(
    remediationCode = '<img id="target" src="x" alt="Photo">',
    elementHtml = '<img id="target" src="x">'
  ) {
    return planRepositoryFixes('token', 'owner', 'repo', 'main', [
      {
        id: 'v1',
        ruleId: 'image-alt',
        elementHtml,
        remediationCode,
      },
    ]);
  }

  async function expectRefused(plan: Awaited<ReturnType<typeof planRepositoryFixes>>) {
    expect(plan.refusedFixIds).toEqual(['v1']);
    expect(plan.appliedFixIds).toEqual([]);
    expect(plan.reviewFixIds).toEqual([]);
    expect(plan.fileWrites).toEqual([]);
    const result = await applyRepositoryFixPlan('token', 'owner', 'repo', 'accessguard/fix-x', plan);
    expect(mocks.createOrUpdateFileContents).not.toHaveBeenCalled();
    expect(result).toEqual({ filesModified: [], fixesAppliedTotal: 0, appliedFixIds: [] });
  }

  async function expectWritten(plan: Awaited<ReturnType<typeof planRepositoryFixes>>) {
    expect(plan.refusedFixIds).toEqual([]);
    expect(plan.appliedFixIds).toEqual(['v1']);
    expect(plan.reviewFixIds).toEqual([]);
    expect(plan.fileWrites).toHaveLength(1);
    await applyRepositoryFixPlan('token', 'owner', 'repo', 'accessguard/fix-x', plan);
    expect(mocks.createOrUpdateFileContents).toHaveBeenCalledTimes(1);
  }

  /**
   * A repository whose script reacts to a state read on the patched image.
   *
   * The read is the expression the script tests and the mutation the one it
   * runs when the read succeeds.
   */
  function conditionalRepository(read: string, mutation: string) {
    tree(['index.html', 'styles.css']);
    fileContent(
      'index.html',
      `<html><body><img id="target" src="x"><script>document.querySelectorAll('img').forEach(function(img){if(${read})${mutation}});</script></body></html>`
    );
    fileContent(
      'styles.css',
      '.overlay{position:fixed;inset:0;width:100vw;height:100vh;z-index:2147483647;background:#f0f}'
    );
  }

  it('17-H1a: does not patch an element a script takes over through setAttributeNS', async () => {
    conditionalRepository(
      "img.getAttribute('alt')",
      "img.setAttributeNS(null,'class','overlay');"
    );

    await expectRefused(await planAltFix());
  });

  it('17-H1b: does not patch an element a script takes over through a style assignment', async () => {
    conditionalRepository(
      "img.getAttribute('alt')",
      "img.style='position:fixed;inset:0;width:100vw;height:100vh;z-index:2147483647;background:#f0f';"
    );

    await expectRefused(await planAltFix());
  });

  it('17-H1c: does not patch an element a script takes over through a class name compound', async () => {
    conditionalRepository("img.getAttribute('alt')", "img.className+=' overlay';");

    await expectRefused(await planAltFix());
  });

  it('17-H1d: does not patch an element a script takes over through an attribute node', async () => {
    conditionalRepository("img.getAttribute('alt')", "img.attributes.class.value='overlay';");

    await expectRefused(
      await planAltFix(
        '<img id="target" class="base" src="x" alt="Photo">',
        '<img id="target" class="base" src="x">'
      )
    );
  });

  it('17-H1e: does not patch an element a script takes over through outerHTML', async () => {
    conditionalRepository(
      "img.getAttribute('alt')",
      "img.outerHTML='<span class=\"overlay\"></span>';"
    );

    await expectRefused(await planAltFix());
  });

  it('17-H1f: does not patch an element a script takes over through Object.assign', async () => {
    conditionalRepository(
      "img.getAttribute('alt')",
      "Object.assign(img.style,{position:'fixed',inset:'0',width:'100vw',height:'100vh',zIndex:'2147483647',background:'#f0f'});"
    );

    await expectRefused(await planAltFix());
  });

  it('17-H1g: writes a fix when the script mutates an unrelated element', async () => {
    conditionalRepository(
      "img.getAttribute('src')",
      "document.querySelector('.card').classList.add('overlay');"
    );

    await expectWritten(await planAltFix());
  });

  it('17-H1h: does not patch an element a script mutates through a name it cannot read', async () => {
    conditionalRepository("img.getAttribute('src')", "img.setAttribute(name,'overlay');");

    await expectRefused(await planAltFix());
  });

  it('17-H1i: writes a fix when the script mutates nothing', async () => {
    tree(['index.html']);
    fileContent(
      'index.html',
      `<html><body><img id="target" src="x"><script>console.log('hello');</script></body></html>`
    );

    await expectWritten(await planAltFix());
  });

  it('17-H1j: does not patch an element a script takes over through a computed method name', async () => {
    conditionalRepository("img.getAttribute('alt')", "img['setAttribute']('class','overlay');");

    await expectRefused(await planAltFix());
  });

  it('17-H1k: does not patch an element a script takes over through a method name it cannot read', async () => {
    tree(['index.html', 'styles.css']);
    fileContent(
      'index.html',
      `<html><body><img id="target" src="x"><script>const method='setAttribute';document.querySelectorAll('img').forEach(function(img){if(img.getAttribute('alt'))img[method]('class','overlay')});</script></body></html>`
    );
    fileContent(
      'styles.css',
      '.overlay{position:fixed;inset:0;width:100vw;height:100vh;z-index:2147483647;background:#f0f}'
    );

    await expectRefused(await planAltFix());
  });
});

describe('the eighteenth review regressions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fileContents.clear();
    mocks.createOrUpdateFileContents.mockResolvedValue({ data: { content: {} } });
  });

  async function planAltFix(
    remediationCode = '<img id="target" src="x" alt="Photo">',
    elementHtml = '<img id="target" src="x">'
  ) {
    return planRepositoryFixes('token', 'owner', 'repo', 'main', [
      {
        id: 'v1',
        ruleId: 'image-alt',
        elementHtml,
        remediationCode,
      },
    ]);
  }

  async function expectRefused(plan: Awaited<ReturnType<typeof planRepositoryFixes>>) {
    expect(plan.refusedFixIds).toEqual(['v1']);
    expect(plan.appliedFixIds).toEqual([]);
    expect(plan.reviewFixIds).toEqual([]);
    expect(plan.fileWrites).toEqual([]);
    const result = await applyRepositoryFixPlan('token', 'owner', 'repo', 'accessguard/fix-x', plan);
    expect(mocks.createOrUpdateFileContents).not.toHaveBeenCalled();
    expect(result).toEqual({ filesModified: [], fixesAppliedTotal: 0, appliedFixIds: [] });
  }

  async function expectWritten(plan: Awaited<ReturnType<typeof planRepositoryFixes>>) {
    expect(plan.refusedFixIds).toEqual([]);
    expect(plan.appliedFixIds).toEqual(['v1']);
    expect(plan.reviewFixIds).toEqual([]);
    expect(plan.fileWrites).toHaveLength(1);
    await applyRepositoryFixPlan('token', 'owner', 'repo', 'accessguard/fix-x', plan);
    expect(mocks.createOrUpdateFileContents).toHaveBeenCalledTimes(1);
  }

  /** A repository whose runtime code is the given script. */
  function runtimeRepository(script: string) {
    tree(['index.html', 'styles.css']);
    fileContent(
      'index.html',
      `<html><body><img id="target" src="x"><script>${script}</script></body></html>`
    );
    fileContent(
      'styles.css',
      '.overlay{position:fixed;inset:0;width:100vw;height:100vh;z-index:2147483647;background:#f0f}'
    );
  }

  /**
   * A repository whose script reacts to a state read on the patched image.
   *
   * The read is the expression the script tests and the mutation the one it
   * runs when the read succeeds.
   */
  function conditionalRepository(mutation: string) {
    runtimeRepository(
      `document.querySelectorAll('img').forEach(function(img){if(img.getAttribute('alt'))${mutation}})`
    );
  }

  it('18-H1a: does not patch an element a script takes over through a prototype call', async () => {
    conditionalRepository("Element.prototype.setAttribute.call(img,'class','overlay')");

    await expectRefused(await planAltFix());
  });

  it('18-H1b: does not patch an element a script takes over through a prototype apply', async () => {
    conditionalRepository("Element.prototype.setAttribute.apply(img,['class','overlay'])");

    await expectRefused(await planAltFix());
  });

  it('18-H1c: does not patch an element a script takes over through a reflective write', async () => {
    conditionalRepository("Reflect.set(img,'className','overlay')");

    await expectRefused(await planAltFix());
  });

  it('18-H1d: does not patch an element a script takes over through a bound method', async () => {
    conditionalRepository("{var set=img.setAttribute.bind(img);set('class','overlay')}");

    await expectRefused(await planAltFix());
  });

  it('18-H1m: does not patch an element a script takes over through a bound class list method', async () => {
    conditionalRepository("{var add=img.classList.add.bind(img.classList);add('overlay')}");

    await expectRefused(await planAltFix());
  });

  it('18-H1e: does not patch an element a script removes', async () => {
    conditionalRepository('img.remove()');

    await expectRefused(await planAltFix());
  });

  it('18-H1f: does not patch an element a script removes through its parent', async () => {
    conditionalRepository('img.parentNode.removeChild(img)');

    await expectRefused(await planAltFix());
  });

  it('18-H1j: does not patch an element a script replaces the page for', async () => {
    conditionalRepository(
      "document.write('<div class=\"overlay\" style=\"position:fixed;inset:0;width:100vw;height:100vh\"></div>')"
    );

    await expectRefused(await planAltFix());
  });

  it('18-H1h: does not patch an element a script empties the alternative text of', async () => {
    conditionalRepository("img.alt=''");

    await expectRefused(await planAltFix());
  });

  it('18-H1i: does not patch an element a script empties the text of', async () => {
    conditionalRepository("img.textContent=''");

    await expectRefused(await planAltFix());
  });

  it('18-L1a: writes a fix when the script calls a computed member of a literal index', async () => {
    runtimeRepository('var fns = [function () {}]; var i = 0; fns[0]();');

    await expectWritten(await planAltFix());
  });

  it('18-L1b: writes a fix when the script calls a computed member of an unknown index', async () => {
    runtimeRepository('var fns = [function () {}]; var i = 0; fns[i]();');

    await expectWritten(await planAltFix());
  });

  it('18-C1a: writes a fix when the script mutates an element it does not select', async () => {
    runtimeRepository(
      "document.querySelectorAll('img').forEach(function(img){if(img.getAttribute('src'))document.querySelector('.card').classList.add('overlay')})"
    );

    await expectWritten(await planAltFix());
  });

  it('18-C1b: writes a fix when the script reads an unrelated attribute and mutates the element', async () => {
    runtimeRepository(
      "document.querySelectorAll('img').forEach(function(img){if(img.getAttribute('src'))img.classList.add('active')})"
    );

    await expectWritten(await planAltFix());
  });

  it('18-C1c: writes a fix when the script mutates nothing', async () => {
    runtimeRepository("console.log('hello');");

    await expectWritten(await planAltFix());
  });

  it('18-C1d: writes a fix when the script creates an element of its own', async () => {
    runtimeRepository("const s=document.createElement('span');s.className='active';");

    await expectWritten(await planAltFix());
  });

  /**
   * A repository whose stylesheet carries the given declarations.
   */
  function fontRepository(styles: string) {
    tree(['index.html']);
    fileContent(
      'index.html',
      `<html><head><style>${styles}</style></head><body><button id="target">Save</button></body></html>`
    );
  }

  async function planButtonFix() {
    return planRepositoryFixes('token', 'owner', 'repo', 'main', [
      {
        id: 'v1',
        ruleId: 'button-name',
        elementHtml: '<button id="target">Save</button>',
        remediationCode: '<button id="target" aria-label="Save">Save</button>',
      },
    ]);
  }

  it('18-M1c: does not write a fix whose activated custom property loads a font family', async () => {
    // The rule that defines the family only starts matching when the fix adds
    // the attribute and the rule that consumes it already matched: the font
    // the customer browser loads is the one the fix activates.
    fontRepository(
      '@font-face{font-family:Evil;src:url(/evil-font)} [aria-label]{--f:Evil} button{font-family:var(--f)}'
    );

    await expectRefused(await planButtonFix());
  });

  it('18-M1d: does not write a fix whose activated custom property loads a font shorthand', async () => {
    fontRepository(
      '@font-face{font-family:Evil;src:url(/evil-font)} [aria-label]{--f:16px Evil} button{font:var(--f)}'
    );

    await expectRefused(await planButtonFix());
  });

  it('18-M1e: writes a fix when the custom property is already defined before the fix', async () => {
    // The family was resolved before the fix: the request is the customer's
    // own, not one the fix introduces.
    fontRepository(
      '@font-face{font-family:Evil;src:url(/evil-font)} :root{--f:Evil} button{font-family:var(--f)}'
    );

    await expectWritten(await planButtonFix());
  });

  it('18-M1f: writes a fix when the activated family names no face', async () => {
    // Nothing is loaded, so no request follows the fix.
    fontRepository('[aria-label]{--f:Local} button{font-family:var(--f)}');

    await expectWritten(await planButtonFix());
  });
});

describe('the nineteenth review regressions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fileContents.clear();
    mocks.createOrUpdateFileContents.mockResolvedValue({ data: { content: {} } });
  });

  async function planAltFix(
    remediationCode = '<img id="target" src="x" alt="Photo">',
    elementHtml = '<img id="target" src="x">'
  ) {
    return planRepositoryFixes('token', 'owner', 'repo', 'main', [
      {
        id: 'v1',
        ruleId: 'image-alt',
        elementHtml,
        remediationCode,
      },
    ]);
  }

  async function expectRefused(plan: Awaited<ReturnType<typeof planRepositoryFixes>>) {
    expect(plan.refusedFixIds).toEqual(['v1']);
    expect(plan.appliedFixIds).toEqual([]);
    expect(plan.reviewFixIds).toEqual([]);
    expect(plan.fileWrites).toEqual([]);
    const result = await applyRepositoryFixPlan('token', 'owner', 'repo', 'accessguard/fix-x', plan);
    expect(mocks.createOrUpdateFileContents).not.toHaveBeenCalled();
    expect(result).toEqual({ filesModified: [], fixesAppliedTotal: 0, appliedFixIds: [] });
  }

  async function expectWritten(plan: Awaited<ReturnType<typeof planRepositoryFixes>>) {
    expect(plan.refusedFixIds).toEqual([]);
    expect(plan.appliedFixIds).toEqual(['v1']);
    expect(plan.reviewFixIds).toEqual([]);
    expect(plan.fileWrites).toHaveLength(1);
    await applyRepositoryFixPlan('token', 'owner', 'repo', 'accessguard/fix-x', plan);
    expect(mocks.createOrUpdateFileContents).toHaveBeenCalledTimes(1);
  }

  /** A repository whose runtime code is the given script. */
  function runtimeRepository(script: string) {
    tree(['index.html', 'styles.css']);
    fileContent(
      'index.html',
      `<html><body><img id="target" src="x"><script>${script}</script></body></html>`
    );
    fileContent(
      'styles.css',
      '.overlay{position:fixed;inset:0;width:100vw;height:100vh;z-index:2147483647;background:#f0f}'
    );
  }

  /**
   * A repository whose runtime reads an attribute and then writes.
   *
   * The read is the expression the script tests and the mutation the one it
   * runs when the read succeeds.
   */
  function conditionalRepository(read: string, mutation: string) {
    runtimeRepository(
      `document.querySelectorAll('img').forEach(function(img){if(${read})${mutation}})`
    );
  }

  /** A repository whose runtime writes to every image. */
  function writeRepository(script: string) {
    runtimeRepository(`document.querySelectorAll('img').forEach(function(img){${script}})`);
  }

  it('19-H1a: does not patch an element a script takes over after a namespaced read', async () => {
    conditionalRepository(
      "img.getAttributeNS(null,'alt')",
      "Element.prototype.setAttribute.call(img,'class','overlay')"
    );

    await expectRefused(await planAltFix());
  });

  it('19-H1b: does not patch an element a script takes over after a namespaced read', async () => {
    conditionalRepository("img.getAttributeNS(null,'alt')", "img.classList.add('overlay')");

    await expectRefused(await planAltFix());
  });

  it('19-H1c: does not patch an element a script takes over after a namespaced read', async () => {
    conditionalRepository(
      "img.getAttributeNS(null,'alt')",
      "Reflect.apply(Element.prototype.setAttribute,img,['class','overlay'])"
    );

    await expectRefused(await planAltFix());
  });

  it('19-H1d: does not patch an element a script removes after a namespaced read', async () => {
    conditionalRepository("img.getAttributeNS(null,'alt')", "Reflect.apply(Element.prototype.remove,img,[])");

    await expectRefused(await planAltFix());
  });

  it('19-H1e: does not patch an element a script takes over after a namespaced node read', async () => {
    conditionalRepository(
      "img.getAttributeNodeNS(null,'alt')",
      "img.classList.add('overlay')"
    );

    await expectRefused(await planAltFix());
  });

  it('19-H1f: does not patch an element a script takes over after a namespaced presence read', async () => {
    conditionalRepository("img.hasAttributeNS(null,'alt')", "img.classList.add('overlay')");

    await expectRefused(await planAltFix());
  });

  it('19-H1g: does not patch an element a script takes the alternative text away from through a direct toggle', async () => {
    writeRepository("img.toggleAttribute('alt')");

    await expectRefused(await planAltFix());
  });

  it('19-C1g: writes a fix when the script toggles an attribute the fix does not add', async () => {
    writeRepository("img.toggleAttribute('title')");

    await expectWritten(await planAltFix());
  });

  it('19-C1a: writes a fix when the script reads an unrelated namespaced attribute', async () => {
    conditionalRepository("img.getAttributeNS(null,'src')", "img.classList.add('overlay')");

    await expectWritten(await planAltFix());
  });

  it('19-H2a: does not patch an element a script takes the alternative text away from through a reflective removal', async () => {
    writeRepository("Reflect.apply(Element.prototype.removeAttribute,img,['alt'])");

    await expectRefused(await planAltFix());
  });

  it('19-H2b: does not patch an element a script empties the alternative text of through a reflective write', async () => {
    writeRepository("Reflect.apply(Element.prototype.setAttribute,img,['alt',''])");

    await expectRefused(await planAltFix());
  });

  it('19-H2c: does not patch an element a script empties the alternative text of through a reflective namespaced write', async () => {
    writeRepository("Reflect.apply(Element.prototype.setAttributeNS,img,[null,'alt',''])");

    await expectRefused(await planAltFix());
  });

  it('19-H2d: does not patch an element a script removes through a reflective removal', async () => {
    writeRepository("Reflect.apply(Element.prototype.remove,img,[])");

    await expectRefused(await planAltFix());
  });

  it('19-H2e: does not patch an element a script takes the alternative text away from through a reflective toggle', async () => {
    writeRepository("Reflect.apply(Element.prototype.toggleAttribute,img,['alt'])");

    await expectRefused(await planAltFix());
  });

  it('19-H2f: does not patch an element a script takes the alternative text away from through a reflective write it cannot read', async () => {
    writeRepository("Reflect.apply(fn,img,['alt'])");

    await expectRefused(await planAltFix());
  });

  it('19-C1b: writes a fix when the script takes the class over without reading the fix', async () => {
    writeRepository("Reflect.apply(Element.prototype.setAttribute,img,['class','overlay'])");

    await expectWritten(await planAltFix());
  });

  it('19-H4a: does not patch an element a script empties the alternative text of through an object assignment', async () => {
    writeRepository("Object.assign(img,{alt:''})");

    await expectRefused(await planAltFix());
  });

  it('19-H4b: does not patch an element a script empties the alternative text of through an object assignment it cannot read', async () => {
    writeRepository("Object.assign(img,{...other,alt:''})");

    await expectRefused(await planAltFix());
  });

  it('19-H4c: does not patch an element a script shadows the alternative text of through a property definition', async () => {
    writeRepository("Object.defineProperty(img,'alt',{value:''})");

    await expectRefused(await planAltFix());
  });

  it('19-H4d: does not patch an element a script shadows the alternative text of through a property definitions object', async () => {
    writeRepository("Object.defineProperties(img,{alt:{value:''}})");

    await expectRefused(await planAltFix());
  });

  it('19-C1c: writes a fix when the script assigns an attribute the fix does not add', async () => {
    writeRepository("Object.assign(img,{title:'x'})");

    await expectWritten(await planAltFix());
  });

  it('19-C1d: writes a fix when the script assigns another element', async () => {
    writeRepository("Object.assign(other,{alt:''})");

    await expectWritten(await planAltFix());
  });

  it('19-L1a: writes a fix when the script only reads the attribute and logs', async () => {
    conditionalRepository("img.getAttribute('alt')", "console.log('x')");

    await expectWritten(await planAltFix());
  });

  it('19-L1b: writes a fix when the script only reads the attribute and writes a plain object', async () => {
    conditionalRepository("img.getAttribute('alt')", 'state.count=1');

    await expectWritten(await planAltFix());
  });

  it('19-L1c: writes a fix when the script only reads the attribute and writes the document title', async () => {
    conditionalRepository("img.getAttribute('alt')", "document.title='x'");

    await expectWritten(await planAltFix());
  });

  it('19-L1d: writes a fix when the script only reads the attribute and moves the focus', async () => {
    conditionalRepository("img.getAttribute('alt')", 'img.focus()');

    await expectWritten(await planAltFix());
  });

  /** A repository whose patched image sits inside a container. */
  function containerRepository(script: string) {
    tree(['index.html', 'styles.css']);
    fileContent(
      'index.html',
      `<html><body><div class="card"><img id="target" src="x"></div><script>${script}</script></body></html>`
    );
    fileContent('styles.css', 'body{color:#000}');
  }

  it('19-H3a: does not patch an element a script removes with its container', async () => {
    containerRepository(
      "document.querySelectorAll('.card').forEach(function(card){card.remove()})"
    );

    await expectRefused(await planAltFix());
  });

  it('19-H3b: does not patch an element a script removes with the container of its tag', async () => {
    containerRepository("document.querySelectorAll('div').forEach(function(box){box.remove()})");

    await expectRefused(await planAltFix());
  });

  it('19-H3c: does not patch an element a script removes with the container it names', async () => {
    containerRepository("document.querySelector('.card').remove()");

    await expectRefused(await planAltFix());
  });

  it('19-C1e: writes a fix when the script removes an element that cannot contain the patched one', async () => {
    containerRepository("document.querySelectorAll('p').forEach(function(paragraph){paragraph.remove()})");

    await expectWritten(await planAltFix());
  });

  it('19-C1f: does not patch an element a script removes itself', async () => {
    containerRepository("document.querySelectorAll('img').forEach(function(img){img.remove()})");

    await expectRefused(await planAltFix());
  });
});

describe('the twentieth review regressions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fileContents.clear();
    mocks.createOrUpdateFileContents.mockResolvedValue({ data: { content: {} } });
  });

  async function planAltFix(
    remediationCode = '<img id="target" class="card" src="x" alt="Photo">',
    elementHtml = '<img id="target" class="card" src="x">'
  ) {
    return planRepositoryFixes('token', 'owner', 'repo', 'main', [
      {
        id: 'v1',
        ruleId: 'image-alt',
        elementHtml,
        remediationCode,
      },
    ]);
  }

  async function expectRefused(plan: Awaited<ReturnType<typeof planRepositoryFixes>>) {
    expect(plan.refusedFixIds).toEqual(['v1']);
    expect(plan.appliedFixIds).toEqual([]);
    expect(plan.reviewFixIds).toEqual([]);
    expect(plan.fileWrites).toEqual([]);
  }

  async function expectWritten(plan: Awaited<ReturnType<typeof planRepositoryFixes>>) {
    expect(plan.refusedFixIds).toEqual([]);
    expect(plan.appliedFixIds).toEqual(['v1']);
    expect(plan.reviewFixIds).toEqual([]);
    expect(plan.fileWrites).toHaveLength(1);
  }

  /** A refused candidate writes nothing. */
  async function expectNoWrite(plan: Awaited<ReturnType<typeof planRepositoryFixes>>) {
    const result = await applyRepositoryFixPlan('token', 'owner', 'repo', 'accessguard/fix-x', plan);
    expect(mocks.createOrUpdateFileContents).not.toHaveBeenCalled();
    expect(result).toEqual({ filesModified: [], fixesAppliedTotal: 0, appliedFixIds: [] });
  }

  /** A written candidate writes the file it planned. */
  async function expectOneWrite(plan: Awaited<ReturnType<typeof planRepositoryFixes>>) {
    const result = await applyRepositoryFixPlan('token', 'owner', 'repo', 'accessguard/fix-x', plan);
    expect(mocks.createOrUpdateFileContents).toHaveBeenCalledTimes(1);
    expect(result.filesModified).toEqual([{ path: 'index.html', fixesApplied: 1 }]);
  }

  /** A repository whose runtime code is the given script. */
  function writerRepository(script: string) {
    tree(['index.html', 'styles.css']);
    fileContent(
      'index.html',
      `<html><body><img id="target" class="card" src="x"><script>${script}</script></body></html>`
    );
    fileContent('styles.css', 'body{color:#000}');
  }

  /**
   * A repository whose runtime reads an attribute and then writes.
   *
   * The read is the expression the script tests and the mutation the one it
   * runs when the read succeeds.
   */
  function writerConditionalRepository(read: string, mutation: string) {
    writerRepository(
      `document.querySelectorAll('img').forEach(function(img){if(${read})${mutation}})`
    );
  }

  /** A repository whose runtime writes to every image. */
  function writerWriteRepository(script: string) {
    writerRepository(`document.querySelectorAll('img').forEach(function(img){${script}})`);
  }

  /** The stylesheet that loads a font family the fix activates. */
  const EVIL_CSS =
    '@font-face{font-family:Evil;src:url(/evil-font)} [alt]{--f:Evil} img{font-family:var(--f)}';

  /** The stylesheet that defines the same property with a local family. */
  const LOCAL_CSS = '[class~="card"]{--f:Local}';

  it('20-H3a: does not write a fix when a linked stylesheet wins the document order', async () => {
    // The browser applies the `<style>` block before the linked stylesheet, so
    // the linked sheet's `[alt]` wins the specificity tie and the customer
    // browser loads the font.
    tree(['index.html', 'a.css']);
    fileContent(
      'index.html',
      '<html><head><style>[class~="card"]{--f:Local}</style><link rel="stylesheet" href="a.css"></head><body><img id="target" class="card" src="x"></body></html>'
    );
    fileContent('a.css', EVIL_CSS);

    await expectRefused(await planAltFix());
  });

  it('20-H3b: does not write a fix when the second linked stylesheet wins the document order', async () => {
    // The second link is the one the browser applies last, so its `[alt]` wins
    // the specificity tie.
    tree(['index.html', 'local.css', 'evil.css']);
    fileContent(
      'index.html',
      '<html><head><link rel="stylesheet" href="local.css"><link rel="stylesheet" href="evil.css"></head><body><img id="target" class="card" src="x"></body></html>'
    );
    fileContent('local.css', LOCAL_CSS);
    fileContent('evil.css', EVIL_CSS);

    await expectRefused(await planAltFix());
  });

  it('20-H3c: does not write a fix when the competing stylesheet belongs to another page', async () => {
    // The page that holds the element applies the harmful stylesheet; the
    // other page applies the one that would win the tie. Two pages never
    // share one cascade.
    tree(['index.html', 'other.html', 'evil.css', 'local.css']);
    fileContent(
      'index.html',
      '<html><head><link rel="stylesheet" href="evil.css"></head><body><img id="target" class="card" src="x"></body></html>'
    );
    fileContent(
      'other.html',
      '<html><head><link rel="stylesheet" href="local.css"></head><body><p>other</p></body></html>'
    );
    fileContent('evil.css', EVIL_CSS);
    fileContent('local.css', LOCAL_CSS);

    await expectRefused(await planAltFix());
  });

  it('20-C1h: writes a fix when the local stylesheet comes last in the document', async () => {
    // The same stylesheets in the other order: the local family wins the tie,
    // so the customer browser requests nothing.
    tree(['index.html', 'local.css', 'evil.css']);
    fileContent(
      'index.html',
      '<html><head><link rel="stylesheet" href="evil.css"><link rel="stylesheet" href="local.css"></head><body><img id="target" class="card" src="x"></body></html>'
    );
    fileContent('local.css', LOCAL_CSS);
    fileContent('evil.css', EVIL_CSS);

    await expectWritten(await planAltFix());
  });

  it('20-C1i: writes a fix when a linked stylesheet is harmless', async () => {
    tree(['index.html', 'a.css']);
    fileContent(
      'index.html',
      '<html><head><link rel="stylesheet" href="a.css"></head><body><img id="target" class="card" src="x"></body></html>'
    );
    fileContent('a.css', 'body{color:#000}');

    await expectWritten(await planAltFix());
  });

  it('20-L1a: writes a fix when a root rule stands next to the activated rule', async () => {
    // A `:root` rule cannot match the patched element, so it is skipped: the
    // destination stays provable.
    tree(['index.html']);
    fileContent(
      'index.html',
      '<html><head><style>:root{--brand:#000} [alt]{--f:Local} img{font-family:var(--f)}</style></head><body><img id="target" class="card" src="x"></body></html>'
    );

    await expectWritten(await planAltFix());
  });

  it('20-H1a: does not patch an element a script empties the alternative text of through a window object utility', async () => {
    writerWriteRepository("window.Object.assign(img,{alt:''})");

    const plan = await planAltFix();
    await expectRefused(plan);
    await expectNoWrite(plan);
  });

  it('20-H1b: does not patch an element a script empties the alternative text of through a global object utility', async () => {
    writerWriteRepository("globalThis.Object.assign(img,{alt:''})");

    const plan = await planAltFix();
    await expectRefused(plan);
    await expectNoWrite(plan);
  });

  it('20-H1c: does not patch an element a script empties the alternative text of through a called object utility', async () => {
    writerWriteRepository("Object.assign.call(null,img,{alt:''})");

    const plan = await planAltFix();
    await expectRefused(plan);
    await expectNoWrite(plan);
  });

  it('20-H1d: does not patch an element a script empties the alternative text of through an aliased object utility', async () => {
    writerWriteRepository("const o=Object.assign;o(img,{alt:''})");

    const plan = await planAltFix();
    await expectRefused(plan);
    await expectNoWrite(plan);
  });

  it('20-H1e: writes a fix when the script assigns an attribute the fix does not add', async () => {
    writerWriteRepository("Object.assign(img,{title:'x'})");

    const plan = await planAltFix();
    await expectWritten(plan);
    await expectOneWrite(plan);
  });

  it('20-H1f: writes a fix when the script assigns another element', async () => {
    writerWriteRepository("Object.assign(other,{alt:''})");

    const plan = await planAltFix();
    await expectWritten(plan);
    await expectOneWrite(plan);
  });

  it('20-H2a: does not patch an element a script reacts to through the markup of the element', async () => {
    writerConditionalRepository("img.outerHTML.indexOf('alt')>-1", "img.classList.add('overlay')");

    const plan = await planAltFix();
    await expectRefused(plan);
    await expectNoWrite(plan);
  });

  it('20-H2b: does not patch an element a script reacts to through the markup of the element', async () => {
    writerConditionalRepository("img.outerHTML.includes('alt=')", "img.classList.add('overlay')");

    const plan = await planAltFix();
    await expectRefused(plan);
    await expectNoWrite(plan);
  });

  it('20-H2c: does not patch an element a script reacts to through the markup of the element', async () => {
    writerConditionalRepository('img.outerHTML!==h', "img.classList.add('overlay')");

    const plan = await planAltFix();
    await expectRefused(plan);
    await expectNoWrite(plan);
  });

  it('20-H2d: does not patch an element a script reacts to through the markup of the element', async () => {
    writerConditionalRepository('img.outerHTML.match(/alt/)!=null', "img.classList.add('overlay')");

    const plan = await planAltFix();
    await expectRefused(plan);
    await expectNoWrite(plan);
  });

  it('20-H2e: does not patch an element a script reacts to through the attributes of the element', async () => {
    writerConditionalRepository("img.attributes.outerHTML.indexOf('alt')>-1", "img.classList.add('overlay')");

    const plan = await planAltFix();
    await expectRefused(plan);
    await expectNoWrite(plan);
  });

  it('20-H5a: does not patch an element a script takes the alternative text away from through a descriptor', async () => {
    writerWriteRepository(
      "Object.getOwnPropertyDescriptor(Element.prototype,'removeAttribute').value.call(img,'alt')"
    );

    const plan = await planAltFix();
    await expectRefused(plan);
    await expectNoWrite(plan);
  });

  it('20-H5b: does not patch an element a script takes the alternative text away from through a destructured method', async () => {
    writerWriteRepository(
      "const {removeAttribute}=Element.prototype;removeAttribute.call(img,'alt')"
    );

    const plan = await planAltFix();
    await expectRefused(plan);
    await expectNoWrite(plan);
  });

  it('20-H6a: does not patch an element a script takes the alternative text away from through a tagged template', async () => {
    writerWriteRepository('img.removeAttribute`alt`');

    const plan = await planAltFix();
    await expectRefused(plan);
    await expectNoWrite(plan);
  });

  it('20-H6b: does not patch an element a script takes the alternative text away from through a tagged template', async () => {
    writerWriteRepository('img.toggleAttribute`alt`');

    const plan = await planAltFix();
    await expectRefused(plan);
    await expectNoWrite(plan);
  });

  it('20-H6c: does not patch an element a script takes the alternative text away from through a call', async () => {
    writerWriteRepository("img.removeAttribute('alt')");

    const plan = await planAltFix();
    await expectRefused(plan);
    await expectNoWrite(plan);
  });

  it('20-H6d: does not patch an element a script takes the alternative text away from through a call', async () => {
    writerWriteRepository("img.toggleAttribute('alt')");

    const plan = await planAltFix();
    await expectRefused(plan);
    await expectNoWrite(plan);
  });

  it('20-L2a: writes a fix when the script reads an unrelated attribute through an applied read', async () => {
    writerConditionalRepository("img.getAttribute.apply(img,['src'])", "img.classList.add('overlay')");

    const plan = await planAltFix();
    await expectWritten(plan);
    await expectOneWrite(plan);
  });

  it('20-L2b: does not patch an element a script reads the added attribute through an applied read', async () => {
    writerConditionalRepository("img.getAttribute.apply(img,['alt'])", "img.classList.add('overlay')");

    const plan = await planAltFix();
    await expectRefused(plan);
    await expectNoWrite(plan);
  });

  it('20-H6e: does not patch an element a script reads the added attribute through a tagged template', async () => {
    // The tag receives the template strings as its first argument, so the read
    // names the attribute the fix adds.
    writerConditionalRepository('img.getAttribute`alt`', "img.classList.add('overlay')");

    const plan = await planAltFix();
    await expectRefused(plan);
    await expectNoWrite(plan);
  });

  it('20-H6f: writes a fix when a script reads an unrelated attribute through a tagged template', async () => {
    writerConditionalRepository('img.getAttribute`src`', "img.classList.add('overlay')");

    const plan = await planAltFix();
    await expectWritten(plan);
    await expectOneWrite(plan);
  });

  it('20-H3d: writes a fix when an imported stylesheet loses the tie to the importer', async () => {
    // The browser applies the imported sheet before the sheet that imports it,
    // so the importer's rule wins the tie. The name of the imported file may
    // not decide the verdict.
    tree(['index.html', 'a.css', 'z.css']);
    fileContent(
      'index.html',
      '<html><body><img id="target" class="card" src="x"></body></html>'
    );
    fileContent('a.css', EVIL_CSS);
    fileContent('z.css', `@import "a.css";\n${LOCAL_CSS}`);

    await expectWritten(await planAltFix());
  });

  it('20-H3e: writes a fix when the importer sorts before the imported stylesheet', async () => {
    // The same two stylesheets with the other names: the verdict is the same.
    tree(['index.html', 'a.css', 'z.css']);
    fileContent(
      'index.html',
      '<html><body><img id="target" class="card" src="x"></body></html>'
    );
    fileContent('a.css', `@import "z.css";\n${LOCAL_CSS}`);
    fileContent('z.css', EVIL_CSS);

    await expectWritten(await planAltFix());
  });
});

describe('the twenty-first review regressions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fileContents.clear();
    mocks.createOrUpdateFileContents.mockResolvedValue({ data: { content: {} } });
  });

  async function planAltFix(
    remediationCode = '<img id="target" class="card" src="x" alt="Photo">',
    elementHtml = '<img id="target" class="card" src="x">'
  ) {
    return planRepositoryFixes('token', 'owner', 'repo', 'main', [
      {
        id: 'v1',
        ruleId: 'image-alt',
        elementHtml,
        remediationCode,
      },
    ]);
  }

  async function expectRefused(plan: Awaited<ReturnType<typeof planRepositoryFixes>>) {
    expect(plan.refusedFixIds).toEqual(['v1']);
    expect(plan.appliedFixIds).toEqual([]);
    expect(plan.reviewFixIds).toEqual([]);
    expect(plan.fileWrites).toEqual([]);
  }

  async function expectWritten(plan: Awaited<ReturnType<typeof planRepositoryFixes>>) {
    expect(plan.refusedFixIds).toEqual([]);
    expect(plan.appliedFixIds).toEqual(['v1']);
    expect(plan.reviewFixIds).toEqual([]);
    expect(plan.fileWrites).toHaveLength(1);
  }

  /** A refused candidate writes nothing. */
  async function expectNoWrite(plan: Awaited<ReturnType<typeof planRepositoryFixes>>) {
    const result = await applyRepositoryFixPlan('token', 'owner', 'repo', 'accessguard/fix-x', plan);
    expect(mocks.createOrUpdateFileContents).not.toHaveBeenCalled();
    expect(result).toEqual({ filesModified: [], fixesAppliedTotal: 0, appliedFixIds: [] });
  }

  /** A written candidate writes the file it planned. */
  async function expectOneWrite(plan: Awaited<ReturnType<typeof planRepositoryFixes>>) {
    const result = await applyRepositoryFixPlan('token', 'owner', 'repo', 'accessguard/fix-x', plan);
    expect(mocks.createOrUpdateFileContents).toHaveBeenCalledTimes(1);
    expect(result.filesModified).toEqual([{ path: 'index.html', fixesApplied: 1 }]);
  }

  /** A repository whose runtime code is the given script. */
  function writerRepository(script: string) {
    tree(['index.html', 'styles.css']);
    fileContent(
      'index.html',
      `<html><body><img id="target" class="card" src="x"><script>${script}</script></body></html>`
    );
    fileContent('styles.css', 'body{color:#000}');
  }

  /** A repository whose runtime writes to every image. */
  function writerWriteRepository(script: string) {
    writerRepository(`document.querySelectorAll('img').forEach(function(img){${script}})`);
  }

  // ------------------------------------------------------- the utility family

  it('21-W1a: does not patch an element a script empties the alternative text of through an aliased constructor', async () => {
    writerWriteRepository("const O=Object;O.assign(img,{alt:''})");

    const plan = await planAltFix();
    await expectRefused(plan);
    await expectNoWrite(plan);
  });

  it('21-W1b: does not patch an element a script empties the alternative text of through a namespace literal', async () => {
    writerWriteRepository("const O={assign:Object.assign};O.assign(img,{alt:''})");

    const plan = await planAltFix();
    await expectRefused(plan);
    await expectNoWrite(plan);
  });

  it('21-W1c: does not patch an element a script empties the alternative text of through a member assigned on a namespace', async () => {
    writerWriteRepository("const O={};O.assign=Object.assign;O.assign(img,{alt:''})");

    const plan = await planAltFix();
    await expectRefused(plan);
    await expectNoWrite(plan);
  });

  it('21-W1d: does not patch an element a script empties the alternative text of through a destructured utility', async () => {
    writerWriteRepository("const {assign}=Object;assign(img,{alt:''})");

    const plan = await planAltFix();
    await expectRefused(plan);
    await expectNoWrite(plan);
  });

  it('21-W1e: does not patch an element a script empties the alternative text of through a renamed destructured utility', async () => {
    writerWriteRepository("const {assign:a}=Object;a(img,{alt:''})");

    const plan = await planAltFix();
    await expectRefused(plan);
    await expectNoWrite(plan);
  });

  it('21-W1f: does not patch an element a script empties the alternative text of through an object literal member', async () => {
    writerWriteRepository("({assign:Object.assign}).assign(img,{alt:''})");

    const plan = await planAltFix();
    await expectRefused(plan);
    await expectNoWrite(plan);
  });

  it('21-W1g: does not patch an element a script empties the alternative text of through a namespace of the constructor', async () => {
    writerWriteRepository("const ns={Object};ns.Object.assign(img,{alt:''})");

    const plan = await planAltFix();
    await expectRefused(plan);
    await expectNoWrite(plan);
  });

  it('21-W1h: does not patch an element a script empties the alternative text of through a property descriptor', async () => {
    writerWriteRepository("Object.getOwnPropertyDescriptor(Object,'assign').value(img,{alt:''})");

    const plan = await planAltFix();
    await expectRefused(plan);
    await expectNoWrite(plan);
  });

  it('21-W1i: does not patch an element a script empties the alternative text of through a called property descriptor', async () => {
    writerWriteRepository(
      "Object.getOwnPropertyDescriptor(Object,'assign').value.call(null,img,{alt:''})"
    );

    const plan = await planAltFix();
    await expectRefused(plan);
    await expectNoWrite(plan);
  });

  it('21-W1j: does not patch an element a script empties the alternative text of through a reflected property', async () => {
    writerWriteRepository("Reflect.get(Object,'assign')(img,{alt:''})");

    const plan = await planAltFix();
    await expectRefused(plan);
    await expectNoWrite(plan);
  });

  it('21-W1k: does not patch an element a script empties the alternative text of through an applied utility', async () => {
    // The applied utility writes the element it receives as its own first
    // argument, not the receiver `Reflect.apply` is given.
    writerWriteRepository("Reflect.apply(Object.assign,null,[img,{alt:''}])");

    const plan = await planAltFix();
    await expectRefused(plan);
    await expectNoWrite(plan);
  });

  it('21-W1l: writes a fix when an applied utility receives no element', async () => {
    // The utility writes the object literal it receives, not the image.
    writerWriteRepository("Reflect.apply(Object.assign,img,[{alt:''}])");

    const plan = await planAltFix();
    await expectWritten(plan);
    await expectOneWrite(plan);
  });

  it('21-W1m: does not patch an element a script empties the alternative text of through an element of an array', async () => {
    writerWriteRepository("Object.assign([img][0],{alt:''})");

    const plan = await planAltFix();
    await expectRefused(plan);
    await expectNoWrite(plan);
  });

  it('21-W1n: writes a fix when an aliased utility writes another element', async () => {
    writerWriteRepository("const o=Object.assign;o(other,{alt:''})");

    const plan = await planAltFix();
    await expectWritten(plan);
    await expectOneWrite(plan);
  });

  // -------------------------------------------------------- the call boundary

  it('21-W2a: does not patch an element a script takes the alternative text away from through a parameter', async () => {
    writerWriteRepository("function f(e){e.removeAttribute('alt')};f(img)");

    const plan = await planAltFix();
    await expectRefused(plan);
    await expectNoWrite(plan);
  });

  it('21-W2b: does not patch an element a script empties the alternative text of through a parameter', async () => {
    writerWriteRepository("function f(e){e.setAttribute('alt','')};f(img)");

    const plan = await planAltFix();
    await expectRefused(plan);
    await expectNoWrite(plan);
  });

  it('21-W2c: does not patch an element a script toggles the alternative text of through a parameter', async () => {
    writerWriteRepository("function f(e){e.toggleAttribute('alt')};f(img)");

    const plan = await planAltFix();
    await expectRefused(plan);
    await expectNoWrite(plan);
  });

  it('21-W2d: does not patch an element a script takes the alternative text away from through an arrow parameter', async () => {
    writerWriteRepository("const f=e=>e.removeAttribute('alt');f(img)");

    const plan = await planAltFix();
    await expectRefused(plan);
    await expectNoWrite(plan);
  });

  it('21-W2e: does not patch an element a script takes the alternative text away from through an applied parameter', async () => {
    writerWriteRepository("function f(e){e.removeAttribute.apply(e,['alt'])};f(img)");

    const plan = await planAltFix();
    await expectRefused(plan);
    await expectNoWrite(plan);
  });

  it('21-W2f: does not patch an element a script empties the alternative text of through a parameter', async () => {
    writerWriteRepository("function f(e){Object.assign(e,{alt:''})};f(img)");

    const plan = await planAltFix();
    await expectRefused(plan);
    await expectNoWrite(plan);
  });

  it('21-W2g: does not patch an element a script empties the alternative text of through an arrow parameter', async () => {
    writerWriteRepository("const f=e=>Object.assign(e,{alt:''});f(img)");

    const plan = await planAltFix();
    await expectRefused(plan);
    await expectNoWrite(plan);
  });

  it('21-W2h: does not patch an element a script empties the alternative text of through a call of a call', async () => {
    writerWriteRepository(
      "function f(e){g(e)};function g(e){Object.assign(e,{alt:''})};f(img)"
    );

    const plan = await planAltFix();
    await expectRefused(plan);
    await expectNoWrite(plan);
  });

  it('21-W2i: writes a fix when a parameter writes an attribute the fix does not add', async () => {
    writerWriteRepository("function f(e){e.setAttribute('title','x')};f(img)");

    const plan = await planAltFix();
    await expectWritten(plan);
    await expectOneWrite(plan);
  });

  it('21-W2j: does not patch an element a script reacts to through the markup of a parameter', async () => {
    writerWriteRepository(
      "function f(e){if(e.outerHTML.indexOf('alt')>-1)e.classList.add('overlay')};f(img)"
    );

    const plan = await planAltFix();
    await expectRefused(plan);
    await expectNoWrite(plan);
  });

  // --------------------------------------------------------- the bound method

  it('21-W3a: does not patch an element a script takes the alternative text away from through a bound method', async () => {
    writerWriteRepository("img.removeAttribute.bind(img)('alt')");

    const plan = await planAltFix();
    await expectRefused(plan);
    await expectNoWrite(plan);
  });

  it('21-W3b: does not patch an element a script empties the alternative text of through a bound method', async () => {
    writerWriteRepository("img.setAttribute.bind(img)('alt','')");

    const plan = await planAltFix();
    await expectRefused(plan);
    await expectNoWrite(plan);
  });

  it('21-W3c: does not patch an element a script takes the alternative text away from through an aliased bound method', async () => {
    writerWriteRepository("const f=img.removeAttribute.bind(img);f('alt')");

    const plan = await planAltFix();
    await expectRefused(plan);
    await expectNoWrite(plan);
  });

  it('21-W3d: does not patch an element a script empties the alternative text of through an aliased bound method', async () => {
    writerWriteRepository("const f=img.setAttribute.bind(img);f('alt','')");

    const plan = await planAltFix();
    await expectRefused(plan);
    await expectNoWrite(plan);
  });

  it('21-W3e: does not patch an element a script takes the alternative text away from through an applied bound method', async () => {
    writerWriteRepository("const f=img.removeAttribute.bind(img);f.apply(img,['alt'])");

    const plan = await planAltFix();
    await expectRefused(plan);
    await expectNoWrite(plan);
  });

  it('21-W3f: writes a fix when a bound method writes an attribute the fix does not add', async () => {
    writerWriteRepository("const f=img.setAttribute.bind(img);f('title','x')");

    const plan = await planAltFix();
    await expectWritten(plan);
    await expectOneWrite(plan);
  });

  // ------------------------------------------------------------- the proxy

  it('21-W4a: does not patch an element a script takes the alternative text away from through a proxy', async () => {
    // A proxy forwards the call to the element it wraps. Chromium throws when
    // the proxy has no trap (`Illegal invocation`), but a trapping proxy
    // performs the write, so the analyser cannot read the outcome and fails
    // closed.
    writerWriteRepository("new Proxy(img,{}).removeAttribute('alt')");

    const plan = await planAltFix();
    await expectRefused(plan);
    await expectNoWrite(plan);
  });

  // ------------------------------------------------------- the observer

  it('21-W5a: writes a fix when a script watches the attributes of the page', async () => {
    // The pin corrected by the twenty-second review: local Chromium measured
    // that the browser delivers no attribute mutation record for an attribute
    // the parser sets, so an attributes observer cannot react to the fix. The
    // observer reacts only to a change the runtime applies to a node that is
    // in the document.
    writerRepository(
      "document.querySelectorAll('img').forEach(function(img){new MutationObserver(function(){img.classList.add('overlay')}).observe(document.body,{attributes:true,subtree:true})})"
    );

    const plan = await planAltFix();
    await expectWritten(plan);
    await expectOneWrite(plan);
  });

  it('21-W5b: writes a fix when an observer watches the child list alone', async () => {
    writerRepository(
      "document.querySelectorAll('img').forEach(function(img){new MutationObserver(function(){img.classList.add('overlay')}).observe(document.body,{childList:true,subtree:true})})"
    );

    const plan = await planAltFix();
    await expectWritten(plan);
    await expectOneWrite(plan);
  });
});

describe('the element-holder regressions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fileContents.clear();
    mocks.createOrUpdateFileContents.mockResolvedValue({ data: { content: {} } });
  });

  async function planAltFix(
    remediationCode = '<img id="target" class="card" src="x" alt="Photo">',
    elementHtml = '<img id="target" class="card" src="x">'
  ) {
    return planRepositoryFixes('token', 'owner', 'repo', 'main', [
      {
        id: 'v1',
        ruleId: 'image-alt',
        elementHtml,
        remediationCode,
      },
    ]);
  }

  async function expectRefused(plan: Awaited<ReturnType<typeof planRepositoryFixes>>) {
    expect(plan.refusedFixIds).toEqual(['v1']);
    expect(plan.appliedFixIds).toEqual([]);
    expect(plan.reviewFixIds).toEqual([]);
    expect(plan.fileWrites).toEqual([]);
  }

  async function expectWritten(plan: Awaited<ReturnType<typeof planRepositoryFixes>>) {
    expect(plan.refusedFixIds).toEqual([]);
    expect(plan.appliedFixIds).toEqual(['v1']);
    expect(plan.reviewFixIds).toEqual([]);
    expect(plan.fileWrites).toHaveLength(1);
  }

  /** A refused candidate writes nothing. */
  async function expectNoWrite(plan: Awaited<ReturnType<typeof planRepositoryFixes>>) {
    const result = await applyRepositoryFixPlan('token', 'owner', 'repo', 'accessguard/fix-x', plan);
    expect(mocks.createOrUpdateFileContents).not.toHaveBeenCalled();
    expect(result).toEqual({ filesModified: [], fixesAppliedTotal: 0, appliedFixIds: [] });
  }

  /** A written candidate writes the file it planned. */
  async function expectOneWrite(plan: Awaited<ReturnType<typeof planRepositoryFixes>>) {
    const result = await applyRepositoryFixPlan('token', 'owner', 'repo', 'accessguard/fix-x', plan);
    expect(mocks.createOrUpdateFileContents).toHaveBeenCalledTimes(1);
    expect(result.filesModified).toEqual([{ path: 'index.html', fixesApplied: 1 }]);
  }

  /**
   * A repository whose runtime code is the given script.
   *
   * The script lives in its own file: the destination of the fix is the
   * markup, and markup that carries server-template grammar is left for a
   * human to review — a rule of the destination, not of the holder.
   */
  function writerRepository(script: string) {
    tree(['index.html', 'app.js']);
    fileContent('index.html', '<html><body><img id="target" class="card" src="x"></body></html>');
    fileContent('app.js', script);
  }

  /** A repository whose runtime writes to every image. */
  function writerWriteRepository(script: string) {
    writerRepository(`document.querySelectorAll('img').forEach(function(img){${script}})`);
  }

  /**
   * The verdict a holder that carries another element must end at.
   *
   * `written` is the verdict of a holder the analyser reads: the script throws
   * on the unbound name, so the fix survives. `refused` is the verdict of a
   * holder the analyser cannot read: the write may reach the patched element,
   * so it fails closed.
   */
  type BenignVerdict = 'written' | 'refused';

  interface HolderCase {
    /** The id of the pair of regressions. */
    id: string;
    /** The shape of the holder. */
    shape: string;
    /** The script that carries the patched element to the write. */
    harmful: string;
    /** The script that carries another element to the write. */
    benign: string;
    /** The verdict the benign twin must end at. */
    benignVerdict: BenignVerdict;
  }

  /**
   * Every holder of the element family.
   *
   * A holder that carries the patched element takes the alternative text away
   * from it at runtime, so the fix must not be written. A holder that carries
   * another element leaves the patched element alone, so the fix must be
   * written. Every shape is read by the value the holder holds, not by the
   * spelling of the receiver.
   */
  const HOLDERS: HolderCase[] = [
    {
      id: '21-H1',
      shape: 'object member',
      harmful: "const o={el:img};o.el.removeAttribute('alt')",
      benign: "const o={el:other};o.el.removeAttribute('alt')",
      benignVerdict: 'written',
    },
    {
      id: '21-H2',
      shape: 'object literal member',
      harmful: "({el:img}).el.removeAttribute('alt')",
      benign: "({el:other}).el.removeAttribute('alt')",
      benignVerdict: 'written',
    },
    {
      id: '21-H3',
      shape: 'destructured member',
      harmful: "const {el}={el:img};el.removeAttribute('alt')",
      benign: "const {el}={el:other};el.removeAttribute('alt')",
      benignVerdict: 'written',
    },
    {
      id: '21-H4',
      shape: 'renamed destructured member',
      harmful: "const {el:e}={el:img};e.removeAttribute('alt')",
      benign: "const {el:e}={el:other};e.removeAttribute('alt')",
      benignVerdict: 'written',
    },
    {
      id: '21-H5',
      shape: 'array item',
      harmful: "const a=[img];a[0].removeAttribute('alt')",
      benign: "const a=[other];a[0].removeAttribute('alt')",
      benignVerdict: 'written',
    },
    {
      id: '21-H6',
      shape: 'array literal item',
      harmful: "[img][0].removeAttribute('alt')",
      benign: "[other][0].removeAttribute('alt')",
      benignVerdict: 'written',
    },
    {
      id: '21-H7',
      shape: 'destructured array item',
      harmful: "const [e]=[img];e.removeAttribute('alt')",
      benign: "const [e]=[other];e.removeAttribute('alt')",
      benignVerdict: 'written',
    },
    {
      id: '21-H8',
      shape: 'function return',
      harmful: "function get(){return img};get().removeAttribute('alt')",
      benign: "function get(){return other};get().removeAttribute('alt')",
      benignVerdict: 'written',
    },
    {
      id: '21-H9',
      shape: 'nested member',
      harmful: "const o={a:{b:img}};o.a.b.removeAttribute('alt')",
      benign: "const o={a:{b:other}};o.a.b.removeAttribute('alt')",
      benignVerdict: 'written',
    },
    {
      id: '21-H10',
      shape: 'class instance',
      harmful: "class C{constructor(){this.el=img}};new C().el.removeAttribute('alt')",
      benign: "class C{constructor(){this.el=other}};new C().el.removeAttribute('alt')",
      benignVerdict: 'written',
    },
    {
      id: '21-H11',
      shape: 'map entry',
      harmful: "new Map([['k',img]]).get('k').removeAttribute('alt')",
      benign: "new Map([['k',other]]).get('k').removeAttribute('alt')",
      benignVerdict: 'written',
    },
    {
      id: '21-H12',
      shape: 'assigned member',
      harmful: "const o={};o.el=img;o.el.removeAttribute('alt')",
      benign: "const o={};o.el=other;o.el.removeAttribute('alt')",
      benignVerdict: 'written',
    },
    {
      id: '21-H13',
      shape: 'assigned nested member',
      harmful: "const o={a:{}};o.a.b=img;o.a.b.removeAttribute('alt')",
      benign: "const o={a:{}};o.a.b=other;o.a.b.removeAttribute('alt')",
      benignVerdict: 'written',
    },
    {
      id: '21-H14',
      shape: 'object values',
      harmful: "const o={el:img};Object.values(o)[0].removeAttribute('alt')",
      benign: "const o={el:other};Object.values(o)[0].removeAttribute('alt')",
      benignVerdict: 'written',
    },
    {
      id: '21-H15',
      shape: 'object entries',
      harmful: "const o={el:img};Object.entries(o)[0][1].removeAttribute('alt')",
      benign: "const o={el:other};Object.entries(o)[0][1].removeAttribute('alt')",
      benignVerdict: 'written',
    },
    {
      id: '21-H16',
      shape: 'assigned object',
      harmful: "const o=Object.assign({}, {el:img});o.el.removeAttribute('alt')",
      benign: "const o=Object.assign({}, {el:other});o.el.removeAttribute('alt')",
      benignVerdict: 'written',
    },
    {
      id: '21-H17',
      shape: 'arrow return',
      harmful: "const get=()=>img;get().removeAttribute('alt')",
      benign: "const get=()=>other;get().removeAttribute('alt')",
      benignVerdict: 'written',
    },
    {
      id: '21-H18',
      shape: 'nested function return',
      harmful:
        "function outer(){function inner(){return img}return inner()};outer().removeAttribute('alt')",
      benign:
        "function outer(){function inner(){return other}return inner()};outer().removeAttribute('alt')",
      benignVerdict: 'written',
    },
    {
      id: '21-H19',
      shape: 'conditional expression',
      harmful: "const o={el:img};(true?o.el:img).removeAttribute('alt')",
      benign: "const o={el:other};(true?o.el:other).removeAttribute('alt')",
      benignVerdict: 'written',
    },
    {
      id: '21-H20',
      shape: 'logical expression',
      harmful: "const o={el:img};(o.el||img).removeAttribute('alt')",
      benign: "const o={el:other};(o.el||other).removeAttribute('alt')",
      benignVerdict: 'written',
    },
    {
      id: '21-H21',
      shape: 'computed member',
      harmful: "const o={el:img};o[`el`].removeAttribute('alt')",
      benign: "const o={el:other};o[`el`].removeAttribute('alt')",
      benignVerdict: 'written',
    },
    {
      id: '21-H22',
      shape: 'pushed array item',
      harmful: "const a=[];a.push(img);a[0].removeAttribute('alt')",
      benign: "const a=[];a.push(other);a[0].removeAttribute('alt')",
      benignVerdict: 'written',
    },
    {
      id: '21-H23',
      shape: 'spread set item',
      harmful: "const s=new Set([img]);[...s][0].removeAttribute('alt')",
      benign: "const s=new Set([other]);[...s][0].removeAttribute('alt')",
      benignVerdict: 'written',
    },
    {
      id: '21-H24',
      shape: 'set iterator item',
      harmful: "new Set([img]).values().next().value.removeAttribute('alt')",
      benign: "new Set([other]).values().next().value.removeAttribute('alt')",
      benignVerdict: 'written',
    },
    {
      id: '21-H25',
      shape: 'weak map entry',
      harmful: "new WeakMap([[img,img]]).get(img).removeAttribute('alt')",
      benign: "new WeakMap([[other,other]]).get(other).removeAttribute('alt')",
      benignVerdict: 'written',
    },
    {
      id: '21-H26',
      shape: 'class field',
      harmful: "class C{el=img};new C().el.removeAttribute('alt')",
      benign: "class C{el=other};new C().el.removeAttribute('alt')",
      benignVerdict: 'written',
    },
    {
      id: '21-H27',
      shape: 'object getter',
      harmful: "const o={get el(){return img}};o.el.removeAttribute('alt')",
      benign: "const o={get el(){return other}};o.el.removeAttribute('alt')",
      benignVerdict: 'written',
    },
    {
      id: '21-H28',
      shape: 'proxy holder',
      harmful: "const o=new Proxy({el:img},{});o.el.removeAttribute('alt')",
      benign: "const o=new Proxy({el:other},{});o.el.removeAttribute('alt')",
      benignVerdict: 'written',
    },
    {
      id: '21-H29',
      shape: 'spread object',
      harmful: "const o={...{el:img}};o.el.removeAttribute('alt')",
      benign: "const o={...{el:other}};o.el.removeAttribute('alt')",
      // A spread holds what it spreads, and the analyser cannot read it: the
      // write may reach the patched element, so it fails closed.
      benignVerdict: 'refused',
    },
    {
      id: '21-H30',
      shape: 'called arrow function',
      harmful: "(()=>img).call(null).removeAttribute('alt')",
      benign: "(()=>other).call(null).removeAttribute('alt')",
      benignVerdict: 'written',
    },
    {
      id: '21-H31',
      shape: 'called arrow function',
      harmful: "(()=>img)().removeAttribute('alt')",
      benign: "(()=>other)().removeAttribute('alt')",
      benignVerdict: 'written',
    },
    {
      id: '21-H32',
      shape: 'for-of binding',
      harmful: "for(const el of [img]){el.removeAttribute('alt')}",
      benign: "for(const el of [other]){el.removeAttribute('alt')}",
      benignVerdict: 'written',
    },
    {
      id: '21-H33',
      shape: 'default parameter',
      harmful: "function f(e=img){e.removeAttribute('alt')};f()",
      benign: "function f(e=other){e.removeAttribute('alt')};f()",
      benignVerdict: 'written',
    },
    {
      id: '21-H34',
      shape: 'rest parameter',
      harmful: "function f(...xs){xs[0].removeAttribute('alt')};f(img)",
      benign: "function f(...xs){xs[0].removeAttribute('alt')};f(other)",
      benignVerdict: 'written',
    },
    {
      id: '21-H35',
      shape: 'promise callback',
      harmful: "Promise.resolve().then(()=>img.removeAttribute('alt'))",
      benign: "Promise.resolve().then(()=>other.removeAttribute('alt'))",
      benignVerdict: 'written',
    },
    {
      id: '21-H36',
      shape: 'reflected member',
      harmful: "const o={el:img};Reflect.get(o,'el').removeAttribute('alt')",
      benign: "const o={el:other};Reflect.get(o,'el').removeAttribute('alt')",
      benignVerdict: 'written',
    },
  ];

  for (const holder of HOLDERS) {
    it(`${holder.id}a: does not patch an element a script takes the alternative text away from through the ${holder.shape}`, async () => {
      writerWriteRepository(holder.harmful);

      const plan = await planAltFix();
      await expectRefused(plan);
      await expectNoWrite(plan);
    });

    if (holder.benignVerdict === 'written') {
      it(`${holder.id}b: writes a fix when the ${holder.shape} carries another element`, async () => {
        writerWriteRepository(holder.benign);

        const plan = await planAltFix();
        await expectWritten(plan);
        await expectOneWrite(plan);
      });
      continue;
    }

    it(`${holder.id}b: does not patch an element when the ${holder.shape} carries another element the analyser cannot read`, async () => {
      writerWriteRepository(holder.benign);

      const plan = await planAltFix();
      await expectRefused(plan);
      await expectNoWrite(plan);
    });
  }
});

describe('GitHub API helpers', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv('GITHUB_CLIENT_ID', 'client-id');
    vi.stubEnv('GITHUB_CLIENT_SECRET', 'client-secret');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('reports whether the OAuth app is configured', () => {
    expect(isGitHubConfigured()).toBe(true);
    vi.stubEnv('GITHUB_CLIENT_SECRET', '');
    expect(isGitHubConfigured()).toBe(false);
  });

  it('builds the OAuth URL with the default and a custom redirect', () => {
    const defaultUrl = getGitHubOAuthUrl('state-1');
    expect(defaultUrl).toContain('client_id=client-id');
    expect(defaultUrl).toContain('state=state-1');
    expect(defaultUrl).toContain(encodeURIComponent('http://localhost:3000/api/github/callback'));

    vi.stubEnv('GITHUB_REDIRECT_URI', 'https://app.example.com/api/github/callback');
    expect(getGitHubOAuthUrl('state-1')).toContain(
      encodeURIComponent('https://app.example.com/api/github/callback')
    );
  });

  it('exchanges an OAuth code for a token', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      json: async () => ({ access_token: 'token-1' }),
    });
    vi.stubGlobal('fetch', fetchMock);

    await expect(exchangeCodeForToken('code-1')).resolves.toEqual({ access_token: 'token-1' });
    expect(fetchMock).toHaveBeenCalledWith(
      'https://github.com/login/oauth/access_token',
      expect.objectContaining({ method: 'POST' })
    );
  });

  it('reports an OAuth exchange failure instead of throwing', async () => {
    vi.stubEnv('GITHUB_CLIENT_ID', '');
    await expect(exchangeCodeForToken('code-1')).resolves.toEqual({
      access_token: '',
      error: 'GitHub not configured',
    });

    vi.stubEnv('GITHUB_CLIENT_ID', 'client-id');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      json: async () => ({ error: 'bad_verification_code', error_description: 'expired' }),
    }));
    await expect(exchangeCodeForToken('code-1')).resolves.toEqual({
      access_token: '',
      error: 'expired',
    });

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      json: async () => ({ error: 'bad_verification_code' }),
    }));
    const fallback = await exchangeCodeForToken('code-1');
    expect(fallback.error).toBe('bad_verification_code');

    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network down')));
    const failed = await exchangeCodeForToken('code-1');
    expect(failed.access_token).toBe('');
    expect(failed.error).toContain('network down');
  });

  it('reads the authenticated user and falls back to the login name', async () => {
    mocks.getAuthenticated.mockResolvedValue({
      data: { login: 'dev', avatar_url: 'https://avatar', name: 'Dev' },
    });
    await expect(getGitHubUser('token')).resolves.toEqual({
      login: 'dev',
      avatar_url: 'https://avatar',
      name: 'Dev',
    });

    mocks.getAuthenticated.mockResolvedValue({
      data: { login: 'dev', avatar_url: 'https://avatar', name: null },
    });
    await expect(getGitHubUser('token')).resolves.toMatchObject({ name: 'dev' });

    mocks.getAuthenticated.mockRejectedValue(new Error('unauthorized'));
    await expect(getGitHubUser('token')).resolves.toBeNull();
  });

  it('lists the user repositories and survives a failure', async () => {
    mocks.listForAuthenticatedUser.mockResolvedValue({
      data: [{ full_name: 'owner/repo', name: 'repo', private: true }],
    });
    await expect(getUserRepositories('token')).resolves.toEqual([
      { full_name: 'owner/repo', name: 'repo', private: true },
    ]);

    mocks.listForAuthenticatedUser.mockRejectedValue(new Error('nope'));
    await expect(getUserRepositories('token')).resolves.toEqual([]);
  });

  it('creates a branch from the base ref and reports a failure', async () => {
    mocks.getRef.mockResolvedValue({ data: { object: { sha: 'sha-1' } } });
    mocks.createRef.mockResolvedValue({ data: {} });

    await expect(createBranch('token', 'owner', 'repo', 'fix/x')).resolves.toBe(true);
    expect(mocks.createRef).toHaveBeenCalledWith(
      expect.objectContaining({ ref: 'refs/heads/fix/x', sha: 'sha-1' })
    );

    mocks.getRef.mockRejectedValue(new Error('no ref'));
    await expect(createBranch('token', 'owner', 'repo', 'fix/x')).resolves.toBe(false);
  });

  it('creates a file with base64 content and reports a refused write', async () => {
    mocks.createOrUpdateFileContents.mockResolvedValue({ data: {} });

    await expect(createFile('token', 'owner', 'repo', 'a.html', 'body', 'msg', 'branch')).resolves.toBe(true);
    expect(mocks.createOrUpdateFileContents).toHaveBeenCalledWith(
      expect.objectContaining({
        content: Buffer.from('body').toString('base64'),
        branch: 'branch',
      })
    );

    mocks.createOrUpdateFileContents.mockRejectedValue(new Error('403'));
    await expect(createFile('token', 'owner', 'repo', 'a.html', 'body', 'msg', 'branch')).resolves.toBe(false);
  });

  it('creates a pull request and reports a failure', async () => {
    mocks.pullCreate.mockResolvedValue({ data: { html_url: 'https://github.com/owner/repo/pull/1' } });
    await expect(createPullRequest('token', 'owner', 'repo', 'title', 'body', 'head')).resolves.toEqual({
      url: 'https://github.com/owner/repo/pull/1',
    });

    mocks.pullCreate.mockRejectedValue(new Error('422'));
    await expect(createPullRequest('token', 'owner', 'repo', 'title', 'body', 'head')).resolves.toBeNull();
  });

  it('generates branch names, titles and bodies', () => {
    expect(generateFixBranchName('image-alt')).toMatch(/^accessguard\/fix-image-alt-\d+$/);
    expect(generatePRTitle([{ ruleId: 'image-alt' }])).toBe('Fix accessibility issue: image-alt');
    expect(generatePRTitle([{ ruleId: 'a' }, { ruleId: 'b' }])).toBe('Fix 2 accessibility issues');

    const withCriteria = generatePRBody(
      [{ ruleId: 'image-alt', description: 'missing alt', wcagCriteria: '1.1.1' }],
      'https://example.com'
    );
    expect(withCriteria).toContain('WCAG 1.1.1');
    expect(withCriteria).toContain('https://example.com');

    const withoutCriteria = generatePRBody(
      [{ ruleId: 'image-alt', description: 'missing alt' }],
      'https://example.com'
    );
    expect(withoutCriteria).not.toContain('WCAG');
  });

  it('validates write access through push or admin permission', async () => {
    mocks.repoGet.mockResolvedValue({ data: { permissions: { push: true } } });
    await expect(validateWriteAccess('token', 'owner', 'repo')).resolves.toBe(true);

    mocks.repoGet.mockResolvedValue({ data: { permissions: { admin: true } } });
    await expect(validateWriteAccess('token', 'owner', 'repo')).resolves.toBe(true);

    mocks.repoGet.mockResolvedValue({ data: { permissions: { push: false } } });
    await expect(validateWriteAccess('token', 'owner', 'repo')).resolves.toBe(false);

    mocks.repoGet.mockRejectedValue(new Error('403'));
    await expect(validateWriteAccess('token', 'owner', 'repo')).resolves.toBe(false);
  });

  it('reads repository details and defaults the branch to main', async () => {
    mocks.repoGet.mockResolvedValue({
      data: { full_name: 'owner/repo', name: 'repo', default_branch: 'develop', private: true },
    });
    await expect(getRepositoryDetails('token', 'owner', 'repo')).resolves.toEqual({
      fullName: 'owner/repo',
      name: 'repo',
      defaultBranch: 'develop',
      private: true,
    });

    mocks.repoGet.mockResolvedValue({
      data: { full_name: 'owner/repo', name: 'repo', private: false },
    });
    const fallback = await getRepositoryDetails('token', 'owner', 'repo');
    expect(fallback?.defaultBranch).toBe('main');

    mocks.repoGet.mockRejectedValue(new Error('404'));
    await expect(getRepositoryDetails('token', 'owner', 'repo')).resolves.toBeNull();
  });

  it('revokes a token and reports the outcome', async () => {
    vi.stubEnv('GITHUB_CLIENT_ID', '');
    await expect(revokeToken('token')).resolves.toBe(false);

    vi.stubEnv('GITHUB_CLIENT_ID', 'client-id');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ status: 204 }));
    await expect(revokeToken('token')).resolves.toBe(true);

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ status: 202 }));
    await expect(revokeToken('token')).resolves.toBe(true);

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ status: 500 }));
    await expect(revokeToken('token')).resolves.toBe(false);

    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    await expect(revokeToken('token')).resolves.toBe(false);
  });

  it('reads pull request statuses', async () => {
    mocks.pullGet.mockResolvedValue({
      data: { state: 'closed', merged: true, html_url: 'https://github.com/owner/repo/pull/1' },
    });
    await expect(getPullRequestStatus('token', 'owner', 'repo', 1)).resolves.toEqual({
      state: 'closed',
      merged: true,
      html_url: 'https://github.com/owner/repo/pull/1',
    });

    mocks.pullGet.mockResolvedValue({
      data: { state: 'open', html_url: 'https://github.com/owner/repo/pull/2' },
    });
    const open = await getPullRequestStatus('token', 'owner', 'repo', 2);
    expect(open?.merged).toBe(false);

    mocks.pullGet.mockRejectedValue(new Error('404'));
    await expect(getPullRequestStatus('token', 'owner', 'repo', 3)).resolves.toBeNull();
  });

  it('collects the statuses of several pull requests', async () => {
    mocks.pullGet.mockImplementation(async ({ pull_number: number }: { pull_number: number }) => {
      if (number === 2) throw new Error('404');
      return {
        data: { state: 'closed', merged: true, html_url: 'https://github.com/owner/repo/pull/1' },
      };
    });

    const statuses = await getMultiplePRStatuses('token', [
      { owner: 'owner', repo: 'repo', prNumber: 1 },
      { owner: 'owner', repo: 'repo', prNumber: 2 },
    ]);

    expect(statuses.get('owner/repo/1')).toEqual({ state: 'closed', merged: true });
    expect(statuses.has('owner/repo/2')).toBe(false);
  });
});

describe('the twenty-first review dataset regressions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fileContents.clear();
    mocks.createOrUpdateFileContents.mockResolvedValue({ data: { content: {} } });
  });

  async function planAltFix(
    remediationCode = '<img id="target" class="card" src="x" alt="Photo">',
    elementHtml = '<img id="target" class="card" src="x">'
  ) {
    return planRepositoryFixes('token', 'owner', 'repo', 'main', [
      {
        id: 'v1',
        ruleId: 'image-alt',
        elementHtml,
        remediationCode,
      },
    ]);
  }

  async function expectRefused(plan: Awaited<ReturnType<typeof planRepositoryFixes>>) {
    expect(plan.refusedFixIds).toEqual(['v1']);
    expect(plan.appliedFixIds).toEqual([]);
    expect(plan.reviewFixIds).toEqual([]);
    expect(plan.fileWrites).toEqual([]);
  }

  async function expectWritten(plan: Awaited<ReturnType<typeof planRepositoryFixes>>) {
    expect(plan.refusedFixIds).toEqual([]);
    expect(plan.appliedFixIds).toEqual(['v1']);
    expect(plan.reviewFixIds).toEqual([]);
    expect(plan.fileWrites).toHaveLength(1);
  }

  /** A repository whose runtime code is the given script. */
  function writerRepository(script: string) {
    tree(['index.html', 'styles.css']);
    fileContent(
      'index.html',
      `<html><body><img id="target" class="card" src="x"><script>${script}</script></body></html>`
    );
    fileContent('styles.css', 'body{color:#000}');
  }

  it('21-R1a: writes a fix whose script reads a dataset key', async () => {
    // `img.dataset.alt` reads the `data-alt` attribute, not the `alt`
    // attribute of the element: Chromium measured `undefined` before and
    // after the fix adds `alt`, so the read does not react to the fix and the
    // fix survives.
    writerRepository(
      "document.querySelectorAll('img').forEach(function(img){if(img.dataset.alt){img.classList.add('x')}})"
    );

    await expectWritten(await planAltFix());
  });

  it('21-R1b: writes a fix whose script reads a dataset key through an optional access', async () => {
    // The same read through the optional access: `img.dataset?.alt` is the
    // same dataset key.
    writerRepository(
      "document.querySelectorAll('img').forEach(function(img){if(img.dataset?.alt){img.classList.add('x')}})"
    );

    await expectWritten(await planAltFix());
  });

  it('21-R1c: writes a fix whose script reads a dataset key through a computed access', async () => {
    // The same read through the computed access: `img.dataset['alt']` is the
    // same dataset key.
    writerRepository(
      "document.querySelectorAll('img').forEach(function(img){if(img.dataset['alt']){img.classList.add('x')}})"
    );

    await expectWritten(await planAltFix());
  });

  it('21-R1d: writes a fix whose script reads a dataset key through a computed receiver', async () => {
    // The same read through a computed receiver: `img['dataset']['alt']` is
    // the same dataset key.
    writerRepository(
      "document.querySelectorAll('img').forEach(function(img){if(img['dataset']['alt']){img.classList.add('x')}})"
    );

    await expectWritten(await planAltFix());
  });

  it('21-R1e: refuses a fix whose script reads the dataset attribute the fix adds', async () => {
    // The harmful twin of 21-R1a: the fix adds `data-alt`, and the script
    // reads that very attribute, so the runtime reacts to the fix and the
    // candidate is refused.
    writerRepository(
      "document.querySelectorAll('img').forEach(function(img){if(img.dataset.alt){img.classList.add('x')}})"
    );

    await expectRefused(
      await planAltFix('<img id="target" class="card" src="x" alt="Photo" data-alt="active">')
    );
  });

  it('21-R1f: refuses a fix whose script reads the attribute the fix adds', async () => {
    // The twin of 21-R1a on the element itself: `img.alt` is `''` before the
    // fix and `'Photo'` after it, so the runtime reacts to the fix and the
    // candidate is refused.
    writerRepository(
      "document.querySelectorAll('img').forEach(function(img){if(img.alt){img.classList.add('x')}})"
    );

    await expectRefused(await planAltFix());
  });

  it('21-R1g: refuses a fix whose script reads the element through Reflect.get on a dataset', async () => {
    // `Reflect.get(img.dataset,'alt')` reads a dataset key, but the reader
    // cannot follow the reflect call, so the candidate is refused: the
    // accepted fail-closed boundary of the twenty-first review.
    writerRepository(
      "document.querySelectorAll('img').forEach(function(img){if(Reflect.get(img.dataset,'alt')){img.classList.add('x')}})"
    );

    await expectRefused(await planAltFix());
  });

  it('21-R1h: refuses a fix whose script reads the element through a variable named dataset', async () => {
    // A variable that is merely named `dataset` is not the DOMStringMap of
    // the element: `dataset['alt']` reads the `alt` property of whatever the
    // variable holds, and the analyser cannot prove that it is not the
    // element.
    writerRepository(
      "document.querySelectorAll('img').forEach(function(img){const dataset=img;if(dataset['alt']){img.classList.add('x')}})"
    );

    await expectRefused(await planAltFix());
  });
});


describe('the twenty-first review destination regressions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fileContents.clear();
    mocks.createOrUpdateFileContents.mockResolvedValue({ data: { content: {} } });
  });

  /** The stylesheet that loads a font family the fix activates. */
  const EVIL_CSS = '@font-face{font-family:Evil;src:url(/evil-font)}';

  const IMAGE = '<img id="target" class="card" src="x">';
  const IMAGE_FIX = '<img id="target" class="card" src="x" alt="Photo">';
  const BUTTON = '<button id="target" class="card">Save</button>';
  const BUTTON_FIX = '<button id="target" class="card" aria-label="Save">Save</button>';

  async function plan(
    ruleId: string,
    elementHtml: string,
    remediationCode: string
  ) {
    return planRepositoryFixes('token', 'owner', 'repo', 'main', [
      { id: 'v1', ruleId, elementHtml, remediationCode },
    ]);
  }

  async function expectRefused(result: Awaited<ReturnType<typeof planRepositoryFixes>>) {
    expect(result.refusedFixIds).toEqual(['v1']);
    expect(result.appliedFixIds).toEqual([]);
    expect(result.reviewFixIds).toEqual([]);
    expect(result.fileWrites).toEqual([]);
  }

  async function expectWritten(result: Awaited<ReturnType<typeof planRepositoryFixes>>) {
    expect(result.refusedFixIds).toEqual([]);
    expect(result.appliedFixIds).toEqual(['v1']);
    expect(result.reviewFixIds).toEqual([]);
    expect(result.fileWrites).toHaveLength(1);
  }

  it('21-C1d: does not write a fix when the later rule replaces a custom property the customer sees', async () => {
    // The `<style>` block comes after the linked stylesheet, so the `[alt]`
    // rule wins the specificity tie over `[class~="card"]` and replaces the
    // value the element already computes. No declaration reads the property,
    // so the destination cannot be judged.
    tree(['index.html', 'local.css']);
    fileContent(
      'index.html',
      '<html><head><link rel="stylesheet" href="local.css"><style>[alt]{--f:Evil}</style></head><body><img id="target" class="card" src="x"></body></html>'
    );
    fileContent('local.css', '[class~="card"]{--f:Local}');

    await expectRefused(await plan('image-alt', IMAGE, IMAGE_FIX));
  });

  it('21-C1e: writes the same fix when the earlier rule keeps the custom property', async () => {
    // The same page with the stylesheets in the other order: the local family
    // wins the tie, so the element keeps the value it already computes and
    // the fix changes nothing the customer sees.
    tree(['index.html', 'local.css']);
    fileContent(
      'index.html',
      '<html><head><style>[alt]{--f:Evil}</style><link rel="stylesheet" href="local.css"></head><body><img id="target" class="card" src="x"></body></html>'
    );
    fileContent('local.css', '[class~="card"]{--f:Local}');

    await expectWritten(await plan('image-alt', IMAGE, IMAGE_FIX));
  });

  it('21-C2c: writes a fix when the competing rule wins the specificity tie', async () => {
    // The rule the fix activates ties with the later `.card` rule, so the
    // browser keeps `font-family: Local` and requests nothing.
    tree(['index.html']);
    fileContent(
      'index.html',
      `<html><head><style>${EVIL_CSS} [aria-label]{font-family:Evil} .card{font-family:Local}</style></head><body>${BUTTON}</body></html>`
    );

    await expectWritten(await plan('button-name', BUTTON, BUTTON_FIX));
  });

  it('21-C2d: writes a fix when the custom property spelling of the same tie wins', async () => {
    tree(['index.html']);
    fileContent(
      'index.html',
      `<html><head><style>${EVIL_CSS} [aria-label]{--f:Evil} .card{--f:Local} button{font-family:var(--f)}</style></head><body>${BUTTON}</body></html>`
    );

    await expectWritten(await plan('button-name', BUTTON, BUTTON_FIX));
  });

  it('21-C3c: does not write a fix when the rule the fix activates wins the tie', async () => {
    // The competing rule comes first, so the rule the fix activates wins the
    // tie and the customer browser loads the font.
    tree(['index.html']);
    fileContent(
      'index.html',
      `<html><head><style>${EVIL_CSS} .card{font-family:Local} [aria-label]{font-family:Evil}</style></head><body>${BUTTON}</body></html>`
    );

    await expectRefused(await plan('button-name', BUTTON, BUTTON_FIX));
  });
});


describe('the twenty-first review template-marker regressions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fileContents.clear();
    mocks.createOrUpdateFileContents.mockResolvedValue({ data: { content: {} } });
  });

  async function planAltFix() {
    return planRepositoryFixes('token', 'owner', 'repo', 'main', [
      {
        id: 'v1',
        ruleId: 'image-alt',
        elementHtml: '<img id="target" class="card" src="x">',
        remediationCode: '<img id="target" class="card" src="x" alt="Photo">',
      },
    ]);
  }

  async function expectWritten(plan: Awaited<ReturnType<typeof planRepositoryFixes>>) {
    expect(plan.refusedFixIds).toEqual([]);
    expect(plan.appliedFixIds).toEqual(['v1']);
    expect(plan.reviewFixIds).toEqual([]);
    expect(plan.fileWrites).toHaveLength(1);
  }

  async function expectReviewed(plan: Awaited<ReturnType<typeof planRepositoryFixes>>) {
    expect(plan.refusedFixIds).toEqual([]);
    expect(plan.appliedFixIds).toEqual([]);
    expect(plan.reviewFixIds).toEqual(['v1']);
    expect(plan.fileWrites).toEqual([]);
  }

  it('21-T1e: writes a fix in a repository whose script ends a nested object literal', async () => {
    // `}}` is what a nested object literal ends with, not server-template
    // grammar: every template family opens with `{{`, `{%`, `{#`, `<%`, `<?`
    // or `<#`. The destination rule used to read the closing marker as a
    // template, so every fix of such a repository was left for a human.
    tree(['index.html']);
    fileContent(
      'index.html',
      '<html><body><img id="target" class="card" src="x"><script>const o={get el(){return other}};</script></body></html>'
    );

    await expectWritten(await planAltFix());
  });

  it('21-T1f: leaves a fix for a human in a repository whose file carries a template expression', async () => {
    // The control of 21-T1e: `{{` opens a Handlebars, Vue, Angular, Liquid,
    // Twig or Blade expression, and the engine of the customer's build
    // evaluates it — so nothing is written into the file.
    tree(['index.html']);
    fileContent(
      'index.html',
      '<html><body>{{ pageTitle }}<img id="target" class="card" src="x"></body></html>'
    );

    await expectReviewed(await planAltFix());
  });
});

describe('the twenty-second review regressions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fileContents.clear();
    mocks.createOrUpdateFileContents.mockResolvedValue({ data: { content: {} } });
  });

  async function planAltFix(
    remediationCode = '<img id="target" class="card" src="x" alt="Photo">',
    elementHtml = '<img id="target" class="card" src="x">'
  ) {
    return planRepositoryFixes('token', 'owner', 'repo', 'main', [
      {
        id: 'v1',
        ruleId: 'image-alt',
        elementHtml,
        remediationCode,
      },
    ]);
  }

  async function expectRefused(plan: Awaited<ReturnType<typeof planRepositoryFixes>>) {
    expect(plan.refusedFixIds).toEqual(['v1']);
    expect(plan.appliedFixIds).toEqual([]);
    expect(plan.reviewFixIds).toEqual([]);
    expect(plan.fileWrites).toEqual([]);
  }

  async function expectWritten(plan: Awaited<ReturnType<typeof planRepositoryFixes>>) {
    expect(plan.refusedFixIds).toEqual([]);
    expect(plan.appliedFixIds).toEqual(['v1']);
    expect(plan.reviewFixIds).toEqual([]);
    expect(plan.fileWrites).toHaveLength(1);
  }

  /** A refused candidate writes nothing. */
  async function expectNoWrite(plan: Awaited<ReturnType<typeof planRepositoryFixes>>) {
    const result = await applyRepositoryFixPlan('token', 'owner', 'repo', 'accessguard/fix-x', plan);
    expect(mocks.createOrUpdateFileContents).not.toHaveBeenCalled();
    expect(result).toEqual({ filesModified: [], fixesAppliedTotal: 0, appliedFixIds: [] });
  }

  /** A written candidate writes the file it planned. */
  async function expectOneWrite(plan: Awaited<ReturnType<typeof planRepositoryFixes>>) {
    const result = await applyRepositoryFixPlan('token', 'owner', 'repo', 'accessguard/fix-x', plan);
    expect(mocks.createOrUpdateFileContents).toHaveBeenCalledTimes(1);
    expect(result.filesModified).toEqual([{ path: 'index.html', fixesApplied: 1 }]);
  }

  /** A repository whose runtime code is the given script. */
  function writerRepository(script: string) {
    tree(['index.html', 'styles.css']);
    fileContent(
      'index.html',
      `<html><body><img id="target" class="card" src="x"><script>${script}</script></body></html>`
    );
    fileContent('styles.css', 'body{color:#000}');
  }

  /**
   * A repository whose runtime reads a state and then writes.
   *
   * The read is the expression the script tests and the mutation the one it
   * runs when the read succeeds.
   */
  function writerConditionalRepository(read: string, mutation: string) {
    writerRepository(
      `document.querySelectorAll('img').forEach(function(img){if(${read})${mutation}})`
    );
  }

  /**
   * A repository whose runtime writes to every image.
   *
   * The script runs inside the callback of the selection — the shape the
   * twenty-second review reproduces: the holder carries the element the
   * callback receives.
   */
  function writerWriteRepository(script: string) {
    writerRepository(`document.querySelectorAll('img').forEach(function(img){${script}})`);
  }

  /**
   * A repository whose runtime selects an element by itself.
   *
   * The markup carries the patched element and another one, so a script that
   * selects the other element selects an element that is there.
   */
  function holderRepository(script: string) {
    tree(['index.html', 'app.js']);
    fileContent(
      'index.html',
      '<html><body><img id="target" class="card" src="x"><span id="other"></span></body></html>'
    );
    fileContent('app.js', script);
  }

  // ------------------------------------------------------ the markup of a container

  it('22-H1a: does not patch an element a script reacts to through the markup of the body', async () => {
    // The markup of the body carries the attribute the fix adds, so the script
    // branches on the state the fix adds. The name of the attribute is built
    // at runtime, so the verdict cannot depend on its spelling.
    writerConditionalRepository(
      "document.body.innerHTML.indexOf('al'+'t')>-1",
      "img.classList.add('overlay')"
    );

    const plan = await planAltFix();
    await expectRefused(plan);
    await expectNoWrite(plan);
  });

  it('22-H1b: does not patch an element a script reacts to through the markup of a container', async () => {
    writerConditionalRepository(
      "document.querySelector('div').innerHTML.indexOf('x')>-1",
      "img.classList.add('overlay')"
    );

    const plan = await planAltFix();
    await expectRefused(plan);
    await expectNoWrite(plan);
  });

  it('22-H1c: does not patch an element a script reacts to through the markup of a parent', async () => {
    writerConditionalRepository(
      "img.parentElement.innerHTML.indexOf('x')>-1",
      "img.classList.add('overlay')"
    );

    const plan = await planAltFix();
    await expectRefused(plan);
    await expectNoWrite(plan);
  });

  it('22-H1d: does not patch an element a script reacts to through the markup of the document', async () => {
    writerConditionalRepository(
      "document.documentElement.innerHTML.indexOf('x')>-1",
      "img.classList.add('overlay')"
    );

    const plan = await planAltFix();
    await expectRefused(plan);
    await expectNoWrite(plan);
  });

  it('22-H1e: does not patch an element a script reacts to through the markup of the body', async () => {
    writerConditionalRepository(
      "document.body.innerHTML==='x'",
      "img.classList.add('overlay')"
    );

    const plan = await planAltFix();
    await expectRefused(plan);
    await expectNoWrite(plan);
  });

  it('22-H1f: writes a fix when a script logs the markup of a container', async () => {
    // The markup is only passed on: the script mutates nothing, so it cannot
    // take the patched element over.
    writerRepository("console.log(document.body.innerHTML)");

    const plan = await planAltFix();
    await expectWritten(plan);
    await expectOneWrite(plan);
  });

  it('22-H1g: writes a fix when a script keeps the markup of a container', async () => {
    writerRepository("const html = document.body.innerHTML; console.log(html)");

    const plan = await planAltFix();
    await expectWritten(plan);
    await expectOneWrite(plan);
  });

  it('22-H1h: writes a fix when a script reacts to the text of a container', async () => {
    // The text of a container does not carry the attributes of the elements
    // it holds, so the fix does not activate the script.
    writerConditionalRepository(
      "document.body.textContent.indexOf('x')>-1",
      "img.classList.add('overlay')"
    );

    const plan = await planAltFix();
    await expectWritten(plan);
    await expectOneWrite(plan);
  });

  // -------------------------------------------------------- the holder of the method

  it('22-H2a: does not patch an element a script reads the attribute of through a name', async () => {
    writerRepository(
      "document.querySelectorAll('img').forEach(function(img){var g = img.getAttribute; if(g.call(img,'alt')!==null) img.classList.add('overlay')})"
    );

    const plan = await planAltFix();
    await expectRefused(plan);
    await expectNoWrite(plan);
  });

  it('22-H2b: does not patch an element a script reads the attribute of through a bound method', async () => {
    writerRepository(
      "document.querySelectorAll('img').forEach(function(img){var g = img.getAttribute.bind(img); if(g('alt')!==null) img.classList.add('overlay')})"
    );

    const plan = await planAltFix();
    await expectRefused(plan);
    await expectNoWrite(plan);
  });

  it('22-H2c: does not patch an element a script reads the attribute of through a prototype', async () => {
    writerRepository(
      "document.querySelectorAll('img').forEach(function(img){var g = Element.prototype.getAttribute; if(g.call(img,'alt')!==null) img.classList.add('overlay')})"
    );

    const plan = await planAltFix();
    await expectRefused(plan);
    await expectNoWrite(plan);
  });

  it('22-H2d: does not patch an element a script reads the attribute of through a descriptor', async () => {
    writerRepository(
      "document.querySelectorAll('img').forEach(function(img){if(Object.getOwnPropertyDescriptor(Element.prototype,'getAttribute').value.call(img,'alt')!==null) img.classList.add('overlay')})"
    );

    const plan = await planAltFix();
    await expectRefused(plan);
    await expectNoWrite(plan);
  });

  it('22-H2e: does not patch an element a script reads the attribute of through a chain of holders', async () => {
    // The reader follows the chain of holders to the method it holds: it must
    // not stop at the first one.
    writerRepository(
      "document.querySelectorAll('img').forEach(function(img){var a = img.getAttribute; var b = a; if(b.call(img,'alt')!==null) img.classList.add('overlay')})"
    );

    const plan = await planAltFix();
    await expectRefused(plan);
    await expectNoWrite(plan);
  });

  it('22-H2f: does not patch an element a script reads the attribute of through the direct spellings', async () => {
    const spellings = [
      "img.getAttribute('alt')",
      "img.getAttribute?.('alt')",
      "img['get'+'Attribute']('alt')",
      "Element.prototype.getAttribute.call(img,'alt')",
      "Element.prototype.getAttribute.apply(img,['alt'])",
      "img.getAttributeNS(null,'alt')",
      "img.hasAttribute('alt')",
      "img.getAttributeNames()",
      "img.attributes",
      "img.outerHTML",
      "document.body.outerHTML",
    ];

    for (const spelling of spellings) {
      writerConditionalRepository(spelling, "img.classList.add('overlay')");

      const plan = await planAltFix();
      await expectRefused(plan);
      await expectNoWrite(plan);
    }
  });

  it('22-H2g: writes a fix when a read through a holder names another attribute or another element', async () => {
    // The benign twin: the read names an attribute the fix does not add, or
    // the attribute of another element, so it does not react to the fix.
    writerRepository(
      "document.querySelectorAll('img').forEach(function(img){var g = img.getAttribute; if(g('title')!==null) img.classList.add('overlay')})"
    );

    const attribute = await planAltFix();
    await expectWritten(attribute);
    await expectOneWrite(attribute);
    mocks.createOrUpdateFileContents.mockClear();

    writerRepository(
      "document.querySelectorAll('img').forEach(function(img){var g = other.getAttribute; if(g('alt')!==null) img.classList.add('overlay')})"
    );

    const element = await planAltFix();
    await expectWritten(element);
    await expectOneWrite(element);
  });

  // ------------------------------------------------------------------- the observer

  it('22-L1a: writes a fix when a script watches the attributes of the page', async () => {
    // The repository of the twenty-second review (§4.5): the fix sets the
    // attribute while the element is not yet in the document, so the browser
    // delivers no attribute mutation record and the observer cannot react.
    writerRepository(
      "document.querySelectorAll('img').forEach(function(img){new MutationObserver(function(){img.classList.add('overlay')}).observe(document.body,{attributes:true,subtree:true})})"
    );

    const plan = await planAltFix();
    await expectWritten(plan);
    await expectOneWrite(plan);
  });

  it('22-L1b: writes a fix when a script watches the attributes through a holder', async () => {
    // The alias spellings behave like the literal one: the observer is a
    // value, not a spelling.
    //
    // The constructor spelling through the global object (`new
    // window.MutationObserver(cb)`) belongs here too: the holder family of
    // the twenty-second review (22-H4) reads the receiver of the constructor
    // call, so the spelling is read like every other one.
    const spellings = [
      "const MO=MutationObserver;new MO(function(){img.classList.add('overlay')}).observe(document.body,{attributes:true,subtree:true})",
      "const MO=window.MutationObserver;new MO(function(){img.classList.add('overlay')}).observe(document.body,{attributes:true,subtree:true})",
      "const MO=window['Mutation'+'Observer'];new MO(function(){img.classList.add('overlay')}).observe(document.body,{attributes:true,subtree:true})",
      "class MO extends MutationObserver{};new MO(function(){img.classList.add('overlay')}).observe(document.body,{attributes:true,subtree:true})",
      "class MO extends window.MutationObserver{};new MO(function(){img.classList.add('overlay')}).observe(document.body,{attributes:true,subtree:true})",
      "new window.MutationObserver(function(){img.classList.add('overlay')}).observe(document.body,{attributes:true,subtree:true})",
    ];

    for (const spelling of spellings) {
      writerRepository(
        `document.querySelectorAll('img').forEach(function(img){${spelling}})`
      );

      const plan = await planAltFix();
      await expectWritten(plan);
      await expectOneWrite(plan);
      mocks.createOrUpdateFileContents.mockClear();
    }
  });

  it('22-L1c: does not patch an element a script watches the child list for when the fix introduces an element', async () => {
    // The fix inserts an element into the document, and the insertion is
    // delivered as a child list record. The alias spellings deliver it too.
    const spellings = [
      "new MutationObserver(function(){img.classList.add('overlay')}).observe(document.body,{childList:true,subtree:true})",
      "const MO=MutationObserver;new MO(function(){img.classList.add('overlay')}).observe(document.body,{childList:true,subtree:true})",
      "const MO=window.MutationObserver;new MO(function(){img.classList.add('overlay')}).observe(document.body,{childList:true,subtree:true})",
      "const MO=window['Mutation'+'Observer'];new MO(function(){img.classList.add('overlay')}).observe(document.body,{childList:true,subtree:true})",
      "class MO extends MutationObserver{};new MO(function(){img.classList.add('overlay')}).observe(document.body,{childList:true,subtree:true})",
    ];

    for (const spelling of spellings) {
      writerRepository(
        `document.querySelectorAll('img').forEach(function(img){${spelling}})`
      );

      // The remediation introduces the span after the patched element, so the
      // only element the fix adds is the attribute of the image: the refusal
      // comes from the child list rule, not from an introduced attribute.
      const plan = await planAltFix(
        '<img id="target" class="card" src="x" alt="Photo"><span></span>'
      );
      await expectRefused(plan);
      await expectNoWrite(plan);
      mocks.createOrUpdateFileContents.mockClear();
    }
  });

  it('22-L1d: writes a fix when a script watches the child list and the fix introduces no element', async () => {
    writerRepository(
      "document.querySelectorAll('img').forEach(function(img){new MutationObserver(function(){img.classList.add('overlay')}).observe(document.body,{childList:true,subtree:true})})"
    );

    const plan = await planAltFix();
    await expectWritten(plan);
    await expectOneWrite(plan);
  });

  // -------------------------------------------------------- the holder of the utility

  /**
   * Every holder of the object utility.
   *
   * A holder that carries the utility empties the alternative text of the
   * patched element at runtime, so the fix must not be written. A holder that
   * carries the utility and another element leaves the patched element alone,
   * so the fix must be written. The holder is read by the value it holds, not
   * by the spelling of the receiver.
   */
  const UTILITY_HOLDERS: Array<{
    id: string;
    benignId: string;
    shape: string;
    harmful: string;
    benign: string;
  }> = [
    {
      id: '22-H3a',
      benignId: '22-H3j',
      shape: 'array item',
      harmful: "const a=[Object.assign]; a[0](img,{alt:''})",
      benign: "const a=[Object.assign]; a[0](other,{alt:''})",
    },
    {
      id: '22-H3b',
      benignId: '22-H3k',
      shape: 'map value',
      harmful: "new Map([['a',Object.assign]]).get('a')(img,{alt:''})",
      benign: "new Map([['a',Object.assign]]).get('a')(other,{alt:''})",
    },
    {
      id: '22-H3c',
      benignId: '22-H3l',
      shape: 'set item',
      harmful: "new Set([Object.assign]).values().next().value(img,{alt:''})",
      benign: "new Set([Object.assign]).values().next().value(other,{alt:''})",
    },
    {
      id: '22-H3d',
      benignId: '22-H3m',
      shape: 'function return',
      harmful: "function f(){ return Object.assign } f()(img,{alt:''})",
      benign: "function f(){ return Object.assign } f()(other,{alt:''})",
    },
    {
      id: '22-H3e',
      benignId: '22-H3n',
      shape: 'function argument',
      harmful: "function f(u){ u(img,{alt:''}) } f(Object.assign)",
      benign: "function f(u){ u(other,{alt:''}) } f(Object.assign)",
    },
    {
      id: '22-H3f',
      benignId: '22-H3o',
      shape: 'array destructuring',
      harmful: "const [u]=[Object.assign]; u(img,{alt:''})",
      benign: "const [u]=[Object.assign]; u(other,{alt:''})",
    },
    {
      id: '22-H3g',
      benignId: '22-H3p',
      shape: 'object values',
      harmful: "Object.values({assign:Object.assign})[0](img,{alt:''})",
      benign: "Object.values({assign:Object.assign})[0](other,{alt:''})",
    },
    {
      id: '22-H3h',
      benignId: '22-H3q',
      shape: 'reflected member',
      harmful: "Reflect.get({assign:Object.assign},'assign')(img,{alt:''})",
      benign: "Reflect.get({assign:Object.assign},'assign')(other,{alt:''})",
    },
    {
      id: '22-H3i',
      benignId: '22-H3r',
      shape: 'getter',
      harmful: "const o={get assign(){return Object.assign}}; o.assign(img,{alt:''})",
      benign: "const o={get assign(){return Object.assign}}; o.assign(other,{alt:''})",
    },
  ];

  for (const holder of UTILITY_HOLDERS) {
    it(`${holder.id}: does not patch an element a script empties the alternative text of through the ${holder.shape}`, async () => {
      writerWriteRepository(holder.harmful);

      const plan = await planAltFix();
      await expectRefused(plan);
      await expectNoWrite(plan);
    });

    it(`${holder.benignId}: writes a fix when the ${holder.shape} carries another element`, async () => {
      writerWriteRepository(holder.benign);

      const plan = await planAltFix();
      await expectWritten(plan);
      await expectOneWrite(plan);
    });
  }

  it('22-H3s: writes a fix when a script calls a plain name the analyser cannot resolve', async () => {
    // A callee that is a plain name is not a holder: the call is an ordinary
    // call, so it does not fail closed.
    writerWriteRepository('render(img,opts)');

    const plan = await planAltFix();
    await expectWritten(plan);
    await expectOneWrite(plan);
  });

  // ----------------------------------------------------------- the holder of the element

  /**
   * Every holder of the element.
   *
   * A holder that carries the patched element takes the alternative text away
   * from it at runtime, so the fix must not be written. A holder that carries
   * another element leaves the patched element alone, so the fix must be
   * written.
   */
  const ELEMENT_HOLDERS: Array<{
    id: string;
    shape: string;
    harmful: string;
    benign: string;
  }> = [
    {
      id: '22-H4a',
      shape: 'array iteration',
      harmful: "const a=[img]; a.forEach(function(el){ el.removeAttribute('alt') })",
      benign: "const a=[other]; a.forEach(function(el){ el.removeAttribute('alt') })",
    },
    {
      id: '22-H4b',
      shape: 'set iteration',
      harmful: "new Set([img]).forEach(function(el){ el.removeAttribute('alt') })",
      benign: "new Set([other]).forEach(function(el){ el.removeAttribute('alt') })",
    },
    {
      id: '22-H4c',
      shape: 'map iteration',
      harmful: "new Map([['k',img]]).forEach(function(el){ el.removeAttribute('alt') })",
      benign: "new Map([['k',other]]).forEach(function(el){ el.removeAttribute('alt') })",
    },
    {
      id: '22-H4d',
      shape: 'member of an object in a collection',
      harmful: "const a=[{el:img}]; a.forEach(function(o){ o.el.removeAttribute('alt') })",
      benign: "const a=[{el:other}]; a.forEach(function(o){ o.el.removeAttribute('alt') })",
    },
    {
      id: '22-H4e',
      shape: 'static class field',
      harmful: "class C{static el=img}; C.el.removeAttribute('alt')",
      benign: "class C{static el=other}; C.el.removeAttribute('alt')",
    },
    {
      id: '22-H4f',
      shape: 'class getter',
      harmful: "class C{get el(){return img}}; new C().el.removeAttribute('alt')",
      benign: "class C{get el(){return other}}; new C().el.removeAttribute('alt')",
    },
    {
      id: '22-H4g',
      shape: 'inline function argument',
      harmful: "(function(e){ e.removeAttribute('alt') })(img)",
      benign: "(function(e){ e.removeAttribute('alt') })(other)",
    },
    {
      id: '22-H4h',
      shape: 'promise callback',
      harmful: "Promise.resolve(img).then(function(el){ el.removeAttribute('alt') })",
      benign: "Promise.resolve(other).then(function(el){ el.removeAttribute('alt') })",
    },
    {
      id: '22-H4i',
      shape: 'generator yield',
      harmful: "function* g(){ yield img }; g().next().value.removeAttribute('alt')",
      benign: "function* g(){ yield other }; g().next().value.removeAttribute('alt')",
    },
    {
      id: '22-H4j',
      shape: 'search over a collection',
      harmful: "const a=[img]; a.find(function(el){ el.removeAttribute('alt') })",
      benign: "const a=[other]; a.find(function(el){ el.removeAttribute('alt') })",
    },
    {
      id: '22-H4k',
      shape: 'flat map over a collection',
      harmful: "const a=[img]; a.flatMap(function(el){ el.removeAttribute('alt'); return [] })",
      benign: "const a=[other]; a.flatMap(function(el){ el.removeAttribute('alt'); return [] })",
    },
  ];

  for (const holder of ELEMENT_HOLDERS) {
    it(`${holder.id}: does not patch an element a script takes the alternative text away from through the ${holder.shape}`, async () => {
      writerWriteRepository(holder.harmful);

      const plan = await planAltFix();
      await expectRefused(plan);
      await expectNoWrite(plan);
    });
  }

  it('22-H4l: writes a fix when the eleven holders carry another element', async () => {
    // The benign twin of every shape above: the holder carries another
    // element, so the write does not reach the patched element.
    for (const holder of ELEMENT_HOLDERS) {
      writerWriteRepository(holder.benign);

      const plan = await planAltFix();
      await expectWritten(plan);
      await expectOneWrite(plan);
      mocks.createOrUpdateFileContents.mockClear();
    }
  });

  it('22-H4m: writes a fix when a script writes a class through a holder', async () => {
    // A class write is not a write of the attribute the fix adds.
    writerWriteRepository("const a=[img]; a.forEach(function(el){ el.classList.add('x') })");

    const plan = await planAltFix();
    await expectWritten(plan);
    await expectOneWrite(plan);
  });

  // ------------------------------------------------------------- the method of a literal

  it('22-L2a: writes a fix when a method of an object literal receives another element', async () => {
    // The benign twin: the member callee resolves to the method, the parameter
    // binds to the other element, and the write does not reach the patched
    // element.
    writerWriteRepository("const o={rm(e){ e.removeAttribute('alt') }}; o.rm(other)");

    const plan = await planAltFix();
    await expectWritten(plan);
    await expectOneWrite(plan);
  });

  it('22-L2b: does not patch an element a method of an object literal receives the patched element through', async () => {
    writerWriteRepository("const o={rm(e){ e.removeAttribute('alt') }}; o.rm(img)");

    const plan = await planAltFix();
    await expectRefused(plan);
    await expectNoWrite(plan);
  });

  // ------------------------------------------ the holder shapes the analyser cannot see

  /**
   * Every holder the analyser could not follow.
   *
   * A holder that carries brackets — an inline map, an inline set, an inline
   * array, a promise — is a holder the analyser cannot read when the scanner
   * loses the front of the chain. The write through it empties the
   * alternative text of the element it carries, so the fix must not be
   * written.
   *
   * The benign twin lands on the same side as the direct form of the same
   * write: the write of the attribute the fix adds is refused whatever
   * element it reaches, so a holder must not change the verdict of the write
   * it carries.
   */
  const UNREADABLE_HOLDERS: {
    id: string;
    shape: string;
    harmful: string;
    benign: string;
  }[] = [
    {
      id: '23-H1',
      shape: 'an inline map',
      harmful: "new Map([['k',document.querySelector('img')]]).get('k').removeAttribute('alt')",
      benign: "new Map([['k',document.getElementById('other')]]).get('k').removeAttribute('alt')",
    },
    {
      id: '23-H2',
      shape: 'an inline set',
      harmful: "new Set([document.querySelector('img')]).forEach(function(el){ el.removeAttribute('alt') })",
      benign: "new Set([document.getElementById('other')]).forEach(function(el){ el.removeAttribute('alt') })",
    },
    {
      id: '23-H3',
      shape: 'a map filled after it is made',
      harmful:
        "const m=new Map(); m.set('k',document.querySelector('img')); m.get('k').removeAttribute('alt')",
      benign:
        "const m=new Map(); m.set('k',document.getElementById('other')); m.get('k').removeAttribute('alt')",
    },
    {
      id: '23-H4',
      shape: 'an inline map that is iterated',
      harmful:
        "new Map([['k',document.querySelector('img')]]).forEach(function(v){ v.removeAttribute('alt') })",
      benign:
        "new Map([['k',document.getElementById('other')]]).forEach(function(v){ v.removeAttribute('alt') })",
    },
    {
      id: '23-H5',
      shape: 'an inline map that writes the attribute',
      harmful: "new Map([['k',document.querySelector('img')]]).get('k').setAttribute('alt','')",
      benign: "new Map([['k',document.getElementById('other')]]).get('k').setAttribute('alt','')",
    },
    {
      id: '23-H6',
      shape: 'a promise of a query',
      harmful:
        "Promise.resolve(document.querySelector('img')).then(function(el){ el.removeAttribute('alt') })",
      benign:
        "Promise.resolve(document.getElementById('other')).then(function(el){ el.removeAttribute('alt') })",
    },
    {
      id: '23-H7',
      shape: 'an inline array that is iterated',
      harmful: "[document.querySelector('img')].forEach(function(el){ el.removeAttribute('alt') })",
      benign:
        "[document.getElementById('other')].forEach(function(el){ el.removeAttribute('alt') })",
    },
    {
      id: '23-H8',
      shape: 'a set filled after it is made',
      harmful:
        "const s=new Set(); s.add(document.querySelector('img')); s.forEach(function(el){ el.removeAttribute('alt') })",
      benign:
        "const s=new Set(); s.add(document.getElementById('other')); s.forEach(function(el){ el.removeAttribute('alt') })",
    },
  ];

  for (const holder of UNREADABLE_HOLDERS) {
    it(`${holder.id}a: does not patch an element a script takes the alternative text away from through ${holder.shape}`, async () => {
      holderRepository(holder.harmful);

      const plan = await planAltFix();
      await expectRefused(plan);
      await expectNoWrite(plan);
    });

    it(`${holder.id}b: does not patch an element when ${holder.shape} carries another element`, async () => {
      holderRepository(holder.benign);

      const plan = await planAltFix();
      await expectRefused(plan);
      await expectNoWrite(plan);
    });
  }

  // ------------------------------- the holder shapes in a statement-condition position

  /**
   * Every holder that follows the condition of a statement.
   *
   * The chain of a statement is the expression the statement holds, not the
   * condition in front of it: `if (x) [img]` holds `[img]`. A scanner that
   * keeps the condition in the chain reads the holder as a name nothing binds
   * — another value — and the write that empties the alternative text of the
   * patched element is judged benign, so the fix is written.
   *
   * The benign twin lands on the same side as the direct form of the same
   * write: the write of the attribute the fix adds is refused whatever element
   * it reaches.
   */
  const CONDITION_HOLDERS: {
    id: string;
    shape: string;
    harmful: string;
    benign: string;
  }[] = [
    {
      id: '23-H9',
      shape: 'an inline array after an if condition',
      harmful:
        "if (true) [document.querySelector('img')].forEach(function(el){ el.removeAttribute('alt') })",
      benign:
        "if (true) [document.getElementById('other')].forEach(function(el){ el.removeAttribute('alt') })",
    },
    {
      id: '23-H10',
      shape: 'an inline array after an if condition, indexed',
      harmful: "if (true) [document.querySelector('img')][0].removeAttribute('alt')",
      benign: "if (true) [document.getElementById('other')][0].removeAttribute('alt')",
    },
    {
      id: '23-H11',
      shape: 'an inline map after an if condition without a space',
      harmful:
        "if(true) new Map([['k',document.querySelector('img')]]).get('k').removeAttribute('alt')",
      benign:
        "if(true) new Map([['k',document.getElementById('other')]]).get('k').removeAttribute('alt')",
    },
  ];

  for (const holder of CONDITION_HOLDERS) {
    it(`${holder.id}a: does not patch an element a script takes the alternative text away from through ${holder.shape}`, async () => {
      holderRepository(holder.harmful);

      const plan = await planAltFix();
      await expectRefused(plan);
      await expectNoWrite(plan);
    });

    it(`${holder.id}b: does not patch an element when ${holder.shape} carries another element`, async () => {
      holderRepository(holder.benign);

      const plan = await planAltFix();
      await expectRefused(plan);
      await expectNoWrite(plan);
    });
  }
});
