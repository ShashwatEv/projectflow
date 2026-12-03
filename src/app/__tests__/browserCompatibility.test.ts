import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const indexHtml = readFileSync(resolve(process.cwd(), 'index.html'), 'utf8');
const parsedHtml = new DOMParser().parseFromString(indexHtml, 'text/html');
const compatibilityScript = Array.from(parsedHtml.querySelectorAll('script')).find((script) =>
  script.textContent?.includes('__projectflow_compatibility_check__')
)?.textContent;
const warningMarkup = parsedHtml.getElementById('browser-compatibility-warning');

describe('browser compatibility warning', () => {
  function runCompatibilityCheck(isDesktop = false) {
    document.body.replaceChildren(warningMarkup?.cloneNode(true) ?? document.createElement('aside'));
    Object.defineProperty(window, 'projectFlowDesktop', {
      configurable: true,
      value: { isDesktop },
    });
    if (!isDesktop) {
      Object.defineProperty(window, 'ResizeObserver', { configurable: true, value: undefined });
      Object.defineProperty(window, 'fetch', { configurable: true, value: undefined });
    }
    if (!compatibilityScript) throw new Error('Browser compatibility check script is missing.');
    window.eval(compatibilityScript);
    return document.getElementById('browser-compatibility-warning');
  }

  it('explains unavailable browser capabilities and can be dismissed', () => {
    const warning = runCompatibilityCheck();
    expect(warning?.hidden).toBe(false);
    expect(warning?.textContent).toContain('ResizeObserver');
    expect(warning?.textContent).toContain('Backdrop-filter support');

    document
      .getElementById('browser-compatibility-dismiss')
      ?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(warning?.hidden).toBe(true);
  });

  it('does not show the browser warning in the desktop app', () => {
    expect(runCompatibilityCheck(true)?.hidden).toBe(true);
  });
});
