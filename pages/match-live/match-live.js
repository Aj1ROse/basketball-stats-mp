const theme = require('../../utils/theme');
const storage = require('../../utils/storage');
const stats = require('../../utils/stats');
const auth = require('../../utils/auth');
const toast = (title) => wx.showToast({ title, icon: 'none' });
const CLOCK_LABELS = { idle: '待开球', manual: '手动停表', foul: '犯规停表', timeout_home: '主队暂停', timeout_away: '客队暂停', expired: '本节时间到', finished: '比赛已结束' };

Page({
  data: {
    theme: 'theme-v1', isAdmin: false, matchId: '', match: null,
    quarters: stats.QUARTERS, activeSide: 'home', selectedPlayerId: '', selectedPlayer: null,
    homeScore: 0, awayScore: 0, homeQuarterFouls: 0, awayQuarterFouls: 0,
    homeBonus: false, awayBonus: false, homeFoulDots: [], awayFoulDots: [],
    homeTimeout: {}, awayTimeout: {}, clockText: '10:00', clockStatus: '待开球',
    timeoutCountdown: stats.advanceTimeoutCountdown(null),
    nextQuarter: 'Q2', isOvertime: false, timeoutNote: '', activePlayers: [], recentEvents: [], totalRecords: 0, lastFlash: '',
    showSubModal: false, subOutId: '', subInId: '', subCourt: [], subBench: [],
    showAddModal: false, newPlayerNum: '', newPlayerName: ''
  },
  onToggleTheme() { theme.togglePageTheme(this, {}); },
  onLoad(options = {}) {
    this._unloaded = false;
    theme.syncPageTheme(this, {});
    this.setData({ matchId: options.id || '' });
  },
  onShow() {
    theme.syncPageTheme(this, {});
    this.clearClockTimer(); this.clearTimeoutTimer(); this._visible = true;
    this.setData({ isAdmin: auth.isAdmin() });
    if (!auth.isAdmin()) {
      toast('普通用户仅支持查看战报');
      wx.redirectTo({ url: `/pages/match-detail/match-detail?id=${this.data.matchId}` }); return;
    }
    this.loadAndCompute(); this.mountClockTimer(); this.mountTimeoutTimer();
  },
  onHide() { this.clearTimeoutTimer(); this.releaseClock(); this._visible = false; },
  onUnload() { this.clearTimeoutTimer(); this.releaseClock(); this._visible = false; this._unloaded = true; },
  clearTimeoutTimer() {
    this._timeoutGeneration = (this._timeoutGeneration || 0) + 1;
    if (this._timeoutTimer !== undefined && this._timeoutTimer !== null) clearInterval(this._timeoutTimer);
    this._timeoutTimer = null;
  },
  mountTimeoutTimer() {
    this.clearTimeoutTimer();
    if (!auth.isAdmin() || this._unloaded || this._visible === false || !this.data.match || this.data.match.status !== 'live' || !['counting', 'warning'].includes(this.data.timeoutCountdown.state)) return;
    const generation = this._timeoutGeneration;
    this._timeoutTimer = setInterval(() => {
      if (generation !== this._timeoutGeneration) return;
      if (!auth.isAdmin() || this._unloaded || this._visible === false) { this.clearTimeoutTimer(); return; }
      this.loadAndCompute();
      if (!['counting', 'warning'].includes(this.data.timeoutCountdown.state)) this.clearTimeoutTimer();
    }, 250);
  },
  onDismissTimeout() {
    if (!auth.requireAdmin('结束暂停计时') || this._unloaded || !this.data.match) return;
    this.clearTimeoutTimer();
    this.persist({ ...this.currentClockMatch(), timeoutCountdown: null });
  },
  clearClockTimer() {
    if (this._clockTimer !== undefined && this._clockTimer !== null) clearInterval(this._clockTimer);
    this._clockTimer = null;
  },
  releaseClock() {
    this.clearClockTimer();
    if (!auth.isAdmin() || this._unloaded || !this.data.match) return;
    const saved = storage.getMatchById(this.data.matchId);
    if (!saved || saved.status !== 'live') return;
    const match = stats.normalizeLiveMatch(saved);
    match.clock = stats.advanceClock(match.clock, Date.now());
    storage.upsertMatch(match); this.setData({ match });
  },
  mountClockTimer() {
    this.clearClockTimer();
    if (!auth.isAdmin() || this._unloaded || this._visible === false || !this.data.match || !this.data.match.clock.running || this.data.match.status !== 'live') return;
    this._clockTimer = setInterval(() => this.tickClock(), 1000);
  },
  tickClock() {
    if (!auth.isAdmin() || this._unloaded || this._visible === false) { this.clearClockTimer(); return; }
    const saved = storage.getMatchById(this.data.matchId);
    if (!saved || saved.status !== 'live') { this.clearClockTimer(); return; }
    const match = stats.normalizeLiveMatch(saved);
    match.clock = stats.advanceClock(match.clock, Date.now());
    storage.upsertMatch(match); this.loadAndCompute();
    if (!match.clock.running) this.clearClockTimer();
  },
  loadAndCompute() {
    const raw = storage.getMatchById(this.data.matchId);
    if (!raw) { this.clearClockTimer(); this.clearTimeoutTimer(); this.setData({ timeoutCountdown: stats.advanceTimeoutCountdown(null) }); toast('比赛不存在'); return; }
    const match = stats.normalizeLiveMatch(raw);
    match.clock = stats.advanceClock(match.clock, Date.now());
    if (auth.isAdmin() && JSON.stringify(match) !== JSON.stringify(raw)) storage.upsertMatch(match);
    const computed = stats.computeMatchStats(match), side = this.data.activeSide;
    const activePlayers = match.onCourt[side].map((id) => computed.playerMap[id]).filter(Boolean);
    let selectedPlayerId = this.data.selectedPlayerId;
    if (!activePlayers.some((p) => p.id === selectedPlayerId)) selectedPlayerId = activePlayers[0] ? activePlayers[0].id : '';
    const q = match.currentQuarter, fouls = computed.quarterFouls[q] || { home: 0, away: 0 };
    const enriched = new Map(computed.recentEvents.map((r) => [r.id, r]));
    const allRecords = stats.timeline(match);
    const recentEvents = allRecords.slice().reverse().filter((r) => r.kind !== 'event' || enriched.has(r.id)).slice(0, 20).map((r) => {
      if (r.kind === 'event') return { ...r, ...enriched.get(r.id), who: `#${enriched.get(r.id).playerNumber} ${enriched.get(r.id).playerName}` };
      const team = r.teamSide === 'home' ? match.homeTeam : match.awayTeam;
      if (r.kind === 'timeout') return { ...r, who: team.name, label: '请求暂停', tone: 'pause', timeText: this.formatSeconds(r.clockSeconds) };
      const out = computed.playerMap[r.outPlayerId], incoming = computed.playerMap[r.inPlayerId];
      return { ...r, who: team.name, label: `#${out ? out.number : '?'} 下 → #${incoming ? incoming.number : '?'} 上`, tone: 'sub', timeText: this.formatSeconds(r.clockSeconds) };
    });
    this.setData({ match, timeoutCountdown: match.timeoutCountdown, activePlayers, selectedPlayerId, selectedPlayer: computed.playerMap[selectedPlayerId] || null,
      homeScore: computed.homeScore, awayScore: computed.awayScore,
      homeQuarterFouls: fouls.home, awayQuarterFouls: fouls.away,
      homeBonus: fouls.home >= 5, awayBonus: fouls.away >= 5,
      homeFoulDots: Array.from({ length: 5 }, (_, i) => i < fouls.home), awayFoulDots: Array.from({ length: 5 }, (_, i) => i < fouls.away),
      homeTimeout: stats.getTimeoutState(match, 'home'), awayTimeout: stats.getTimeoutState(match, 'away'),
      clockText: this.formatSeconds(match.clock.remainingSeconds), clockStatus: match.clock.running ? '计时中' : CLOCK_LABELS[match.clock.pauseReason] || '待开球',
      nextQuarter: stats.nextQuarter(q), isOvertime: q.startsWith('OT'), quarters: q.startsWith('OT') ? ['Q1', 'Q2', 'Q3', 'Q4', q] : stats.QUARTERS,
      timeoutNote: q === 'Q1' || q === 'Q2' ? '上半场 2 次' : q === 'Q3' || q === 'Q4' ? '下半场 3 次 · 末 2 分钟 ≤2' : '每个加时 1 次',
      recentEvents, totalRecords: allRecords.length });
    if (this.data.showSubModal) this.syncSubChoices(computed);
  },
  formatSeconds(seconds) {
    return stats.formatSeconds(seconds);
  },
  persist(match, flash) {
    if (!auth.isAdmin() || this._unloaded) return;
    storage.upsertMatch(match);
    if (flash) this.setData({ lastFlash: flash });
    this.loadAndCompute(); if (!match.clock.running) this.clearClockTimer();
  },
  currentClockMatch() {
    if (!this.data.match) return null;
    const match = stats.normalizeLiveMatch(this.data.match);
    match.clock = stats.advanceClock(match.clock, Date.now()); return match;
  },
  recordMeta(match, prefix) {
    return { id: storage.uid(prefix), quarter: match.currentQuarter, timestamp: Date.now(), sequence: stats.nextSequence(match), clockSeconds: match.clock.remainingSeconds };
  },
  onStartClock() {
    if (!auth.requireAdmin('开球计时') || this._unloaded) return;
    const match = this.currentClockMatch(); if (!match || match.status !== 'live') return;
    if (match.clock.expired || match.clock.remainingSeconds <= 0) { toast('本节时间到，请切换至下一节'); return; }
    this.clearTimeoutTimer(); match.timeoutCountdown = null;
    if (!match.clock.running) match.clock = { ...match.clock, running: true, pauseReason: '', updatedAt: Date.now() };
    this.persist(match); this.mountClockTimer();
  },
  onStopClock() {
    if (!auth.requireAdmin('手动停表') || this._unloaded) return;
    const match = this.currentClockMatch(); if (!match) return;
    match.clock = { ...match.clock, running: false, pauseReason: match.clock.expired ? 'expired' : 'manual' };
    this.clearClockTimer(); this.persist(match);
  },
  onSwitchQuarter(e) {
    if (!auth.requireAdmin('切换节次') || this._unloaded) return;
    const q = e.currentTarget.dataset.quarter, match = this.data.match;
    if (!match || !stats.isQuarter(q) || q === match.currentQuarter) return;
    this.clearClockTimer(); this.clearTimeoutTimer(); this.persist({ ...match, timeoutCountdown: null, currentQuarter: q, clock: stats.createClock(q) }, `已切换至 ${q} · 待开球`);
  },
  onNextQuarter() {
    if (!auth.requireAdmin('进入下一节') || this._unloaded || !this.data.match) return;
    this.onSwitchQuarter({ currentTarget: { dataset: { quarter: stats.nextQuarter(this.data.match.currentQuarter) } } });
  },
  onTimeout(e) {
    if (!auth.requireAdmin('球队暂停') || this._unloaded) return;
    const { side } = e.currentTarget.dataset; if (!['home', 'away'].includes(side)) return;
    const match = this.currentClockMatch(); if (!match || match.status !== 'live') return;
    if (match.clock.expired) { this.persist(match); toast('本节时间到，请切换至下一节'); return; }
    const state = stats.getTimeoutState(match, side);
    if (state.remaining === 0) { this.persist(match); toast(state.message); return; }
    const record = { ...this.recordMeta(match, 'timeout'), teamSide: side };
    this.clearTimeoutTimer();
    match.timeouts = [...match.timeouts, record];
    match.timeoutCountdown = stats.createTimeoutCountdown(side, Date.now(), record.id);
    match.clock = { ...match.clock, running: false, pauseReason: `timeout_${side}` };
    this.persist(match, `${side === 'home' ? '主队' : '客队'}暂停 · 剩余 ${state.remaining - 1} 次`);
    this.mountTimeoutTimer();
  },
  onSwitchSide(e) {
    const side = e.currentTarget.dataset.side;
    if (!['home', 'away'].includes(side) || side === this.data.activeSide) return;
    this.setData({ activeSide: side, selectedPlayerId: '', selectedPlayer: null, showSubModal: false }, () => this.loadAndCompute());
  },
  onSelectPlayer(e) {
    const p = this.data.activePlayers.find((p) => p.id === e.currentTarget.dataset.id);
    this.setData({ selectedPlayerId: p ? p.id : '', selectedPlayer: p || null });
  },
  onRecordEvent(e) {
    if (!auth.requireAdmin('记录数据') || this._unloaded) return;
    const { selectedPlayerId, selectedPlayer } = this.data, match = this.currentClockMatch();
    if (!match || !selectedPlayerId || !selectedPlayer) { toast('请先选择一名球员'); return; }
    if (selectedPlayer.id !== selectedPlayerId) { toast('球员不在当前阵容，请重新选择'); this.loadAndCompute(); return; }
    const type = e.currentTarget.dataset.type, validation = stats.canRecordPlayerEvent(match, selectedPlayerId, type);
    if (!validation.ok) {
      if (match.clock.expired) this.persist(match);
      if (validation.message) toast(validation.message); return;
    }
    const p = validation.player;
    match.events = [...(Array.isArray(match.events) ? match.events : []), { ...this.recordMeta(match, 'ev'), teamSide: p.teamSide, playerId: selectedPlayerId, type }];
    if (type === 'pf') match.clock = { ...match.clock, running: false, pauseReason: 'foul' };
    this.persist(match, `已记录：${match.currentQuarter} #${p.number} ${stats.EVENT_MAP[type].label}`);
    if (type === 'pf' && p.pf + 1 >= stats.FOUL_OUT_LIMIT) toast(stats.FOUL_OUT_MESSAGE);
    try { wx.vibrateShort({ type: 'light' }); } catch (err) { /* simulator */ }
  },
  removeRecord(record) {
    if (!auth.requireAdmin('撤销记录') || this._unloaded) return;
    try {
      const next = stats.removeTimelineRecord(this.data.match, record), meta = stats.EVENT_MAP[record.type];
      if (record.kind === 'timeout' && this.data.timeoutCountdown.recordId === record.id) {
        this.clearTimeoutTimer(); next.timeoutCountdown = null;
      }
      this.persist(next, `已撤销：${record.quarter || ''} ${record.kind === 'event' ? meta ? meta.label : '无效记录' : record.kind === 'timeout' ? '球队暂停' : '换人'}`);
    } catch (err) { toast(err.message); }
  },
  onUndoLast() {
    if (!auth.requireAdmin('撤销记录') || this._unloaded || !this.data.match) return;
    const records = stats.timeline(this.data.match);
    if (!records.length) { toast('暂无可撤销的记录'); return; }
    this.removeRecord(records[records.length - 1]);
  },
  onDeleteEvent(e) {
    if (!auth.requireAdmin('删除记录') || this._unloaded || !this.data.match) return;
    const { id, kind = 'event', desc = '此条记录' } = e.currentTarget.dataset;
    wx.showModal({ title: '删除单条记录', content: `确定删除「${desc}」吗？比分、统计与暂停余量将自动重算。`, confirmColor: theme.dialogColor(true), success: (res) => {
      if (!res.confirm || this._unloaded || !auth.requireAdmin('删除记录')) return;
      const record = stats.timeline(this.data.match).find((r) => r.id === id && r.kind === kind);
      if (record) this.removeRecord(record);
    } });
  },
  onOpenDetail() { wx.navigateTo({ url: `/pages/match-detail/match-detail?id=${this.data.matchId}` }); },
  onFinishMatch() {
    if (!auth.requireAdmin('结束比赛') || this._unloaded || !this.data.match) return;
    wx.showModal({ title: '结束本场比赛', content: `当前比分 ${this.data.homeScore} : ${this.data.awayScore}，确认结束并生成战报？`, confirmColor: theme.dialogColor(), success: (res) => {
      if (!res.confirm || this._unloaded || !auth.requireAdmin('结束比赛')) return;
      const match = this.currentClockMatch();
      match.status = 'finished'; match.clock = { ...match.clock, running: false, pauseReason: 'finished' };
      this.clearClockTimer(); this.clearTimeoutTimer(); match.timeoutCountdown = null; this.persist(match);
      wx.redirectTo({ url: `/pages/match-detail/match-detail?id=${match.id}` });
    } });
  },
  syncSubChoices(computed = stats.computeMatchStats(this.data.match)) {
    const side = this.data.activeSide, ids = this.data.match.onCourt[side];
    const team = side === 'home' ? this.data.match.homeTeam : this.data.match.awayTeam;
    const players = team.players.map((p) => computed.playerMap[p.id]).filter(Boolean);
    this.setData({ subCourt: ids.map((id) => computed.playerMap[id]).filter(Boolean).map((p) => ({ ...p, picked: p.id === this.data.subOutId })),
      subBench: players.filter((p) => !ids.includes(p.id)).map((p) => ({ ...p, picked: p.id === this.data.subInId })) });
  },
  onOpenSubstitution() {
    if (!auth.requireAdmin('换人') || this._unloaded || !this.data.match) return;
    this.setData({ showSubModal: true, subOutId: '', subInId: '' }); this.syncSubChoices();
  },
  onCloseSubstitution() {
    if (!auth.requireAdmin('换人')) return;
    this.setData({ showSubModal: false, showAddModal: false, subOutId: '', subInId: '' });
  },
  onPickSubOut(e) {
    if (!auth.requireAdmin('换人')) return;
    const id = e.currentTarget.dataset.id;
    if (!this.data.showSubModal || !this.data.subCourt.some((p) => p.id === id)) return;
    this.setData({ subOutId: this.data.subOutId === id ? '' : id }); this.syncSubChoices();
  },
  onPickSubIn(e) {
    if (!auth.requireAdmin('换人')) return;
    const id = e.currentTarget.dataset.id, p = this.data.subBench.find((p) => p.id === id);
    if (!this.data.showSubModal || !p) return;
    if (p.isFouledOut) { toast('该球员已 5 犯（BAN），不可换上场'); return; }
    this.setData({ subInId: this.data.subInId === id ? '' : id }); this.syncSubChoices();
  },
  onConfirmSubstitution() {
    if (!auth.requireAdmin('换人') || this._unloaded || !this.data.showSubModal) return;
    const { subOutId, subInId, activeSide } = this.data;
    if (!subOutId || !subInId) { toast('请先选择换下与换上球员'); return; }
    try {
      const current = this.currentClockMatch(), next = stats.substitute(current, activeSide, subOutId, subInId, this.recordMeta(current, 'sub'));
      this.setData({ showSubModal: false, selectedPlayerId: this.data.selectedPlayerId === subOutId ? subInId : this.data.selectedPlayerId });
      this.persist(next, '换人完成 · 历史数据完整保留');
    } catch (err) { toast(err.message); }
  },
  // Legacy add handlers are exposed only inside the folded add-bench section.
  onOpenAddModal() {
    if (!auth.requireAdmin('新增替补') || this._unloaded) return;
    this.setData({ showAddModal: true, newPlayerNum: '', newPlayerName: '' });
  },
  onCloseAddModal() { if (auth.requireAdmin('新增替补')) this.setData({ showAddModal: false }); },
  onNewNumInput(e) { if (auth.requireAdmin('新增替补')) this.setData({ newPlayerNum: e.detail.value }); },
  onNewNameInput(e) { if (auth.requireAdmin('新增替补')) this.setData({ newPlayerName: e.detail.value }); },
  onConfirmAddPlayer() {
    if (!auth.requireAdmin('新增替补') || this._unloaded) return;
    const num = (this.data.newPlayerNum || '').trim(), name = (this.data.newPlayerName || '').trim();
    if (!num && !name) { toast('请输入号码或姓名'); return; }
    const side = this.data.activeSide, match = this.currentClockMatch(); if (!match || !['home', 'away'].includes(side)) return;
    const team = side === 'home' ? match.homeTeam : match.awayTeam;
    const newPlayer = { id: storage.uid(side), rosterPlayerId: '', number: num || String(team.players.length + 1), name: name || `${num}号球员`, position: '' };
    team.players = [...team.players, newPlayer];
    const fillsVacancy = match.onCourt[side].length < 5;
    if (fillsVacancy) {
      match.onCourt[side] = [...match.onCourt[side], newPlayer.id];
      match.initialOnCourt[side] = [...match.initialOnCourt[side], newPlayer.id];
    }
    this.setData({ showAddModal: false, selectedPlayerId: fillsVacancy ? newPlayer.id : this.data.selectedPlayerId });
    this.persist(match); toast(fillsVacancy ? '已补齐场上阵容' : '已添加到替补');
  },
  noop() {}
});
