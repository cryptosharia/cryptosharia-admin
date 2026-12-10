// Exercises the actual Vite-transformed editor, including its internal WYSIWYG paths.
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { createServer } from 'vite';

if (!process.env.P01_PLAYWRIGHT_MODULE) throw new Error('Set P01_PLAYWRIGHT_MODULE to an installed Playwright index.mjs');
const { chromium } = await import(pathToFileURL(process.env.P01_PLAYWRIGHT_MODULE).href);
const server = await createServer({ server: { host: '127.0.0.1', port: 0 }, logLevel: 'error' });
let browser;
try {
  await server.listen();
  const origin = server.resolvedUrls.local[0];
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  await page.goto(origin + 'login');
  const transformed = await page.request.get(origin + 'node_modules/@toast-ui/editor/dist/esm/index.js?import');
  assert.equal(transformed.status(), 200);
  const source = await transformed.text();
  assert.ok(source.includes('var purify = p01DOMPurify'), 'editor sanitizer was not substituted');
  assert.ok(!source.includes('var purify = createDOMPurify()'), 'old sanitizer remains bound');
  const result = await page.evaluate(async () => {
    const { default: Editor } = await import('/node_modules/@toast-ui/editor/dist/esm/index.js');
    const mount = document.createElement('div');
    document.body.append(mount);
    const editor = new Editor({ el: mount, height: '300px', initialEditType: 'markdown', initialValue: '# Example\n\nHello **world**' });
    const markdownHtml = editor.getHTML();
    editor.changeMode('wysiwyg');
    editor.setMarkdown('Hello **world**\n\n<img src=x onerror="window.__p01xss=1">');
    const wysiwygHtml = editor.getHTML();
    editor.destroy();
    return { markdownHtml, wysiwygHtml, executed: window.__p01xss === 1 };
  });
  assert.match(result.markdownHtml, /Example/);
  assert.match(result.markdownHtml, /<strong>world<\/strong>/);
  assert.match(result.wysiwygHtml, /world/);
  assert.doesNotMatch(result.wysiwygHtml, /onerror/i);
  assert.equal(result.executed, false);
  console.log('PASS transformed editor uses patched sanitizer; Markdown, WYSIWYG, and malicious attribute assertions');
} finally {
  await browser?.close();
  await server.close();
}
