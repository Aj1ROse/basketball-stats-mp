#!/usr/bin/env node
// Real Chromium/CDP layout gate, no npm packages, network resources or hand-drawn layout.
// Usage: node tests/layout-overflow.test.js --out /absolute/evidence/after
// Baseline: add --root /outside/repo/original-0db9cd0 --only match-live:manual
const fs = require('fs');
const path = require('path');
const os = require('os');
const assert = require('assert');
const { spawn, execFileSync } = require('child_process');
const { DEFAULTS, ADAPTER, read, fixture, auditButtons } = require('./layout-support');
const args = process.argv.slice(2);
const option = (key, fallback) => args.includes(key) ? args[args.indexOf(key) + 1] : fallback;
const root = path.resolve(option('--root', path.join(__dirname, '..')));
const out = path.resolve(option('--out', path.join(os.tmpdir(), 'cuit-layout-' + Date.now())));
if (out === root || out.startsWith(root + path.sep)) throw new Error('--out must be outside the project');
fs.mkdirSync(out, { recursive: true });
const pages = JSON.parse(read(root, 'app.json')).pages.map(r => r.split('/')[1]);
const variants = {
  index: ['base', 'long', 'empty'], schedule: ['base', 'staff', 'staff-full', 'empty'],
  leaderboard: ['base', 'long', 'modal', 'empty'], roster: ['base', 'expanded', 'long', 'logo', 'logo-busy', 'empty'],
  'match-setup': ['base', 'long', 'empty'],
  'match-live': ['manual', 'idle', 'running', 'foul', 'ban', 'expired', 'sub', 'sub-add', 'sub-long', 'long', 'timeout', 'overtime', 'stacked', 'late-q4', 'overtime-long', 'countdown-home', 'countdown-warning', 'countdown-away', 'countdown-expired', 'stacked-timeout'],
  'match-detail': ['base', 'long'], 'player-profile': ['base', 'long', 'edit', 'empty']
};
function detectBrowser() {
  const candidates = [process.env.CHROME_BIN, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome'].filter(Boolean);
  for (const file of candidates) if (fs.existsSync(file)) return file;
  for (const name of ['chromium', 'google-chrome', 'chromium-browser', 'msedge']) { try { return execFileSync('which', [name], { encoding: 'utf8' }).trim(); } catch {} }
  throw new Error('No Chrome/Chromium found; set CHROME_BIN');
}
function launch(browser, profile) {
  const log = fs.openSync(path.join(out, 'chromium.log'), 'w');
  const child = spawn(browser, ['--headless=new', '--no-sandbox', '--disable-gpu', '--hide-scrollbars', '--disable-background-networking', '--no-first-run', '--no-default-browser-check', '--remote-debugging-pipe', '--user-data-dir=' + profile, 'about:blank'], { stdio: ['ignore', 'ignore', log, 'pipe', 'pipe'] });
  let serial = 0, buffer = '', pending = new Map();
  child.stdio[4].on('data', chunk => { buffer += chunk.toString(); let end; while ((end = buffer.indexOf('\0')) >= 0) { const part = buffer.slice(0, end); buffer = buffer.slice(end + 1); if (!part) continue; const m = JSON.parse(part); const p = pending.get(m.id); if (p) { pending.delete(m.id); clearTimeout(p.timer); m.error ? p.reject(new Error(JSON.stringify(m.error))) : p.resolve(m.result); } } });
  child.on('exit', code => { for (const p of pending.values()) { clearTimeout(p.timer); p.reject(new Error('Chromium exited ' + code)); } pending.clear(); });
  function send(method, params = {}, sessionId) { return new Promise((resolve, reject) => { const id = ++serial, timer = setTimeout(() => { pending.delete(id); reject(new Error('CDP timeout ' + method)); }, 20000); pending.set(id, { resolve, reject, timer }); child.stdio[3].write(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }) + '\0'); }); }
  return { child, send };
}
function measure() {
  const width = innerWidth, errors = [], boxes = [], textClipping = [];
  const rect = e => { const r = e.getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height }; };
  function paintedRect(e) {
    const r = rect(e);
    // Scroll-view children outside the scrollport are not painted controls. Their
    // original geometry is still recorded whenever even partially visible.
    for (let p = e.parentElement; p; p = p.parentElement) if (p.tagName === 'SCROLL-VIEW') {
      const b = rect(p); r.top = Math.max(r.top, b.top); r.bottom = Math.min(r.bottom, b.bottom);
      r.left = Math.max(r.left, b.left); r.right = Math.min(r.right, b.right);
    }
    return r;
  }
  const visible = e => { const r = paintedRect(e), s = getComputedStyle(e); return r.right > r.left && r.bottom > r.top && s.visibility !== 'hidden' && s.display !== 'none'; };
  const overlap = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > .5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > .5;
  const nativeButtons = [...document.querySelectorAll('button')].filter(visible);
  const cards = [...document.querySelectorAll('.card,.board,.section-box,.player-card,.sub-chip,.next-card,.mvp-card,.log-card,.modal-box,.player-modal,.team-modal')].filter(visible);
  const controls = [...document.querySelectorAll('[data-handler]')].filter(e => visible(e) && !e.querySelector('[data-handler]') && !e.closest('scroll-view[data-scroll="x"]'));
  for (const e of new Set([...nativeButtons, ...cards, ...controls])) {
    const r = rect(e), s = getComputedStyle(e), item = { tag: e.tagName, class: e.className, text: e.textContent.trim().replace(/\s+/g, ' ').slice(0, 100), ...r };
    if (e.tagName === 'BUTTON') {
      item.computed = Object.fromEntries(['width', 'minWidth', 'maxWidth', 'marginLeft', 'marginRight', 'paddingLeft', 'paddingRight', 'fontSize', 'fontWeight', 'lineHeight', 'whiteSpace', 'boxSizing', 'backgroundColor'].map(k => [k, s[k]]));
      if (e.scrollWidth > e.clientWidth + 1) errors.push('button content clipped: ' + e.className);
      const range = document.createRange(); range.selectNodeContents(e);
      const lines = [...range.getClientRects()].filter(x => x.width > 0 && x.height > 0);
      if (new Set(lines.map(x => Math.round(x.top))).size > 1) errors.push('button text wraps: ' + e.className);
      if (s.whiteSpace !== 'nowrap') errors.push('button has no nowrap: ' + e.className);
      if (e.disabled) {
        const probe = document.createElement('span'); probe.style.cssText = 'position:absolute;visibility:hidden;background:var(--bg-subtle);color:var(--text-tertiary)'; e.parentElement.append(probe);
        const expected = getComputedStyle(probe);
        if (s.backgroundColor !== expected.backgroundColor || s.color !== expected.color || s.backgroundImage !== 'none') errors.push('disabled business style lost: ' + e.className);
        probe.remove();
      }
    }
    if (r.left < -.5 || r.right > width + .5) errors.push('rect outside viewport: ' + e.className + ' [' + r.left + ',' + r.right + ']');
    boxes.push(item);
  }
  for (let i = 0; i < controls.length; i++) for (let j = i + 1; j < controls.length; j++) {
    const a = controls[i], b = controls[j];
    // Modal occlusion is intentional. Validate controls within each layer, not behind it.
    if (!!a.closest('.modal-mask,.team-modal-mask') !== !!b.closest('.modal-mask,.team-modal-mask')) continue;
    if (!!a.closest('.sticky-footer,.sticky-actions') !== !!b.closest('.sticky-footer,.sticky-actions')) continue;
    if (overlap(paintedRect(a), paintedRect(b))) errors.push('controls overlap: ' + a.className + ' / ' + b.className);
  }
  const htmlWidth = document.documentElement.scrollWidth;
  if (htmlWidth > width) errors.push('document overflow: ' + htmlWidth + ' > ' + width);
  const core = document.querySelector('.action-panel');
  let coreRect, liveLayout;
  if (core) {
    coreRect = rect(core);
    if ([375, 390].includes(width) && coreRect.bottom > innerHeight + .5) errors.push('core below visible area: ' + coreRect.bottom + ' > ' + innerHeight);
    for (const selector of ['.clock-row', '.clock-controls', '.quarter-pills', '.timeout-row', '.roster-head', '.events-head', '.player-grid', '.shot-grid', '.other-grid', '.action-feedback']) {
      if (selector === '.action-feedback' && !document.querySelector(selector)) continue;
      const e = document.querySelector(selector), children = [...e.children].filter(visible);
      for (let i = 0; i < children.length; i++) for (let j = i + 1; j < children.length; j++) if (overlap(rect(children[i]), rect(children[j]))) errors.push('core siblings overlap: ' + selector);
      // Check text ink too: min-width:0 must not merely conceal overflowing labels.
      for (const t of e.querySelectorAll('text')) if (visible(t) && !t.children.length && !t.closest('.roster-summary')) {
        const r = document.createRange(); r.selectNodeContents(t); const ink = r.getBoundingClientRect(), parent = rect(t.parentElement);
        if (ink.left < parent.left - 1 || ink.right > parent.right + 1) errors.push('core text exceeds parent: ' + t.className);
      }
    }
    if (document.querySelectorAll('.act-btn').length !== 13) errors.push('13 event keys missing');
    const find = selector => document.querySelector(selector);
    const feedback = find('.action-feedback');
    const board = find('.board'), clockRow = find('.clock-row'), clockCol = find('.clock-col'), side = find('.clock-side');
    const controlsRow = find('.clock-controls'), timeouts = find('.timeout-row'), quarters = find('.quarter-pills');
    const buttons = [...controlsRow.querySelectorAll('button')], pills = [...quarters.children], undo = find('.undo-btn'), head = find('.events-head');
    const singleLine = e => {
      const range = document.createRange(); range.selectNodeContents(e);
      return new Set([...range.getClientRects()].filter(r => r.width > 0 && r.height > 0).map(r => Math.round(r.top))).size === 1;
    };
    if (controlsRow.parentElement !== board || board.lastElementChild !== controlsRow || controlsRow.previousElementSibling !== timeouts) errors.push('clock controls must be last board row after timeouts');
    if (buttons.length !== 2) errors.push('clock controls must contain two buttons');
    const row = rect(controlsRow), gap = parseFloat(getComputedStyle(controlsRow).columnGap), a = rect(buttons[0]), b = rect(buttons[1]);
    if (Math.abs(a.width - b.width) > .1 || Math.abs(a.width + b.width + gap - row.width) > .1 || Math.abs(a.left - row.left) > .1 || Math.abs(b.right - row.right) > .1) errors.push('clock buttons do not equally fill row');
    if (buttons.some(e => Math.abs(rect(e).height - 76 * width / 750) > .1)) errors.push('clock button height differs from 76rpx');
    if (a.top < rect(timeouts).bottom || Math.abs(a.top - b.top) > .1) errors.push('clock buttons are not a single row below timeouts');
    if (clockCol.parentElement !== clockRow || side.parentElement !== clockRow || quarters.parentElement !== side || rect(clockCol).right + 1 > rect(side).left) errors.push('quarters must fit to right of clock without collision');
    if (pills.length !== 5 || pills.some(e => Math.abs(rect(e).top - rect(pills[0]).top) > .1 || !singleLine(e))) errors.push('quarter pills wrap or are missing');
    for (const e of [find('.clock'), find('.clock-status'), find('.q-note')]) if (!singleLine(e)) errors.push('clock label wraps: ' + e.className);
    if (rect(find('.clock-status')).top < rect(find('.clock')).bottom || rect(find('.q-note')).top < rect(quarters).bottom) errors.push('clock status or quota is not below its group');
    if ([clockCol, side].some(e => rect(e).left < rect(clockRow).left - .5 || rect(e).right > rect(clockRow).right + .5 || e.scrollWidth > e.clientWidth + 1)) errors.push('clock group content overflows row');
    if (undo.parentElement !== head || !head.closest('.action-panel') || find('.roster-head .undo-btn')) errors.push('undo must be in event header only');
    if (Math.abs(rect(undo).right - rect(head).right) > .5 || rect(undo).bottom > rect(find('.shot-grid')).top) errors.push('undo must align to event header right above keys');
    for (const e of head.children) if (!singleLine(e)) errors.push('event header text wraps: ' + e.className);
    const enabled = buttons.find(e => !e.disabled);
    if (enabled) {
      const probe = document.createElement('span'); probe.style.cssText = 'position:absolute;visibility:hidden;background:var(--brand-fill);color:var(--on-brand)'; controlsRow.append(probe);
      const expected = getComputedStyle(probe), actual = getComputedStyle(enabled);
      if (actual.backgroundColor !== expected.backgroundColor || actual.backgroundImage !== expected.backgroundImage || actual.color !== expected.color) errors.push('enabled clock action lost brand highlight');
      probe.remove();
    }
    liveLayout = { board: rect(board), clockRow: rect(clockRow), clockCol: rect(clockCol), clock: rect(find('.clock')), status: rect(find('.clock-status')),
      clockSide: rect(side), quarters: pills.map(e => ({ label: e.textContent.trim(), ...rect(e) })), quota: { text: find('.q-note').textContent.trim(), ...rect(find('.q-note')) },
      timeouts: rect(timeouts), controls: row, gap, buttons: buttons.map(e => ({ label: e.textContent.trim(), disabled: e.disabled, ...rect(e) })),
      eventHeader: rect(head), undo: rect(undo), eventKeysBottom: Math.max(...[...document.querySelectorAll('.act-btn')].map(e => rect(e).bottom)), coreBottom: coreRect.bottom,
      feedback: feedback ? { ...rect(feedback), marginTop: parseFloat(getComputedStyle(feedback).marginTop) } : null };
    const timeoutButtons = [...timeouts.querySelectorAll('.timeout-btn')], capsule = find('.timeout-timer');
    liveLayout.timeoutButtons = timeoutButtons.map(rect);
    const ta = rect(timeoutButtons[0]), tb = rect(timeoutButtons[1]), tr = rect(timeouts);
    if (Math.abs(ta.width - tb.width) > .1 || Math.abs(ta.left - tr.left) > .1 || Math.abs(tb.right - tr.right) > .1) errors.push('timeout buttons not symmetric');
    if (capsule) {
      const cr = rect(capsule), cs = getComputedStyle(capsule);
      liveLayout.capsule = { ...cr, text: capsule.textContent.trim(), animationName: cs.animationName, animationDuration: cs.animationDuration, animationTimingFunction: cs.animationTimingFunction, animationIterationCount: cs.animationIterationCount };
      if (Math.abs((cr.left + cr.right) / 2 - (tr.left + tr.right) / 2) > .1 || Math.abs(cr.height - tr.height) > .1 || cr.left < ta.right || cr.right > tb.left) errors.push('timeout capsule not centered or clipped');
      if (capsule.classList.contains('state-expired') && (cs.animationName !== 'timeout-flash' || cs.animationDuration !== '1.2s' || cs.animationTimingFunction !== 'ease-in-out' || !capsule.getAnimations().length)) errors.push('timeout expired flash animation inactive');
    }
    for (const group of document.querySelectorAll('.timeout-row,.q-note,.action-feedback')) {
      const walker = document.createTreeWalker(group, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const node = walker.currentNode; if (!node.textContent.trim()) continue;
        const range = document.createRange(); range.selectNodeContents(node); const ink = range.getBoundingClientRect();
        for (let p = node.parentElement; p && p !== group.parentElement; p = p.parentElement) {
          if (p.tagName === 'TEXT') continue; // Inline line boxes may be shorter than glyph ink; they do not clip it.
          const pr = rect(p);
          if (ink.left < pr.left - 1 || ink.right > pr.right + 1 || ink.top < pr.top - 1 || ink.bottom > pr.bottom + 1) { textClipping.push({ text: node.textContent.trim(), class: p.className, ink: { left: ink.left, right: ink.right }, parent: pr }); break; }
        }
      }
    }
    if (textClipping.length) errors.push('timeout/feedback text clipped: ' + JSON.stringify(textClipping));
  }
  const app = document.querySelector('.app-root'), page = document.querySelector('page');
  const backgrounds = { root: getComputedStyle(app).backgroundColor, page: getComputedStyle(page).backgroundColor };
  if (app.classList.contains('theme-v2') && backgrounds.page !== backgrounds.root) errors.push('V2 page base differs from root: ' + JSON.stringify(backgrounds));
  // Measure again with every clipping ancestor opened: safety must come from geometry.
  const clipped = [...document.querySelectorAll('*')].filter(e => ['hidden', 'clip'].includes(getComputedStyle(e).overflowX) && !e.closest('scroll-view[data-scroll="x"]'));
  const saved = clipped.map(e => [e, e.getAttribute('style')]);
  clipped.forEach(e => e.style.setProperty('overflow-x', 'visible', 'important'));
  const unclippedButtons = nativeButtons.map(e => ({ class: e.className, ...rect(e) }));
  for (const b of unclippedButtons) if (b.left < -.5 || b.right > width + .5) errors.push('button only safe through clipping: ' + b.class);
  saved.forEach(([e, style]) => style === null ? e.removeAttribute('style') : e.setAttribute('style', style));
  return { viewportWidth: width, viewportHeight: innerHeight, scrollWidth: htmlWidth, horizontalOverflow: Math.max(0, htmlWidth - width), textClipping, backgrounds, core: coreRect, liveLayout, boxes, unclippedButtons, errors: [...new Set(errors)] };
}
async function main() {
  const browser = detectBrowser(), profile = fs.mkdtempSync(path.join(out, 'cuit-chrome-'));
  const { child, send } = launch(browser, profile);
  const results = [], manifest = { startedAt: new Date().toISOString(), root, node: process.version, browser, command: process.argv, adapter: 'Real WXML/production Page VM; view/text/picker/scroll-view semantics only; no wx native UI or physical device claims', scenarios: [] };
  try {
    manifest.browserVersion = await send('Browser.getVersion');
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const cdp = (method, params) => send(method, params, sessionId);
    await cdp('Page.enable'); await cdp('Runtime.enable');
    async function evaluate(expression) { const r = await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails)); return r.result.value; }
    const only = option('--only', '');
    const widths = only ? [375] : [320, 375, 390, 414];
    for (const page of pages) for (const variant of variants[page]) {
      if (only && only !== page + ':' + variant) continue;
      for (const width of widths) for (const theme of ['theme-v1', 'theme-v2']) for (const order of ['before', 'after']) {
        const height = width === 390 ? 756 : 724;
        const id = `${page}-${variant}-${width}-${theme}-${order}`;
        const f = fixture(root, page, variant, theme);
        const css = (read(root, 'app.wxss') + '\n' + read(root, f.route + '.wxss')).replace(/(-?\d*\.?\d+)rpx\b/g, (_, n) => Number(n) * width / 750 + 'px');
        const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${ADAPTER}</style>${order === 'before' ? `<style>${DEFAULTS}</style>` : ''}<style>${css}</style>${order === 'after' ? `<style>${DEFAULTS}</style>` : ''}</head><body><page>${f.html}</page></body></html>`;
        // A fixed CSS viewport prevents mobile auto-shrink from enlarging innerWidth
        // to the overflowing content and accidentally turning the regression green.
        await cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
        await evaluate(`document.open();document.write(${JSON.stringify(html)});document.close();`);
        await evaluate('document.fonts.ready.then(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))');
        const measurements = await evaluate('(' + measure.toString() + ')()');
        const result = { id, page, variant, width, theme, order, ...measurements, scrollProbes: [] };
        // Visit every vertical scrollport so offscreen staff/image controls also
        // receive rect, nowrap, disabled and collision assertions in a visible state.
        const ports = await evaluate(`Array.from(document.querySelectorAll('scroll-view[data-scroll="y"],.modal-box,.team-modal,.player-modal')).map((e,i)=>{e.dataset.probe=i;return {i,extent:e.scrollHeight-e.clientHeight,step:Math.max(1,e.clientHeight*.75)}}).filter(p=>p.extent>1)`);
        for (const port of ports) {
          for (let top = Math.min(port.step, port.extent); top <= port.extent; top = Math.min(top + port.step, port.extent)) {
            await evaluate(`document.querySelector('[data-probe="${port.i}"]').scrollTop=${top}`);
            const m = await evaluate('(' + measure.toString() + ')()');
            result.scrollProbes.push({ port: port.i, scrollTop: top, ...m });
            result.errors.push(...m.errors.map(e => `scrollport ${port.i}@${top}: ${e}`));
            if (top === port.extent) break;
          }
          await evaluate(`document.querySelector('[data-probe="${port.i}"]').scrollTop=0`);
        }
        // CDP pointer clicks select real WXML controls. Bridge their handler/dataset
        // to the unchanged production Page VM, then render its actual next state.
        result.interactions = [];
        if (!only && width === 375 && order === 'after' && ((page === 'match-live' && variant === 'manual') || (page === 'roster' && variant === 'base') || (page === 'schedule' && variant === 'staff'))) {
          await evaluate(`document.addEventListener('click',e=>{const t=e.target.closest('[data-handler]');if(t&&!t.disabled)window.__action={handler:t.dataset.handler,dataset:{...t.dataset}}});`);
          async function click(selector, verify) {
            const point = await evaluate(`(()=>{window.__action=null;const e=document.querySelector(${JSON.stringify(selector)});if(!e)throw Error('Missing click target');e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()`);
            await cdp('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', clickCount: 1, ...point });
            await cdp('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', clickCount: 1, ...point });
            const action = await evaluate('window.__action'); assert.ok(action, 'Pointer click did not reach ' + selector);
            const data = f.dispatch(action); verify(data);
            await evaluate(`document.querySelector('page').innerHTML=${JSON.stringify(f.html)};window.scrollTo(0,0)`);
            const m = await evaluate('(' + measure.toString() + ')()');
            result.interactions.push({ selector, action, data, measurements: m });
            result.errors.push(...m.errors.map(e => 'after ' + action.handler + ': ' + e));
          }
          if (page === 'match-live') {
            await click('.timeout-btn[data-side="home"]', d => { assert.strictEqual(d.timeoutCountdown.side, 'home'); assert.strictEqual(d.timeoutCountdown.text, '01:00'); assert.strictEqual(d.match.clock.running, false); assert.strictEqual(f.timerCount(), 1); });
            await click('.timeout-btn[data-side="away"]', d => { assert.strictEqual(d.timeoutCountdown.side, 'away'); assert.strictEqual(d.timeoutCountdown.text, '01:00'); assert.strictEqual(d.match.timeouts.length, 2); assert.strictEqual(f.timerCount(), 1); });
            await click('.timeout-timer', d => { assert.strictEqual(d.timeoutCountdown.state, 'idle'); assert.strictEqual(f.timerCount(), 0); });
            await click('.timeout-btn[data-side="home"]', d => { assert.strictEqual(d.timeoutCountdown.side, 'home'); assert.strictEqual(f.timerCount(), 1); });
            await click('.clock-start', d => { assert.strictEqual(d.timeoutCountdown.state, 'idle'); assert.strictEqual(d.match.clock.running, true); assert.strictEqual(f.timerCount(), 1); });
            await click('.clock-stop', d => assert.strictEqual(f.timerCount(), 0));
            await click('.clock-start', d => assert.strictEqual(d.match.clock.running, true));
            await click('.clock-stop', d => assert.strictEqual(d.match.clock.pauseReason, 'manual'));
            await click('[data-type="2pm"]', d => assert.strictEqual(d.homeScore, 2));
            await click('.events-head .undo-btn', d => { assert.strictEqual(d.homeScore, 0); assert.strictEqual(d.match.events.length, 0); });
            await click('.sub-btn', d => assert.strictEqual(d.showSubModal, true));
            await click('[data-handler="onPickSubOut"]', d => assert.ok(d.subOutId));
            await click('[data-handler="onPickSubIn"]', d => assert.ok(d.subInId));
            await click('button.modal-btn', d => assert.strictEqual(d.showSubModal, false));
          } else if (page === 'roster') {
            await click('.tc-head', d => assert.strictEqual(d.teams[0].expanded, true));
            await click('.tc-head', d => assert.strictEqual(d.teams[0].expanded, false));
            await click('.tc-edit', d => assert.strictEqual(d.showTeamEditModal, true));
            await click('.team-cancel', d => assert.strictEqual(d.showTeamEditModal, false));
          } else {
            f.dispatch({ handler: 'onStaffInput', dataset: { kind: 'referees' }, detail: { value: '布局测试裁判' } });
            await click('.staff-add-btn', d => assert.strictEqual(d.form.referees.length, 1));
          }
          // Restore the original scenario for the canonical screenshot.
          await evaluate(`document.querySelector('page').innerHTML=${JSON.stringify(fixture(root, page, variant, theme).html)};window.scrollTo(0,0)`);
        }
        results.push(result); manifest.scenarios.push({ id, data: fixture(root, page, variant, theme).data, native: f.native });
        fs.writeFileSync(path.join(out, 'measurements.json'), JSON.stringify(results, null, 2));
        const base = variant === 'base' || page === 'match-live' && variant === 'manual';
        if (width === 375 && order === 'after' && ((base && theme === 'theme-v2') || page === 'match-live' && variant === 'manual')) {
          const shot = await cdp('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
          fs.writeFileSync(path.join(out, `${page}-${variant}-${theme}.png`), Buffer.from(shot.data, 'base64'));
          if (page === 'match-live') fs.writeFileSync(path.join(out, `after-match-live-${theme === 'theme-v1' ? 'v1' : 'v2'}.png`), Buffer.from(shot.data, 'base64'));
          fs.writeFileSync(path.join(out, `${page}-${variant}-${theme}.html`), html);
        }
        if (page === 'match-live' && width === 375 && order === 'after' && ['idle', 'running', 'stacked', 'overtime', 'overtime-long', 'late-q4'].includes(variant)) {
          const shot = await cdp('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
          fs.writeFileSync(path.join(out, `${page}-${variant}-${theme}.png`), Buffer.from(shot.data, 'base64'));
        }
        if (page === 'match-live' && order === 'after' && (width === 375 || width === 320 && theme === 'theme-v1' && variant === 'countdown-home')) {
          const names = { 'countdown-home': theme === 'theme-v1' ? 'v1-counting' : null, 'countdown-warning': theme === 'theme-v1' ? 'v1-warn' : null, 'countdown-away': theme === 'theme-v2' ? 'v2-counting' : null, 'countdown-expired': theme === 'theme-v1' ? 'v1-expired-flash' : 'v2-expired-flash', 'stacked-timeout': theme === 'theme-v1' ? 'v1-stacked-with-timeout' : null };
          const name = width === 320 ? 'v1-320-counting' : names[variant];
          if (name) {
            // Sample the running native CSS animation at both ends, then capture its red peak.
            if (variant === 'countdown-expired') {
              result.flashSamples = await evaluate(`(()=>{const e=document.querySelector('.timeout-timer'), a=e.getAnimations()[0];a.pause();const sample=t=>{a.currentTime=t;const s=getComputedStyle(e);return {background:s.backgroundColor,border:s.borderColor,shadow:s.boxShadow}};const low=sample(0),peak=sample(600);return {low,peak}})()`);
              assert.notDeepStrictEqual(result.flashSamples.low, result.flashSamples.peak, 'red pulse must change actual rendered properties');
            }
            const shot = await cdp('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
            const verified = path.join(out, 'verified'); fs.mkdirSync(verified, { recursive: true });
            fs.writeFileSync(path.join(verified, name + '.png'), Buffer.from(shot.data, 'base64'));
          }
        }
        if (result.errors.length && !fs.existsSync(path.join(out, id + '.png'))) {
          const shot = await cdp('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }); fs.writeFileSync(path.join(out, id + '.png'), Buffer.from(shot.data, 'base64'));
        }
        console.log(`${result.errors.length ? 'FAIL' : 'PASS'} ${id} scroll=${measurements.scrollWidth} core=${measurements.core?.bottom ?? '-'} probes=${result.scrollProbes.length} ${result.errors.join('; ')}`);
      }
    }
    if (!results.length) throw new Error('No scenarios selected');
    // Injection order must not change the physical clock geometry in any live state.
    const dualOrder = [];
    for (const after of results.filter(r => r.page === 'match-live' && r.order === 'after')) {
      const before = results.find(r => r.id === after.id.replace(/-after$/, '-before'));
      const equal = JSON.stringify(before.liveLayout) === JSON.stringify(after.liveLayout);
      dualOrder.push({ page: after.page, variant: after.variant, width: after.width, theme: after.theme, equal });
      if (!equal) after.errors.push('clock layout changes with style:v2 injection order');
    }
    fs.writeFileSync(path.join(out, 'live-dual-order.json'), JSON.stringify(dualOrder, null, 2));
    const rowHeights = [];
    for (const r of results.filter(r => r.page === 'match-live')) {
      const idle = results.find(i => i.page === r.page && i.variant === 'idle' && i.width === r.width && i.theme === r.theme && i.order === r.order);
      if (!idle) continue;
      const delta = r.liveLayout.timeouts.height - idle.liveLayout.timeouts.height;
      rowHeights.push({ id: r.id, rowHeight: r.liveLayout.timeouts.height, idleRowHeight: idle.liveLayout.timeouts.height, delta });
      if (Math.abs(delta) > .01) r.errors.push('timeout row height changed from idle: ' + delta);
    }
    fs.writeFileSync(path.join(out, 'timeout-row-heights.json'), JSON.stringify(rowHeights, null, 2));
    const coreHeightCauses = [];
    for (const active of results.filter(r => r.page === 'match-live' && ['countdown-home', 'countdown-warning', 'countdown-away', 'countdown-expired', 'stacked-timeout'].includes(r.variant))) {
      const idle = results.find(r => r.page === active.page && r.variant === 'idle' && r.width === active.width && r.theme === active.theme && r.order === active.order);
      if (!idle) continue;
      const a = active.liveLayout, b = idle.liveLayout, delta = a.coreBottom - b.coreBottom;
      const feedbackAddition = a.feedback.height + a.feedback.marginTop;
      const stable = ['board', 'timeouts', 'controls', 'eventHeader'].every(k => JSON.stringify(a[k]) === JSON.stringify(b[k])) && a.eventKeysBottom === b.eventKeysBottom;
      coreHeightCauses.push({ id: active.id, idleCoreBottom: b.coreBottom, activeCoreBottom: a.coreBottom, delta, feedbackHeight: a.feedback.height, feedbackMarginTop: a.feedback.marginTop, feedbackAddition, boardAndRowsUnchanged: stable });
      if (!stable || Math.abs(delta - feedbackAddition) > .02) active.errors.push('core height delta must come only from existing feedback strip');
    }
    fs.writeFileSync(path.join(out, 'core-height-causes.json'), JSON.stringify(coreHeightCauses, null, 2));
    fs.writeFileSync(path.join(out, 'measurements.json'), JSON.stringify(results, null, 2));
    if (!only) {
      const figures = pages.map(page => {
        const variant = page === 'match-live' ? 'manual' : 'base';
        const png = fs.readFileSync(path.join(out, `${page}-${variant}-theme-v2.png`)).toString('base64');
        return `<figure><figcaption>${page} · V2 · 375px</figcaption><img width="375" height="724" src="data:image/png;base64,${png}"></figure>`;
      }).join('');
      await cdp('Emulation.setDeviceMetricsOverride', { width: 1500, height: 1508, deviceScaleFactor: 1, mobile: false });
      await evaluate(`document.open();document.write(${JSON.stringify('<!doctype html><style>html,body{margin:0}body{display:grid;grid-template-columns:repeat(4,375px)}figure{margin:0}figcaption{height:30px;line-height:30px;font:14px/30px sans-serif;text-align:center}img{display:block}</style>' + figures)});document.close();`);
      await evaluate('Promise.all(Array.from(document.images).map(i=>i.decode()))');
      const shot = await cdp('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
      fs.writeFileSync(path.join(out, 'all-8-pages.png'), Buffer.from(shot.data, 'base64'));
    }
    fs.writeFileSync(path.join(out, 'button-audit.json'), JSON.stringify(auditButtons(root), null, 2));
    const failed = results.filter(r => r.errors.length);
    Object.assign(manifest, { endedAt: new Date().toISOString(), count: results.length, failed: failed.length, interactionCount: results.reduce((n, r) => n + r.interactions.length, 0), liveDualOrderPairs: dualOrder.length, baseScenes: results.filter(r => r.order === 'after' && (r.variant === 'base' || r.page === 'match-live' && r.variant === 'manual')).length });
    fs.writeFileSync(path.join(out, 'manifest.json'), JSON.stringify(manifest, null, 2));
    console.log(`RESULT ${results.length - failed.length}/${results.length} passed; ${manifest.baseScenes} base scenarios; evidence ${out}`);
    process.exitCode = failed.length ? 1 : 0;
  } finally {
    try { await send('Browser.close'); } catch {} child.kill();
    await new Promise(resolve => child.exitCode !== null ? resolve() : child.once('exit', resolve));
    fs.rmSync(profile, { recursive: true, force: true });
  }
}
main().catch(e => { console.error(e.stack); process.exitCode = 1; });
