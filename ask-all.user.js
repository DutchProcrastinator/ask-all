// ==UserScript==
// @name         Ask All
// @namespace    ask-all
// @version      0.1.7
// @description  Send one prompt to ChatGPT, Gemini and Claude through their own web pages and compare the answers. No API keys.
// @license      GPL-3.0-or-later
// @match        https://chatgpt.com/*
// @match        https://gemini.google.com/*
// @match        https://claude.ai/*
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_addValueChangeListener
// @grant        GM_openInTab
// @grant        window.focus
// @noframes
// ==/UserScript==

(() => {
  'use strict';

  // Only these selectors depend on the sites' markup. Fix them here when a site changes.
  const SITES = {
    chatgpt: {
      name: 'ChatGPT', host: 'chatgpt.com',
      input: '#prompt-textarea, form div.ProseMirror[contenteditable="true"]',
      send: 'button[data-testid="send-button"], #composer-submit-button, form button[type="submit"]',
      stop: 'button[data-testid="stop-button"]',
      answer: '[data-markdown-text-style="assistant-message"], [data-message-author-role="assistant"]',
    },
    gemini: {
      name: 'Gemini', host: 'gemini.google.com',
      input: 'rich-textarea .ql-editor, form [contenteditable="true"][role="textbox"]',
      send: 'button[data-test-id="send-button"], button.send-button',
      stop: 'button.send-button.stop, button[aria-label="Stop response"]',
      answer: 'section[data-test-id="model-response"] [data-model-response-turn-id] [data-inline-copy-host], model-response message-content',
    },
    claude: {
      name: 'Claude', host: 'claude.ai',
      input: '[data-testid="chat-input"]',
      send: 'button[data-testid="chat-input-send"]',
      stop: 'button[aria-label="Stop response"]',
      answer: '[data-testid="assistant-message"]',
    },
  };
  const here = Object.keys(SITES).find((k) => SITES[k].host === location.hostname);
  if (!here) return;

  const PROMPT_TTL = 60_000; // a newly opened tab only picks up a prompt this recent
  const tabId = Math.random().toString(36).slice(2);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const $ = (sel) => document.querySelector(sel);

  async function waitFor(fn, ms) {
    for (const end = Date.now() + ms; Date.now() < end; await sleep(250)) {
      const v = fn();
      if (v) return v;
    }
    return null;
  }

  // ---- worker: type the prompt into this site and report the answer ----

  async function handle(prompt) {
    if (!prompt || !prompt.targets.includes(here) || Date.now() - prompt.id > PROMPT_TTL) return;
    // With several tabs of one site open, only one of them may send.
    const claim = `claim:${here}`;
    if (GM_getValue(claim)?.id === prompt.id) return;
    GM_setValue(claim, { id: prompt.id, tabId });
    await sleep(300);
    if (GM_getValue(claim)?.tabId !== tabId) return;

    const site = SITES[here];
    const report = (text, status) => GM_setValue(`answer:${here}`, { id: prompt.id, text, status });
    report('', 'sending');

    let input = await waitFor(() => $(site.input), 20_000);
    if (!input && document.hidden) {
      // Some sites may not draw their page until the tab has been looked at.
      report('', `waiting: click the ${site.name} tab once`);
      input = await waitFor(() => $(site.input), 120_000);
    }
    if (!input) return report('', `error: no input box on ${location.hostname}${location.pathname}`);
    const old = new Set(document.querySelectorAll(site.answer));
    // Never send a half-typed prompt or one glued onto an old draft.
    const squash = (t) => t.replace(/\s+/g, '');
    let typed = false;
    for (let attempt = 0; attempt < 8 && !typed; attempt++) {
      input = $(site.input) || input;
      input.focus();
      getSelection().selectAllChildren(input); // replaces an old draft; execCommand('selectAll') did not on Gemini
      await sleep(300);
      document.execCommand('insertText', false, prompt.text);
      await sleep(700);
      typed = squash(input.innerText) === squash(prompt.text);
    }
    if (!typed) {
      const found = squash(input.innerText).length;
      return report('', `error: could not type the prompt (box holds ${found} of ${squash(prompt.text).length} characters${document.hidden ? ', tab in background' : ''})`);
    }
    const button = await waitFor(() => {
      const b = $(site.send);
      return b && !b.disabled && b.getAttribute('aria-disabled') !== 'true' ? b : null;
    }, 5_000);
    if (!button) return report('', 'error: no send button');
    button.click();
    report('', 'sent, waiting for answer');

    let last = '', stableSince = Date.now();
    for (const end = Date.now() + 300_000; Date.now() < end; await sleep(500)) {
      if (GM_getValue('prompt')?.id !== prompt.id) return; // superseded
      const all = document.querySelectorAll(site.answer);
      const newest = all[all.length - 1];
      const text = newest && !old.has(newest) ? newest.innerText.trim() : '';
      if (!last && !text && Date.now() - stableSince > 60_000) {
        const unsent = $(site.input)?.innerText.trim();
        return report('', unsent ? 'error: prompt typed but not sent' : 'error: sent, but the answer was not found on the page');
      }
      if (text !== last) {
        last = text;
        stableSince = Date.now();
        report(text, 'answering');
      } else if (text && !$(site.stop) && Date.now() - stableSince > 3_000) {
        return report(text, 'done');
      }
    }
    report(last, 'error: timed out');
  }

  // ---- panel: one box to ask, one column per site (textContent only, Gemini enforces Trusted Types) ----

  const el = (tag, props = {}, ...children) => {
    const node = Object.assign(document.createElement(tag), props);
    node.append(...children);
    return node;
  };

  const host = el('div');
  const root = host.attachShadow({ mode: 'open' });
  const style = el('style', { textContent: `
    :host { all: initial; }
    * { box-sizing: border-box; font: 14px/1.4 system-ui, sans-serif; color: #eee; }
    button { background: #333; border: 1px solid #555; border-radius: 6px; padding: 6px 12px; cursor: pointer; }
    .toggle { position: fixed; right: 12px; top: 50%; z-index: 2147483647; }
    .panel { position: fixed; inset: 5vh 3vw; z-index: 2147483646; display: flex; flex-direction: column; gap: 8px;
             padding: 12px; background: #1b1b1b; border: 1px solid #555; border-radius: 10px; }
    .panel[hidden] { display: none; }
    textarea { width: 100%; height: 5em; resize: vertical; background: #262626; border: 1px solid #555; border-radius: 6px; padding: 8px; }
    .bar { display: flex; gap: 14px; align-items: center; }
    .cols { flex: 1; min-height: 0; display: flex; gap: 8px; }
    .col { flex: 1; min-width: 0; display: flex; flex-direction: column; background: #262626; border-radius: 6px; padding: 8px; }
    .head { font-weight: 600; }
    .body { flex: 1; overflow: auto; white-space: pre-wrap; overflow-wrap: anywhere; }
  ` });

  const box = el('textarea', { placeholder: 'Ask all of them… (Ctrl+Enter to send)' });
  const checks = {}, cols = {};
  const enabled = GM_getValue('enabled', Object.keys(SITES));
  for (const [key, site] of Object.entries(SITES)) {
    checks[key] = el('input', { type: 'checkbox', checked: enabled.includes(key) });
    const head = el('div', { className: 'head', textContent: site.name });
    const body = el('div', { className: 'body' });
    cols[key] = { head, body, col: el('div', { className: 'col' }, head, body) };
  }
  const sendButton = el('button', { textContent: 'Send' });
  const bar = el('div', { className: 'bar' }, sendButton,
    ...Object.entries(SITES).map(([k, s]) => el('label', {}, checks[k], ' ' + s.name)));
  const panel = el('div', { className: 'panel', hidden: true },
    box, bar, el('div', { className: 'cols' }, ...Object.values(cols).map((c) => c.col)));
  const toggle = el('button', { className: 'toggle', textContent: 'Ask all' });
  root.append(style, panel, toggle);
  document.documentElement.append(host);

  function render(key) {
    const prompt = GM_getValue('prompt'), a = GM_getValue(`answer:${key}`);
    const current = a && a.id === prompt?.id;
    cols[key].head.textContent = SITES[key].name + (current ? ` · ${a.status}` : '');
    cols[key].body.textContent = current ? a.text : '';
    cols[key].col.hidden = !checks[key].checked;
  }
  const renderAll = () => Object.keys(SITES).forEach(render);

  // A background tab may not load until it is looked at, so show each new tab until it has sent, then come back.
  async function openMissing(prompt) {
    await sleep(3_000);
    let opened = false;
    for (const key of prompt.targets) {
      if (key === here || GM_getValue(`claim:${key}`)?.id === prompt.id) continue;
      if (GM_getValue('prompt')?.id !== prompt.id) return;
      GM_openInTab(`https://${SITES[key].host}/`, { active: true, insert: true });
      opened = true;
      await waitFor(() => {
        const a = GM_getValue(`answer:${key}`);
        return a?.id === prompt.id && !/^(waiting|sending)/.test(a.status);
      }, 30_000);
    }
    if (opened) window.focus();
  }

  function ask() {
    const text = box.value.trim();
    const targets = Object.keys(SITES).filter((k) => checks[k].checked);
    if (!text || !targets.length) return;
    const prompt = { id: Date.now(), text, targets };
    for (const key of targets) GM_setValue(`answer:${key}`, { id: prompt.id, text: '', status: 'waiting for a tab' });
    GM_setValue('prompt', prompt);
    renderAll();
    openMissing(prompt);
    handle(prompt); // value listeners below only need to react to other tabs
  }

  toggle.onclick = () => { panel.hidden = !panel.hidden; renderAll(); };
  sendButton.onclick = ask;
  // Keep the host page's keyboard shortcuts away from the panel.
  for (const type of ['keydown', 'keyup', 'keypress']) host.addEventListener(type, (e) => e.stopPropagation());
  box.onkeydown = (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) ask(); };
  for (const key of Object.keys(SITES)) {
    checks[key].onchange = () => {
      GM_setValue('enabled', Object.keys(SITES).filter((k) => checks[k].checked));
      render(key);
    };
    GM_addValueChangeListener(`answer:${key}`, () => render(key));
  }
  GM_addValueChangeListener('prompt', (_n, _old, prompt, remote) => {
    renderAll();
    if (remote) handle(prompt);
  });

  handle(GM_getValue('prompt'));
})();
