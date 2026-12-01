const theme = require('../../utils/theme');
const storage = require('../../utils/storage');
const stats = require('../../utils/stats');

Page({
  onLoad() {
    theme.syncPageTheme(this, { tabBar: true });
  },

  onToggleTheme() {
    theme.togglePageTheme(this, { tabBar: true });
  },

  data: {
    theme: 'theme-v1',
    metrics: stats.LEADERBOARD_METRICS,
    activeMetric: 'pts',
    mode: 'avg', // 'avg' | 'total'
    isPctMetric: false,
    thresholdNote: '',
    list: [],
    matchCount: 0,
    selectedPlayer: null
  },

  onShow() {
    theme.syncPageTheme(this, { tabBar: true });
    this.refreshBoard();
  },

  refreshBoard() {
    const matches = storage.getMatches();
    const { activeMetric, mode } = this.data;
    const result = stats.computeLeaderboard(matches, {
      metric: activeMetric,
      mode
    });

    this.setData({
      list: result.list,
      isPctMetric: result.metricMeta.isPct,
      thresholdNote: result.thresholdNote,
      matchCount: matches.length
    });
  },

  onSelectMetric(e) {
    const key = e.currentTarget.dataset.key;
    this.setData({ activeMetric: key }, () => this.refreshBoard());
  },

  onSwitchMode(e) {
    const mode = e.currentTarget.dataset.mode;
    if (mode === this.data.mode) return;
    this.setData({ mode }, () => this.refreshBoard());
  },

  onOpenPlayer(e) {
    const index = e.currentTarget.dataset.index;
    const player = this.data.list[index];
    if (!player) return;
    this.setData({ selectedPlayer: player });
  },

  onClosePlayer() {
    this.setData({ selectedPlayer: null });
  },

  onGoPlayerProfile() {
    const p = this.data.selectedPlayer;
    if (!p) return;
    let query = `name=${encodeURIComponent(p.name)}&teamName=${encodeURIComponent(p.teamName)}&number=${encodeURIComponent(p.number || '')}`;
    if (p.key && p.key.startsWith('roster::')) {
      const rosterPlayerId = p.key.replace('roster::', '');
      query = `playerId=${rosterPlayerId}&${query}`;
    }
    this.setData({ selectedPlayer: null });
    wx.navigateTo({
      url: `/pages/player-profile/player-profile?${query}`
    });
  },

  noop() {}
});
