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
    filter: 'upcoming', // 'upcoming' | 'all' | 'started'
    counts: {
      upcoming: 0,
      all: 0,
      started: 0
    },
    nextGame: null,
    allSchedules: [],
    filteredSchedules: [],
    showFormModal: false,
    editingId: '',
    staffDraft: { referees: '', scorers: '' },
    form: {
      title: '',
      date: '',
      time: '19:30',
      venue: '',
      homeTeamId: '',
      homeTeamName: '',
      awayTeamId: '',
      awayTeamName: '',
      note: '', referees: [], scorers: []
    }
  },

  onShow() {
    theme.syncPageTheme(this, { tabBar: true });
    this.setData({ isAdmin: auth.isAdmin() });
    this.loadSchedules();
  },

  onSwitchRole() {
    auth.promptRoleSwitch(() => {
      this.setData({ isAdmin: auth.isAdmin() });
      this.loadSchedules();
    });
  },

  loadSchedules() {
    let raw;
    try { raw = storage.getSchedules(); }
    catch (err) { wx.showToast({ title: err.message, icon: 'none' }); return; }
    const nowMs = Date.now();

    const enriched = raw.map((item) => {
      const cd = stats.formatScheduleCountdown(item.date, item.time, nowMs);
      const isStarted = item.status === 'started';
      return {
        ...item,
        timestamp: cd.timestamp,
        countdownText: isStarted ? '已开打 / 已关联比赛' : cd.countdownText,
        badgeType: isStarted ? 'started' : cd.badgeType,
        isPast: cd.isPast
      };
    });

    // 未开赛按时间由近到远，时间待定排在其后，已开打排在最后
    const upcomingList = enriched
      .filter((s) => s.status !== 'started')
      .sort((a, b) => (a.timestamp || Infinity) - (b.timestamp || Infinity));

    const startedList = enriched
      .filter((s) => s.status === 'started')
      .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));

    const orderedAll = [...upcomingList, ...startedList];
    const nextGame = upcomingList.find((s) => s.timestamp && !s.isPast) ||
      upcomingList.find((s) => s.badgeType === 'pending') || upcomingList[0] || null;

    this.setData(
      {
        allSchedules: orderedAll,
        nextGame,
        counts: {
          upcoming: upcomingList.length,
          all: orderedAll.length,
          started: startedList.length
        }
      },
      () => this.applyFilter()
    );
  },

  applyFilter() {
    const { filter, allSchedules } = this.data;
    let filtered = allSchedules;
    if (filter === 'upcoming') {
      filtered = allSchedules.filter((s) => s.status !== 'started');
    } else if (filter === 'started') {
      filtered = allSchedules.filter((s) => s.status === 'started');
    }
    this.setData({ filteredSchedules: filtered });
  },

  onFilterTap(e) {
    const filter = e.currentTarget.dataset.filter;
    this.setData({ filter }, () => this.applyFilter());
  },

  onOpenCreateModal() {
    if (!auth.requireAdmin('新增赛程')) return;
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const teams = storage.getTeams();
    this.setData({
      showFormModal: true,
      editingId: '',
      staffDraft: { referees: '', scorers: '' },
      form: {
        title: '',
        date: storage.formatDate(tomorrow),
        time: '19:30',
        venue: '',
        homeTeamId: teams[0] ? teams[0].id : '',
        homeTeamName: teams[0] ? teams[0].name : '',
        awayTeamId: teams[1] ? teams[1].id : '',
        awayTeamName: teams[1] ? teams[1].name : '',
        note: '', referees: [], scorers: []
      }
    });
  },

  onOpenEditModal(e) {
    if (!auth.requireAdmin('编辑赛程')) return;
    const id = e.currentTarget.dataset.id;
    const target = storage.getScheduleById(id);
    if (!target) return;
    this.setData({
      showFormModal: true,
      editingId: target.id,
      staffDraft: { referees: '', scorers: '' },
      form: {
        title: target.title || '',
        date: target.date || storage.formatDate(new Date()),
        time: target.time || '19:30',
        venue: target.venue || '',
        homeTeamId: target.homeTeamId || '',
        homeTeamName: target.homeTeamName || '',
        awayTeamId: target.awayTeamId || '',
        awayTeamName: target.awayTeamName || '',
        note: target.note || '', referees: target.referees.slice(), scorers: target.scorers.slice()
      }
    });
  },

  onCloseFormModal() {
    if (!auth.requireAdmin('编辑赛程')) return;
    this.setData({ showFormModal: false });
  },

  onFormInput(e) {
    if (!auth.requireAdmin('编辑赛程')) return;
    const field = e.currentTarget.dataset.field;
    if (!['title', 'venue', 'note', 'homeTeamName', 'awayTeamName'].includes(field)) return;
    const patch = { [`form.${field}`]: e.detail.value };
    if (field === 'homeTeamName') patch['form.homeTeamId'] = '';
    if (field === 'awayTeamName') patch['form.awayTeamId'] = '';
    this.setData(patch);
  },

  onDateChange(e) {
    if (!auth.requireAdmin('编辑赛程')) return;
    this.setData({ 'form.date': e.detail.value });
  },

  onTimeChange(e) {
    if (!auth.requireAdmin('编辑赛程')) return;
    this.setData({ 'form.time': e.detail.value });
  },

  onPickRosterTeam(e) {
    if (!auth.requireAdmin('编辑赛程')) return;
    const side = e.currentTarget.dataset.side;
    const teams = storage.getTeams();
    if (!teams.length) {
      wx.showToast({ title: '球队库暂无球队，请直接输入队名', icon: 'none' });
      return;
    }
    wx.showActionSheet({
      itemList: teams.map((t) => `${t.name} (${t.players.length}人)`),
      success: (res) => {
        if (!auth.requireAdmin('编辑赛程')) return;
        const picked = teams[res.tapIndex];
        if (!picked) return;
        if (side === 'home') {
          this.setData({
            'form.homeTeamId': picked.id,
            'form.homeTeamName': picked.name
          });
        } else {
          this.setData({
            'form.awayTeamId': picked.id,
            'form.awayTeamName': picked.name
          });
        }
      }
    });
  },

  onSaveSchedule() {
    if (!auth.requireAdmin('保存赛程')) return;
    const { editingId, form } = this.data;
    const homeTeamName = (form.homeTeamName || '').trim();
    const awayTeamName = (form.awayTeamName || '').trim();
    if (!homeTeamName || !awayTeamName) {
      wx.showToast({ title: '请填写主队和客队名称', icon: 'none' });
      return;
    }
    if (!form.date) {
      wx.showToast({ title: '请选择开赛日期', icon: 'none' });
      return;
    }

    const existing = editingId ? storage.getScheduleById(editingId) : null;
    const schedule = {
      id: editingId || storage.uid('sch'),
      title: (form.title || '').trim() || `${homeTeamName} vs ${awayTeamName}`,
      date: form.date,
      time: form.time || '19:30',
      venue: (form.venue || '').trim() || '待定球场',
      homeTeamId: form.homeTeamId || '',
      homeTeamName,
      awayTeamId: form.awayTeamId || '',
      awayTeamName,
      note: (form.note || '').trim(),
      referees: form.referees,
      scorers: form.scorers,
      status: existing ? existing.status : 'upcoming',
      matchId: existing ? existing.matchId : '',
      createdAt: existing ? existing.createdAt : Date.now()
    };

    try { storage.upsertSchedule(schedule); }
    catch (err) { wx.showToast({ title: err.message, icon: 'none' }); return; }
    this.setData({ showFormModal: false });
    this.loadSchedules();
    wx.showToast({ title: editingId ? '赛程已更新' : '赛程已添加', icon: 'success' });
  },

  onDeleteSchedule(e) {
    if (!auth.requireAdmin('删除赛程')) return;
    const { id, title } = e.currentTarget.dataset;
    wx.showModal({
      title: '删除赛程',
      content: `确定删除「${title}」的赛程安排吗？`,
      confirmColor: theme.dialogColor(true),
      success: (res) => {
        if (res.confirm && auth.requireAdmin('删除赛程')) {
          storage.deleteSchedule(id);
          this.loadSchedules();
          wx.showToast({ title: '已删除', icon: 'success' });
        }
      }
    });
  },

  onStartFromSchedule(e) {
    if (!auth.requireAdmin('开赛记分')) return;
    const id = e.currentTarget.dataset.id;
    wx.navigateTo({
      url: `/pages/match-setup/match-setup?scheduleId=${id}`
    });
  },

  onOpenLinkedMatch(e) {
    const matchId = e.currentTarget.dataset.matchId;
    if (!matchId) return;
    const m = storage.getMatchById(matchId);
    if (!m) {
      wx.showToast({ title: '关联比赛已被删除', icon: 'none' });
      return;
    }
    const url =
      m.status === 'live' && auth.isAdmin()
        ? `/pages/match-live/match-live?id=${m.id}`
        : `/pages/match-detail/match-detail?id=${m.id}`;
    wx.navigateTo({ url });
  },

  onStaffInput(e) {
    if (!auth.requireAdmin('编辑执裁人员')) return;
    const { kind } = e.currentTarget.dataset;
    if (!Object.prototype.hasOwnProperty.call(storage.STAFF_LIMITS, kind)) return;
    this.setData({ [`staffDraft.${kind}`]: e.detail.value });
  },

  onAddStaff(e) {
    if (!auth.requireAdmin('编辑执裁人员')) return;
    const { kind } = e.currentTarget.dataset;
    if (!Object.prototype.hasOwnProperty.call(storage.STAFF_LIMITS, kind)) return;
    const label = kind === 'referees' ? '裁判' : '记录员';
    const name = (this.data.staffDraft[kind] || '').trim();
    const names = this.data.form[kind] || [];
    if (names.length >= storage.STAFF_LIMITS[kind]) {
      wx.showToast({ title: `最多添加 ${storage.STAFF_LIMITS[kind]} 名${label}`, icon: 'none' }); return;
    }
    if (!name) { wx.showToast({ title: `请输入${label}姓名`, icon: 'none' }); return; }
    if (names.includes(name)) { wx.showToast({ title: `该${label}已添加`, icon: 'none' }); return; }
    this.setData({ [`form.${kind}`]: storage.normalizeStaff([...names, name], kind), [`staffDraft.${kind}`]: '' });
  },

  onRemoveStaff(e) {
    if (!auth.requireAdmin('编辑执裁人员')) return;
    const { kind, index } = e.currentTarget.dataset;
    if (!Object.prototype.hasOwnProperty.call(storage.STAFF_LIMITS, kind)) return;
    this.setData({ [`form.${kind}`]: (this.data.form[kind] || []).filter((_, i) => i !== Number(index)) });
  },

  noop() {}
});
