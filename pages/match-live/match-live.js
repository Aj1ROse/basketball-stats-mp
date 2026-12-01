const theme = require('../../utils/theme');
const storage = require('../../utils/storage');
const stats = require('../../utils/stats');
const auth = require('../../utils/auth');

Page({
  onToggleTheme() {
    theme.togglePageTheme(this, {});
  },

  data: {
    theme: 'theme-v1',
    matchId: '',
    match: null,
    quarters: stats.QUARTERS,
    activeSide: 'home', // 'home' | 'away'
    selectedPlayerId: '',
    selectedPlayer: null,
    homeScore: 0,
    awayScore: 0,
    homeQuarterFouls: 0,
    awayQuarterFouls: 0,
    activePlayers: [],
    recentEvents: [],
    lastFlash: '',
    showAddModal: false,
    newPlayerNum: '',
    newPlayerName: ''
  },

  onLoad(options) {
    theme.syncPageTheme(this, {});
    this.setData({ matchId: options.id || '' });
  },

  onShow() {
    theme.syncPageTheme(this, {});
    if (!auth.isAdmin()) {
      wx.showToast({ title: '普通用户仅支持查看战报', icon: 'none' });
      wx.redirectTo({
        url: `/pages/match-detail/match-detail?id=${this.data.matchId}`
      });
      return;
    }
    this.loadAndCompute();
  },

  loadAndCompute() {
    const match = storage.getMatchById(this.data.matchId);
    if (!match) {
      wx.showToast({ title: '比赛不存在', icon: 'none' });
      setTimeout(() => wx.navigateBack(), 1000);
      return;
    }

    const computed = stats.computeMatchStats(match);
    const activeSide = this.data.activeSide;
    const activePlayers =
      activeSide === 'home' ? computed.homePlayers : computed.awayPlayers;

    let selectedPlayerId = this.data.selectedPlayerId;
    const stillInActive = activePlayers.some((p) => p.id === selectedPlayerId);
    if (!stillInActive) {
      selectedPlayerId = activePlayers[0] ? activePlayers[0].id : '';
    }

    const selectedPlayer = selectedPlayerId ? computed.playerMap[selectedPlayerId] : null;
    const curQ = match.currentQuarter || 'Q1';
    const qFouls = computed.quarterFouls[curQ] || { home: 0, away: 0 };

    this.setData({
      match,
      homeScore: computed.homeScore,
      awayScore: computed.awayScore,
      homeQuarterFouls: qFouls.home,
      awayQuarterFouls: qFouls.away,
      activePlayers,
      selectedPlayerId,
      selectedPlayer,
      recentEvents: computed.recentEvents.slice(0, 20)
    });
  },

  onSwitchQuarter(e) {
    const q = e.currentTarget.dataset.quarter;
    const match = this.data.match;
    if (!match || match.currentQuarter === q) return;
    match.currentQuarter = q;
    storage.upsertMatch(match);
    this.loadAndCompute();
  },

  onSwitchSide(e) {
    const side = e.currentTarget.dataset.side;
    if (!['home', 'away'].includes(side) || side === this.data.activeSide) return;
    this.setData({ activeSide: side, selectedPlayerId: '', selectedPlayer: null }, () => {
      this.loadAndCompute();
    });
  },

  onSelectPlayer(e) {
    const playerId = e.currentTarget.dataset.id;
    const player = this.data.activePlayers.find((p) => p.id === playerId) || null;
    this.setData({
      selectedPlayerId: player ? player.id : '',
      selectedPlayer: player
    });
  },

  onRecordEvent(e) {
    if (!auth.requireAdmin('记录数据')) return;
    const type = e.currentTarget.dataset.type;
    const { match, selectedPlayerId, selectedPlayer } = this.data;
    if (!match || !selectedPlayerId || !selectedPlayer) {
      wx.showToast({ title: '请先选择一名球员', icon: 'none' });
      return;
    }

    const pStat = stats.computeMatchStats(match).playerMap[selectedPlayerId];
    if (!pStat || selectedPlayer.id !== selectedPlayerId) {
      wx.showToast({ title: '球员不在当前阵容，请重新选择', icon: 'none' });
      this.loadAndCompute();
      return;
    }

    const meta = stats.EVENT_MAP[type];
    if (!meta) return;

    const event = {
      id: storage.uid('ev'),
      quarter: match.currentQuarter || 'Q1',
      teamSide: pStat.teamSide,
      playerId: selectedPlayerId,
      type,
      timestamp: Date.now()
    };

    match.events = [...(Array.isArray(match.events) ? match.events : []), event];
    storage.upsertMatch(match);

    try {
      wx.vibrateShort({ type: 'light' });
    } catch (err) {
      // ignore in simulator
    }

    const flash = `已记录：${event.quarter} #${pStat.number} ${pStat.name} ${meta.label}`;
    this.setData({ lastFlash: flash });
    this.loadAndCompute();
  },

  onUndoLast() {
    if (!auth.requireAdmin('撤销记录')) return;
    const match = this.data.match;
    if (!match || !Array.isArray(match.events) || match.events.length === 0) {
      wx.showToast({ title: '暂无可撤销的记录', icon: 'none' });
      return;
    }

    const removed = match.events[match.events.length - 1] || {};
    const meta = stats.EVENT_MAP[removed.type];
    match.events = match.events.slice(0, -1);
    storage.upsertMatch(match);

    this.setData({
      lastFlash: `已撤销：${removed.quarter || ''} ${meta ? meta.label : '无效记录'}`
    });
    this.loadAndCompute();
  },

  onDeleteEvent(e) {
    if (!auth.requireAdmin('删除记录')) return;
    const eventId = e.currentTarget.dataset.id;
    const desc = e.currentTarget.dataset.desc;
    wx.showModal({
      title: '删除单条记录',
      content: `确定删除「${desc}」吗？比分和统计将自动重算。`,
      confirmColor: theme.dialogColor(true),
      success: (res) => {
        if (res.confirm) {
          const match = this.data.match;
          match.events = (match.events || []).filter((ev) => ev.id !== eventId);
          storage.upsertMatch(match);
          this.setData({ lastFlash: `已删除：${desc}` });
          this.loadAndCompute();
        }
      }
    });
  },

  onOpenDetail() {
    wx.navigateTo({
      url: `/pages/match-detail/match-detail?id=${this.data.matchId}`
    });
  },

  onFinishMatch() {
    if (!auth.requireAdmin('结束比赛')) return;
    const { match, homeScore, awayScore } = this.data;
    if (!match) return;
    wx.showModal({
      title: '结束本场比赛',
      content: `当前比分 ${match.homeTeam.name} ${homeScore} : ${awayScore} ${match.awayTeam.name}，确认结束并生成赛后战报？`,
      confirmColor: theme.dialogColor(),
      success: (res) => {
        if (res.confirm) {
          match.status = 'finished';
          storage.upsertMatch(match);
          wx.redirectTo({
            url: `/pages/match-detail/match-detail?id=${match.id}`
          });
        }
      }
    });
  },

  onOpenAddModal() {
    this.setData({ showAddModal: true, newPlayerNum: '', newPlayerName: '' });
  },

  onCloseAddModal() {
    this.setData({ showAddModal: false });
  },

  noop() {},

  onNewNumInput(e) {
    this.setData({ newPlayerNum: e.detail.value });
  },

  onNewNameInput(e) {
    this.setData({ newPlayerName: e.detail.value });
  },

  onConfirmAddPlayer() {
    if (!auth.requireAdmin('临时加人')) return;
    const num = (this.data.newPlayerNum || '').trim();
    const name = (this.data.newPlayerName || '').trim();
    if (!num && !name) {
      wx.showToast({ title: '请输入号码或姓名', icon: 'none' });
      return;
    }

    const match = this.data.match;
    if (!match || !['home', 'away'].includes(this.data.activeSide)) return;
    const team = this.data.activeSide === 'home' ? match.homeTeam : match.awayTeam;
    const newPlayer = {
      id: storage.uid(this.data.activeSide),
      rosterPlayerId: '',
      number: num || String(team.players.length + 1),
      name: name || `${num}号球员`,
      position: ''
    };
    team.players.push(newPlayer);
    storage.upsertMatch(match);

    this.setData({
      showAddModal: false,
      selectedPlayerId: newPlayer.id
    });
    this.loadAndCompute();
    wx.showToast({ title: '已添加到阵容', icon: 'success' });
  }
});
