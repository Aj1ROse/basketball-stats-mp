const theme = require('../../utils/theme');
const storage = require('../../utils/storage');
const stats = require('../../utils/stats');
const auth = require('../../utils/auth');

Page({
  onLoad() {
    theme.syncPageTheme(this, { tabBar: true });
  },

  onToggleTheme() {
    theme.togglePageTheme(this, { tabBar: true });
  },

  data: {
    theme: 'theme-v1',
    isAdmin: false,
    roleLabel: '普通用户',
    filter: 'all', // all | live | finished
    summary: {
      totalMatches: 0,
      liveMatches: 0,
      totalEvents: 0
    },
    nextSchedule: null,
    allMatches: [],
    filteredMatches: []
  },

  onShow() {
    theme.syncPageTheme(this, { tabBar: true });
    this.syncRoleAndLoad();
  },

  syncRoleAndLoad() {
    const isAdmin = auth.isAdmin();
    this.setData({
      isAdmin,
      roleLabel: auth.getRoleLabel()
    });
    this.loadMatches();
  },

  onSwitchRole() {
    auth.promptRoleSwitch(() => {
      this.syncRoleAndLoad();
    });
  },

  loadMatches() {
    const rawMatches = storage.getMatches();
    const rawSchedules = storage.getSchedules();
    const nowMs = Date.now();
    const upcomingSchedules = rawSchedules
      .filter((s) => s.status !== 'started')
      .map((s) => ({
        ...s,
        ...stats.formatScheduleCountdown(s.date, s.time, nowMs)
      }))
      .sort((a, b) => (a.timestamp || Infinity) - (b.timestamp || Infinity));
    const nextSchedule =
      upcomingSchedules.find((s) => s.timestamp && !s.isPast) ||
      upcomingSchedules.find((s) => s.badgeType === 'pending') || upcomingSchedules[0] || null;

    let liveCount = 0;
    let totalEvents = 0;

    const list = rawMatches.map((m) => {
      const computed = stats.computeMatchStats(m);
      if (m.status === 'live') liveCount += 1;
      totalEvents += computed.totalEvents;
      return {
        id: m.id,
        title: m.title || `${m.homeTeam.name} vs ${m.awayTeam.name}`,
        date: m.date,
        status: m.status,
        currentQuarter: m.currentQuarter,
        homeName: m.homeTeam.name,
        awayName: m.awayTeam.name,
        homeScore: computed.homeScore,
        awayScore: computed.awayScore,
        winnerSide: computed.winnerSide,
        quarterSummary: computed.quarterList
          .map((q) => `${q.quarter} ${q.home}-${q.away}`)
          .join(' · '),
        mvp: computed.mvp,
        totalEvents: computed.totalEvents
      };
    });

    this.setData(
      {
        nextSchedule,
        allMatches: list,
        summary: {
          totalMatches: list.length,
          liveMatches: liveCount,
          totalEvents
        }
      },
      () => this.applyFilter()
    );
  },

  onGoSchedule() {
    wx.switchTab({
      url: '/pages/schedule/schedule'
    });
  },

  applyFilter() {
    const { filter, allMatches } = this.data;
    const filteredMatches =
      filter === 'all'
        ? allMatches
        : allMatches.filter((m) => m.status === filter);
    this.setData({ filteredMatches });
  },

  onFilterTap(e) {
    const filter = e.currentTarget.dataset.filter;
    this.setData({ filter }, () => this.applyFilter());
  },

  onNewMatch() {
    if (!auth.requireAdmin('新建比赛')) return;
    wx.navigateTo({
      url: '/pages/match-setup/match-setup'
    });
  },

  onOpenMatch(e) {
    const { id, status } = e.currentTarget.dataset;
    const isAdmin = auth.isAdmin();
    const url =
      status === 'live' && isAdmin
        ? `/pages/match-live/match-live?id=${id}`
        : `/pages/match-detail/match-detail?id=${id}`;
    wx.navigateTo({ url });
  },

  onViewDetail(e) {
    const { id } = e.currentTarget.dataset;
    wx.navigateTo({
      url: `/pages/match-detail/match-detail?id=${id}`
    });
  },

  onDeleteMatch(e) {
    if (!auth.requireAdmin('删除比赛')) return;
    const { id, title } = e.currentTarget.dataset;
    wx.showModal({
      title: '删除比赛',
      content: `确定要删除「${title}」吗？删除后将同步从球员榜中移除该场数据。`,
      confirmColor: theme.dialogColor(true),
      success: (res) => {
        if (res.confirm) {
          storage.deleteMatch(id);
          this.loadMatches();
          wx.showToast({ title: '已删除', icon: 'success' });
        }
      }
    });
  }
});
