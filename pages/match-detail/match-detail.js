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
    isAdmin: false,
    matchId: '',
    match: null,
    computed: null,
    mvpMode: 'winner', // 'winner' | 'overall'
    displayMvp: null,
    boxTab: 'home', // 'home' | 'away' | 'all'
    boxPlayers: [],
    teamCompareRows: []
  },

  onLoad(options) {
    theme.syncPageTheme(this, {});
    this.setData({ matchId: options.id || '' });
  },

  onShow() {
    theme.syncPageTheme(this, {});
    this.setData({ isAdmin: auth.isAdmin() });
    this.loadDetail();
  },

  loadDetail() {
    const raw = storage.getMatchById(this.data.matchId);
    const match = raw ? storage.normalizeOfficials(raw) : null;
    if (!match) {
      wx.showToast({ title: '比赛不存在', icon: 'none' });
      setTimeout(() => wx.navigateBack(), 1000);
      return;
    }

    const computed = stats.computeMatchStats(match);
    const h = computed.homeTeamStats;
    const a = computed.awayTeamStats;

    const makeRow = (label, homeVal, awayVal, homeText, awayText) => {
      const total = Math.max(homeVal + awayVal, 0.001);
      return {
        label,
        homeText: homeText !== undefined ? homeText : String(homeVal),
        awayText: awayText !== undefined ? awayText : String(awayVal),
        homePct: Math.round((homeVal / total) * 100),
        awayPct: Math.round((awayVal / total) * 100),
        homeLead: homeVal > awayVal,
        awayLead: awayVal > homeVal
      };
    };

    const teamCompareRows = [
      makeRow('投篮命中率', h.fgPct, a.fgPct, `${h.fgPctText} (${h.fgm}/${h.fga})`, `${a.fgPctText} (${a.fgm}/${a.fga})`),
      makeRow('三分命中率', h.tpPct, a.tpPct, `${h.tpPctText} (${h.tpm}/${h.tpa})`, `${a.tpPctText} (${a.tpm}/${a.tpa})`),
      makeRow('罚球命中率', h.ftPct, a.ftPct, `${h.ftPctText} (${h.ftm}/${h.fta})`, `${a.ftPctText} (${a.ftm}/${a.fta})`),
      makeRow('总篮板', h.reb, a.reb, `${h.reb} (前${h.oreb}/后${h.dreb})`, `${a.reb} (前${a.oreb}/后${a.dreb})`),
      makeRow('助攻', h.ast, a.ast),
      makeRow('抢断', h.stl, a.stl),
      makeRow('盖帽', h.blk, a.blk),
      makeRow('失误', h.tov, a.tov),
      makeRow('犯规', h.pf, a.pf)
    ];

    this.setData(
      {
        match,
        computed,
        teamCompareRows
      },
      () => {
        this.syncMvpAndBox();
      }
    );
  },

  syncMvpAndBox() {
    const { computed, mvpMode, boxTab } = this.data;
    if (!computed) return;

    const displayMvp = mvpMode === 'overall' ? computed.overallMvp : computed.mvp;
    let boxPlayers = computed.homePlayers;
    if (boxTab === 'away') boxPlayers = computed.awayPlayers;
    if (boxTab === 'all') {
      boxPlayers = [...computed.allPlayers].sort((a, b) => b.eff - a.eff || b.pts - a.pts);
    }

    this.setData({ displayMvp, boxPlayers });
  },

  onMvpModeTap(e) {
    const mode = e.currentTarget.dataset.mode;
    this.setData({ mvpMode: mode }, () => this.syncMvpAndBox());
  },

  onBoxTabTap(e) {
    const tab = e.currentTarget.dataset.tab;
    this.setData({ boxTab: tab }, () => this.syncMvpAndBox());
  },

  onCopyReport() {
    const { match, computed } = this.data;
    if (!match || !computed) return;
    const text = stats.formatTextReport(match, computed);
    wx.setClipboardData({
      data: text,
      success: () => {
        wx.showToast({ title: '战报已复制，可发微信群', icon: 'success' });
      }
    });
  },

  onResumeScoring() {
    if (!auth.requireAdmin('记分或修改比赛')) return;
    const match = this.data.match;
    if (!match) return;
    if (match.status === 'finished') {
      match.status = 'live';
      storage.upsertMatch(match);
    }
    wx.redirectTo({
      url: `/pages/match-live/match-live?id=${match.id}`
    });
  }
});
