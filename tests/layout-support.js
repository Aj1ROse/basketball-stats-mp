// Dependency-free WXML adapter and CSS cascade audit shared by the two layout gates.
// This is a test harness: production Page modules run unchanged in an isolated wx VM.
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');
const DEFAULTS = `button { position: relative; display: block; box-sizing: border-box; font-size: 18px; text-align: center; line-height: 2.55555556; border-radius: 5px; overflow: hidden; }
button:not([size='mini']) { width: 184px; margin-left: auto; margin-right: auto; padding: 8px 24px; font-weight: 700; font-size: 17px; }
button[size='mini'] { display: inline-block; line-height: 2.3; font-size: 13px; padding: 0 1.34em; }`;
const read = (root, file) => fs.readFileSync(path.join(root, file), 'utf8');
function parseWxml(source) {
  const root = { tag: 'root', attrs: {}, children: [] }, stack = [root];
  const tokens = source.match(/<!--[\s\S]*?-->|<\/?[\w-]+(?:"[^"]*"|'[^']*'|[^'">])*>|[^<]+/g) || [];
  for (const raw of tokens) {
    if (raw.startsWith('<!--')) continue;
    if (raw.startsWith('</')) { stack.pop(); continue; }
    if (!raw.startsWith('<')) { stack.at(-1).children.push({ text: raw }); continue; }
    const tag = raw.match(/^<([\w-]+)/)[1], attrs = {};
    for (const m of raw.slice(tag.length + 1).matchAll(/([\w:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'))?/g)) attrs[m[1]] = m[2] ?? m[3] ?? '';
    const node = { tag, attrs, children: [], parent: stack.at(-1) };
    stack.at(-1).children.push(node);
    if (!/\/\s*>$/.test(raw) && !['input', 'image', 'import'].includes(tag)) stack.push(node);
  }
  return root;
}
function walk(node, fn) { if (node.tag) fn(node); (node.children || []).forEach(n => walk(n, fn)); }
const escape = x => String(x ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
function evaluate(expr, data) {
  // Expressions come only from this repository's trusted WXML, never network input.
  return Function('d', `with(d){return (${expr})}`)(data);
}
function interpolate(str, data) { return str.replace(/{{([\s\S]*?)}}/g, (_, e) => String(evaluate(e, data) ?? '')); }
function renderWxml(root, route, data) {
  const tree = parseWxml(read(root, route + '.wxml'));
  const templates = {};
  walk(parseWxml(read(root, 'templates/theme-toggle.wxml')), n => { if (n.tag === 'template' && n.attrs.name) templates[n.attrs.name] = n; });
  function siblings(nodes, scope) {
    let branch = false;
    return nodes.map(n => {
      if (n.text !== undefined) return escape(interpolate(n.text, scope));
      const a = n.attrs;
      // wx:for binds item/index before evaluating wx:if on the same node.
      if (a['wx:for']) return element(n, scope);
      if (a['wx:if']) { branch = !!evaluate(a['wx:if'].slice(2, -2), scope); if (!branch) return ''; }
      else if (a['wx:elif']) { if (branch) return ''; branch = !!evaluate(a['wx:elif'].slice(2, -2), scope); if (!branch) return ''; }
      else if ('wx:else' in a) { if (branch) return ''; branch = true; }
      else branch = false;
      return element(n, scope);
    }).join('');
  }
  function element(n, scope, loop = false) {
    const a = n.attrs;
    if (a['wx:for'] && !loop) return Array.from(evaluate(a['wx:for'].slice(2, -2), scope) || []).map((item, index) => {
      const d = { ...scope, [a['wx:for-item'] || 'item']: item, [a['wx:for-index'] || 'index']: index };
      if (a['wx:if'] && !evaluate(a['wx:if'].slice(2, -2), d)) return '';
      return element(n, d, true);
    }).join('');
    if (n.tag === 'import') return '';
    if (n.tag === 'template') return siblings(templates[a.is].children, scope);
    if (n.tag === 'block' || n.tag === 'root') return siblings(n.children, scope);
    const tag = n.tag === 'image' ? 'img' : n.tag;
    let attributes = '';
    for (const [key, value] of Object.entries(a)) {
      if (/^wx:|^(bind|catch)|^(placeholder-class|mode|range|enable-flex)$/.test(key)) continue;
      const v = interpolate(value, scope);
      if (key === 'disabled') { if (v === 'true') attributes += ' disabled'; continue; }
      attributes += ` ${key}="${escape(v)}"`;
    }
    const event = a.bindtap || a.catchtap;
    if (event) attributes += ` data-handler="${event}"`;
    if (n.tag === 'scroll-view') attributes += ` data-scroll="${a['scroll-x'] === 'true' ? 'x' : 'y'}"`;
    return `<${tag}${attributes}>${siblings(n.children, scope)}${['input', 'img'].includes(tag) ? '' : `</${tag}>`}`;
  }
  return siblings(tree.children, data);
}
// Parse actual declarations, including rules inside @media. Keyframes cannot match elements.
function cssRules(css) {
  css = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = [];
  function blocks(s) {
    let pos = 0;
    while (pos < s.length) {
      const open = s.indexOf('{', pos); if (open < 0) break;
      let depth = 1, end = open + 1;
      while (depth && end < s.length) { if (s[end] === '{') depth++; if (s[end] === '}') depth--; end++; }
      const selector = s.slice(pos, open).trim(), body = s.slice(open + 1, end - 1);
      if (selector.startsWith('@media')) blocks(body);
      else if (!selector.startsWith('@')) {
        const props = {};
        for (const part of body.split(/;(?![^()]*\))/)) {
          const colon = part.indexOf(':'); if (colon < 0) continue;
          const k = part.slice(0, colon).trim(), v = part.slice(colon + 1).trim(); props[k] = v;
          if (k === 'margin' || k === 'padding') {
            const v4 = v.split(/\s+/); ['top', 'right', 'bottom', 'left'].forEach((side, i) => { props[k + '-' + side] = v4[i] || v4[(i + 2) % 4] || v4[0]; });
          }
        }
        selector.split(',').forEach(sel => rules.push({ selector: sel.trim(), props }));
      }
      pos = end;
    }
  }
  blocks(css); return rules;
}
function specificity(selector) {
  let s = selector.replace(/:not\(([^()]*)\)/g, ' $1');
  const a = (s.match(/#[\w-]+/g) || []).length;
  const b = (s.match(/\.[\w-]+|\[[^\]]+\]|:(?!:)[\w-]+(?:\([^)]*\))?/g) || []).length;
  s = s.replace(/#[\w-]+|\.[\w-]+|\[[^\]]+\]|::?[\w-]+(?:\([^)]*\))?/g, ' ');
  return [a, b, (s.match(/(?:^|[\s>+~])(?:[a-z][\w-]*)/gi) || []).length + (selector.match(/::[\w-]+/g) || []).length];
}
const compare = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
function matches(node, selector) {
  if (selector.includes('::')) return false;
  const parts = selector.trim().split(/\s+(?![^\[]*\])(?![^()]*\))/);
  function simple(n, s) {
    if (!n || !n.tag) return false;
    let ok = true;
    s = s.replace(/:not\(([^()]*)\)/g, (_, inner) => { if (simple(n, inner)) ok = false; return ''; });
    s = s.replace(/\[([\w-]+)(?:=['"]?([^'"\]]+)['"]?)?\]/g, (_, k, v) => { if (!(k in n.attrs) || (v !== undefined && n.attrs[k] !== v)) ok = false; return ''; });
    if (s.includes(':')) return false;
    const type = s.match(/^[\w-]+/); if (type && type[0] !== n.tag) return false;
    const cls = (n.attrs.class || '').replace(/{{[\s\S]*?}}/g, '').split(/\s+/);
    return ok && [...s.matchAll(/\.([\w-]+)/g)].every(m => cls.includes(m[1]));
  }
  if (!simple(node, parts.pop())) return false;
  let p = node.parent;
  while (parts.length) { const part = parts.pop(); while (p && !simple(p, part)) p = p.parent; if (!p) return false; p = p.parent; }
  return true;
}
function cascade(node, rules) {
  const result = {};
  rules.forEach((r, index) => {
    if (!matches(node, r.selector)) return;
    for (const [prop, value] of Object.entries(r.props)) {
      const spec = specificity(r.selector), old = result[prop];
      if (!old || compare(spec, old.specificity) >= 0) result[prop] = { value, selector: r.selector, specificity: spec, index };
    }
  });
  return result;
}
function auditButtons(root) {
  const app = read(root, 'app.wxss'), pages = JSON.parse(read(root, 'app.json')).pages;
  return pages.flatMap(route => {
    const nodes = []; walk(parseWxml(read(root, route + '.wxml')), n => { if (n.tag === 'button') nodes.push(n); });
    return nodes.map(n => ({ page: route.split('/')[1], classes: n.attrs.class, size: n.attrs.size || 'default',
      orders: ['before', 'after'].map(order => ({ order, properties: cascade(n, cssRules(order === 'before' ? DEFAULTS + app + read(root, route + '.wxss') : app + read(root, route + '.wxss') + DEFAULTS)) })) }));
  });
}
function staticGate(root) {
  const rules = cssRules(read(root, 'app.wxss'));
  const reset = rules.find(r => r.selector.includes('button:not(') && compare(specificity(r.selector), [0, 1, 1]) > 0);
  assert.ok(reset, 'A1: non-mini reset must beat (0,1,1)');
  ['width', 'min-width', 'max-width', 'margin', 'padding', 'box-sizing', 'font-size', 'font-weight', 'line-height', 'border-radius'].forEach(p => assert.ok(reset.props[p] !== undefined, 'A1 reset missing ' + p));
  const audit = auditButtons(root); assert.ok(audit.length > 0);
  for (const b of audit) for (const o of b.orders) {
    const p = o.properties, label = b.page + '/' + b.classes + '/' + o.order;
    assert.ok(p.width && p.width.value !== '184px', 'A2 width falls back: ' + label);
    ['width', 'min-width', 'max-width', 'padding-left', 'padding-right', 'margin-left', 'margin-right', 'box-sizing'].forEach(k => assert.ok(p[k] && compare(p[k].specificity, [0, 1, 1]) > 0, 'A2 unresolved author property ' + k + ': ' + label));
    assert.ok(![p['margin-left'].value, p['margin-right'].value].includes('auto'), 'A2 auto margin ' + label);
    assert.strictEqual(p['box-sizing'].value, 'border-box');
  }
  const n = { tag: 'view', attrs: { class: 'app-root theme-v2' } }, p = cascade(n, rules);
  for (const [k, v] of Object.entries({ width: '100%', 'max-width': '100%', 'box-sizing': 'border-box', 'overflow-x': 'hidden' })) assert.strictEqual(p[k]?.value, v, 'A3 .app-root ' + k);
  return audit;
}
function fixture(root, page, variant, theme) {
  const memory = {}, native = [], cache = new Map(), timers = new Map(); let definition, timerId = 0, now = Date.parse('2026-12-01T10:00:00Z');
  const wx = new Proxy({ getStorageSync: k => memory[k], setStorageSync: (k, v) => { memory[k] = v; } }, { get: (t, k) => t[k] || (o => { native.push({ method: k, options: o }); }) });
  class TestDate extends Date { constructor(...args) { super(...(args.length ? args : [now])); } static now() { return now; } }
  const advance = ms => { now += ms; [...timers.values()].forEach(fn => fn()); };
  const context = vm.createContext({ wx, Page: d => { definition = d; }, console, Date: TestDate, setInterval: fn => { const id = ++timerId; timers.set(id, fn); return id; }, clearInterval: id => timers.delete(id), setTimeout: () => 1, clearTimeout() {} });
  function load(file) {
    file = path.resolve(file); if (!path.extname(file)) file += '.js';
    if (cache.has(file)) return cache.get(file).exports;
    const mod = { exports: {} }; cache.set(file, mod);
    vm.runInContext(`(function(require,module,exports){${fs.readFileSync(file, 'utf8')}\n})`, context, { filename: file })(s => load(path.resolve(path.dirname(file), s)), mod, mod.exports);
    return mod.exports;
  }
  const storage = load(path.join(root, 'utils/storage.js')), auth = load(path.join(root, 'utils/auth.js')), stats = load(path.join(root, 'utils/stats.js'));
  storage.resetToSeedData(); auth.switchToAdmin(auth.getPasscode()); memory.bball_theme_v1 = theme;
  const long = variant === 'long' || variant === 'sub-long';
  if (long) {
    const teams = storage.getTeams(); teams.forEach((t, i) => { t.name = '成都信息工程大学篮球联赛超级长球队名称' + i; t.players.forEach(p => { p.name = '欧阳篮球球员超长姓名ABCDEFGHIJK'; p.number = '999'; }); }); storage.saveTeams(teams);
    const games = storage.getMatches(); games.forEach(m => { m.homeTeam.name = teams[0].name; m.awayTeam.name = teams[1].name; [...m.homeTeam.players, ...m.awayTeam.players].forEach(p => { p.name = '欧阳篮球球员超长姓名ABCDEFGHIJK'; p.number = '999'; }); }); storage.saveMatches(games);
  }
  if (variant === 'empty') storage.clearAllData();
  let liveId;
  if (page === 'match-live') {
    const teams = storage.getTeams(), m = { id: 'layout-live', title: '布局回归比赛', date: '2026-12-01', status: 'live', currentQuarter: 'Q1', homeTeam: { ...teams[0] }, awayTeam: { ...teams[1] }, events: [] };
    const renamed = stats.normalizeLiveMatch(m); renamed.clock.pauseReason = variant === 'idle' ? 'idle' : 'manual'; renamed.clock.remainingSeconds = 587;
    storage.saveMatches([renamed]); liveId = m.id;
  }
  const route = `pages/${page}/${page}`; load(path.join(root, route + '.js'));
  const p = { ...definition, data: JSON.parse(JSON.stringify(definition.data)), setData(patch, callback) { for (const [k, v] of Object.entries(patch)) { const parts = k.replace(/\[(\d+)\]/g, '.$1').split('.'); let t = this.data; for (const part of parts.slice(0, -1)) t = t[part] || (t[part] = {}); t[parts.at(-1)] = v; } if (callback) callback(); } };
  const tap = dataset => ({ currentTarget: { dataset } });
  p.onLoad?.({ id: liveId || 'match_seed_1', teamId: 'team_thunder', playerId: 'rp_3', scheduleId: variant === 'empty' ? '' : 'sch_seed_1' }); p.onShow?.();
  if (page === 'match-live') {
    if (variant === 'running') p.onStartClock();
    if (['foul', 'ban', 'stacked'].includes(variant)) { for (let i = 0; i < (variant === 'foul' ? 1 : 5); i++) p.onRecordEvent(tap({ type: 'pf' })); }
    if (variant === 'expired' || variant === 'stacked') { p.data.match.clock.remainingSeconds = 0; p.data.match.clock.expired = true; p.data.match.clock.pauseReason = 'expired'; storage.upsertMatch(p.data.match); p.loadAndCompute(); }
    if (variant.startsWith('sub')) { p.onOpenSubstitution(); p.onPickSubOut(tap({ id: p.data.subCourt[0].id })); if (p.data.subBench[0]) p.onPickSubIn(tap({ id: p.data.subBench[0].id })); if (variant === 'sub-add') p.onOpenAddModal(); }
    if (variant === 'timeout') p.onTimeout(tap({ side: 'home' }));
    if (variant.startsWith('countdown-') || variant === 'stacked-timeout') {
      if (variant === 'stacked-timeout') {
        for (const side of ['home', 'away']) {
          p.onSwitchSide(tap({ side }));
          for (let i = 0; i < 5; i++) p.onRecordEvent(tap({ type: 'pf' }));
        }
        p.onSwitchSide(tap({ side: 'home' }));
      }
      p.onTimeout(tap({ side: variant.includes('away') ? 'away' : 'home' }));
      advance(variant.includes('warning') ? 51000 : variant.includes('expired') ? 60000 : variant.includes('away') ? 25000 : 12000);
    }
    if (variant === 'overtime') p.onSwitchQuarter(tap({ quarter: 'OT2' }));
    if (variant === 'overtime-long') p.onSwitchQuarter(tap({ quarter: 'OT12' }));
    if (variant === 'late-q4') { p.onSwitchQuarter(tap({ quarter: 'Q4' })); p.data.match.clock.remainingSeconds = 120; storage.upsertMatch(p.data.match); p.loadAndCompute(); }
  }
  if (page === 'schedule' && variant.startsWith('staff')) { p.onOpenCreateModal(); if (variant === 'staff-full') p.setData({ 'form.referees': ['裁判张三', '裁判李四', '裁判王五'], 'form.scorers': ['记录员甲', '记录员乙'] }); }
  if (page === 'roster') {
    if (variant === 'expanded' || long) p.data.teams.forEach(t => p.onToggleTeam(tap({ id: t.id })));
    if (variant.startsWith('logo')) { p.onOpenTeamEdit(tap({ id: p.data.teams[0].id })); p.setData({ 'teamEditForm.logo': 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"></svg>', imageBusy: variant === 'logo-busy', editLogoFailed: true }); }
  }
  if (page === 'leaderboard' && variant === 'modal') p.onOpenPlayer(tap({ index: 0 }));
  if (page === 'player-profile' && variant === 'edit') p.onOpenEdit();
  const data = JSON.parse(JSON.stringify(p.data));
  return { route, data, native, html: renderWxml(root, route, data), timerCount: () => timers.size, advance(ms) { advance(ms); return this.refresh(); }, refresh() {
    this.data = JSON.parse(JSON.stringify(p.data)); this.html = renderWxml(root, route, this.data); return this.data;
  }, dispatch(action) {
    assert.strictEqual(typeof p[action.handler], 'function', 'Unknown Page handler ' + action.handler);
    p[action.handler]({ currentTarget: { dataset: action.dataset }, detail: action.detail || {} });
    return this.refresh();
  } };
}
// Only component semantics, no business geometry. rpx conversion happens separately.
const ADAPTER = `html,body{margin:0;padding:0;width:100%;min-height:100%;}page,view,scroll-view,picker{display:block;}page{min-height:100vh;}text{display:inline;}input{display:block;background:transparent;border:0;font:inherit;}button{font-family:inherit;border:0;}scroll-view[data-scroll="x"]{overflow-x:auto;}scroll-view[data-scroll="y"]{overflow-y:auto;}img{display:block;object-fit:cover;}*{transition-duration:0s!important;}`;
module.exports = { DEFAULTS, ADAPTER, read, parseWxml, walk, renderWxml, cssRules, specificity, compare, matches, cascade, auditButtons, staticGate, fixture };
