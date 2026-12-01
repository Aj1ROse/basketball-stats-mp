const theme = require('../../utils/theme');
const storage = require('../../utils/storage');
const auth = require('../../utils/auth');
const stats = require('../../utils/stats');

Page({
  onShow() {
    theme.syncPageTheme(this, {});
  },

  onToggleTheme() {
    theme.togglePageTheme(this, {});
  },

  data: {
    theme: 'theme-v1',
    fromScheduleId: '',
    referees: [],
    scorers: [],
    title: '',
    date: '',
    rosterTeams: [],
    homeTeam: {
      rosterTeamId: '',
      name: '主队',
      players: []
    },
    awayTeam: {
      rosterTeamId: '',
      name: '客队',
      players: []
    },
    homeDraft: { number: '', name: '' },
    awayDraft: { number: '', name: '' }
  },

  onLoad(options = {}) {
    theme.syncPageTheme(this, {});
    if (!auth.requireAdmin('新建比赛')) {
      setTimeout(() => wx.navigateBack(), 600);
      return;
    }
    const teams = storage.getTeams();
    const today = storage.formatDate(new Date());

    if (options.scheduleId) {
      const sch = storage.getScheduleById(options.scheduleId);
      if (sch) {
        const matchedHome =
          teams.find((t) => t.id === sch.homeTeamId) ||
          teams.find((t) => t.name === sch.homeTeamName);
        const matchedAway =
          teams.find((t) => t.id === sch.awayTeamId) ||
          teams.find((t) => t.name === sch.awayTeamName);

        this.setData({
          fromScheduleId: sch.id,
          referees: sch.referees.slice(),
          scorers: sch.scorers.slice(),
          title: sch.title || `${sch.homeTeamName} vs ${sch.awayTeamName}`,
          date: sch.date || today,
          rosterTeams: teams,
          homeTeam: matchedHome
            ? this.cloneRosterTeam(matchedHome, 'h')
            : { rosterTeamId: '', name: sch.homeTeamName || '主队', players: [] },
          awayTeam: matchedAway
            ? this.cloneRosterTeam(matchedAway, 'a')
            : { rosterTeamId: '', name: sch.awayTeamName || '客队', players: [] }
        });
        return;
      }
    }

    // 默认如果球队库有至少 2 支队，直接预填方便快速开球
    const initHome = teams[0]
      ? this.cloneRosterTeam(teams[0], 'h')
      : { rosterTeamId: '', name: '主队', players: [] };
    const initAway = teams[1]
      ? this.cloneRosterTeam(teams[1], 'a')
      : { rosterTeamId: '', name: '客队', players: [] };

    this.setData({
      date: today,
      rosterTeams: teams,
      homeTeam: initHome,
      awayTeam: initAway
    });
  },

  cloneRosterTeam(team, prefix) {
    return {
      rosterTeamId: team.id,
      name: team.name,
      players: (team.players || []).map((p, idx) => ({
        id: storage.uid(`${prefix}_${idx}`),
        rosterPlayerId: p.id,
        number: p.number,
        name: p.name,
        position: p.position || ''
      }))
    };
  },

  onTitleInput(e) {
    if (!auth.requireAdmin('配置比赛')) return;
    this.setData({ title: e.detail.value });
  },

  onDateChange(e) {
    if (!auth.requireAdmin('配置比赛')) return;
    this.setData({ date: e.detail.value });
  },

  onTeamNameInput(e) {
    if (!auth.requireAdmin('配置比赛')) return;
    const side = e.currentTarget.dataset.side;
    const key = side === 'home' ? 'homeTeam.name' : 'awayTeam.name';
    this.setData({ [key]: e.detail.value });
  },

  onImportTeam(e) {
    if (!auth.requireAdmin('配置比赛')) return;
    const side = e.currentTarget.dataset.side;
    const teams = storage.getTeams();
    if (!teams.length) {
      wx.showToast({ title: '球队库暂无球队，可先手动添加', icon: 'none' });
      return;
    }
    wx.showActionSheet({
      itemList: teams.map((t) => `${t.name} (${t.players.length}人)`),
      success: (res) => {
        if (!auth.requireAdmin('配置比赛')) return;
        const picked = teams[res.tapIndex];
        const cloned = this.cloneRosterTeam(picked, side === 'home' ? 'h' : 'a');
        const key = side === 'home' ? 'homeTeam' : 'awayTeam';
        this.setData({ [key]: cloned });
      }
    });
  },

  onQuickFill(e) {
    if (!auth.requireAdmin('配置比赛')) return;
    const side = e.currentTarget.dataset.side;
    const prefix = side === 'home' ? '主队' : '客队';
    const sampleNumbers = side === 'home' ? ['1', '3', '7', '11', '23'] : ['0', '5', '8', '10', '24'];
    const players = sampleNumbers.map((num, idx) => ({
      id: storage.uid(`${side}_q${idx}`),
      rosterPlayerId: '',
      number: num,
      name: `${prefix}${num}号`,
      position: ''
    }));
    const key = side === 'home' ? 'homeTeam.players' : 'awayTeam.players';
    this.setData({ [key]: players });
  },

  onDraftInput(e) {
    if (!auth.requireAdmin('配置比赛')) return;
    const { side, field } = e.currentTarget.dataset;
    const key = side === 'home' ? `homeDraft.${field}` : `awayDraft.${field}`;
    this.setData({ [key]: e.detail.value });
  },

  onAddPlayer(e) {
    if (!auth.requireAdmin('配置比赛')) return;
    const side = e.currentTarget.dataset.side;
    const draft = side === 'home' ? this.data.homeDraft : this.data.awayDraft;
    const number = (draft.number || '').trim();
    const name = (draft.name || '').trim();

    if (!number && !name) {
      wx.showToast({ title: '请输入号码或姓名', icon: 'none' });
      return;
    }

    const team = side === 'home' ? this.data.homeTeam : this.data.awayTeam;
    const newPlayer = {
      id: storage.uid(side),
      rosterPlayerId: '',
      number: number || String(team.players.length + 1),
      name: name || `${number}号球员`,
      position: ''
    };

    const nextPlayers = [...team.players, newPlayer];
    if (side === 'home') {
      this.setData({
        'homeTeam.players': nextPlayers,
        homeDraft: { number: '', name: '' }
      });
    } else {
      this.setData({
        'awayTeam.players': nextPlayers,
        awayDraft: { number: '', name: '' }
      });
    }
  },

  onRemovePlayer(e) {
    if (!auth.requireAdmin('配置比赛')) return;
    const { side, id } = e.currentTarget.dataset;
    const team = side === 'home' ? this.data.homeTeam : this.data.awayTeam;
    const nextPlayers = team.players.filter((p) => p.id !== id);
    const key = side === 'home' ? 'homeTeam.players' : 'awayTeam.players';
    this.setData({ [key]: nextPlayers });
  },

  onStartMatch() {
    if (!auth.requireAdmin('开始比赛记分')) return;
    const { title, date, homeTeam, awayTeam } = this.data;
    const homeName = (homeTeam.name || '').trim() || '主队';
    const awayName = (awayTeam.name || '').trim() || '客队';

    if (!homeTeam.players.length || !awayTeam.players.length) {
      wx.showToast({ title: '请至少为两队各添加 1 名球员', icon: 'none' });
      return;
    }

    let officials;
    try { officials = storage.normalizeOfficials(this.data); }
    catch (err) { wx.showToast({ title: err.message, icon: 'none' }); return; }
    const match = stats.normalizeLiveMatch({
      id: storage.uid('match'),
      title: (title || '').trim() || `${homeName} vs ${awayName}`,
      date: date || storage.formatDate(new Date()),
      createdAt: Date.now(),
      status: 'live',
      currentQuarter: 'Q1',
      referees: officials.referees,
      scorers: officials.scorers,
      homeTeam: {
        ...homeTeam,
        name: homeName
      },
      awayTeam: {
        ...awayTeam,
        name: awayName
      },
      events: []
    });

    storage.upsertMatch(match);

    if (this.data.fromScheduleId) {
      const sch = storage.getScheduleById(this.data.fromScheduleId);
      if (sch) {
        sch.status = 'started';
        sch.matchId = match.id;
        storage.upsertSchedule(sch);
      }
    }

    wx.redirectTo({
      url: `/pages/match-live/match-live?id=${match.id}`
    });
  }
});
