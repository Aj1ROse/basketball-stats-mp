const theme = require('../../utils/theme');
const storage = require('../../utils/storage');
const auth = require('../../utils/auth');

const POSITIONS = ['PG', 'SG', 'SF', 'PF', 'C'];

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
    teams: [],
    expandedTeamIds: [],
    logoFailures: {},
    teamNameMaxLength: storage.TEAM_NAME_MAX_LENGTH,
    showTeamEditModal: false,
    editingTeamId: '',
    editSession: 0,
    teamEditForm: { name: '', logo: '' },
    editLogoFailed: false,
    editLogoWarning: '',
    imageBusy: false,
    newTeamName: '',
    positions: POSITIONS,
    drafts: {} // teamId -> { number, name, posIndex }
  },

  onShow() {
    theme.syncPageTheme(this, { tabBar: true });
    this._unloaded = false;
    this.setData({ isAdmin: auth.isAdmin() });
    this.loadTeams();
  },

  onUnload() {
    this._unloaded = true;
    this._editSession = (this._editSession || 0) + 1;
    this._imageRequest = (this._imageRequest || 0) + 1;
  },

  onSwitchRole() {
    auth.promptRoleSwitch(() => {
      this.setData({ isAdmin: auth.isAdmin() });
      this.loadTeams();
    });
  },

  onChangePasscode() {
    if (!auth.requireAdmin('修改口令')) return;
    wx.showModal({
      title: '修改管理员口令',
      editable: true,
      placeholderText: '请输入新口令（至少4位）',
      confirmColor: theme.dialogColor(),
      success: (res) => {
        if (!res.confirm) return;
        const result = auth.setPasscode(res.content);
        wx.showToast({
          title: result.message,
          icon: result.ok ? 'success' : 'none'
        });
      }
    });
  },

  loadTeams() {
    const storedTeams = storage.getTeams();
    const expandedTeamIds = this.data.expandedTeamIds.filter((id) => storedTeams.some((t) => t.id === id));
    const drafts = {};
    const logoFailures = {};
    const teams = storedTeams.map((t) => {
      drafts[t.id] = this.data.drafts[t.id] || { number: '', name: '', posIndex: 0 };
      if (t.logo && this.data.logoFailures[t.id] === t.logo) logoFailures[t.id] = t.logo;
      return {
        ...t,
        expanded: expandedTeamIds.includes(t.id),
        logoFailed: !!logoFailures[t.id],
        initial: Array.from(t.name || '队')[0]
      };
    });
    if (this.data.showTeamEditModal && (!auth.isAdmin() ||
      !storedTeams.some((t) => t.id === this.data.editingTeamId))) {
      this._dismissTeamEdit();
    }
    this.setData({ teams, drafts, expandedTeamIds, logoFailures, isAdmin: auth.isAdmin() });
  },

  onToggleTeam(e) {
    const id = e.currentTarget.dataset.id;
    if (!this.data.teams.some((t) => t.id === id)) return;
    const expandedTeamIds = this.data.expandedTeamIds.includes(id)
      ? this.data.expandedTeamIds.filter((teamId) => teamId !== id)
      : [...this.data.expandedTeamIds, id];
    this.setData({ expandedTeamIds });
    this.loadTeams();
  },

  onTeamLogoError(e) {
    const { id, logo } = e.currentTarget.dataset;
    const team = this.data.teams.find((t) => t.id === id);
    if (!team || team.logo !== logo) return;
    this.setData({ logoFailures: { ...this.data.logoFailures, [id]: logo } });
    this.loadTeams();
  },

  onOpenTeamEdit(e) {
    if (!auth.requireAdmin('编辑球队')) return;
    const team = storage.getTeams().find((t) => t.id === e.currentTarget.dataset.id);
    if (!team) return;
    this._editSession = (this._editSession || 0) + 1;
    this._imageRequest = (this._imageRequest || 0) + 1;
    this.setData({
      showTeamEditModal: true,
      editingTeamId: team.id,
      editSession: this._editSession,
      teamEditForm: { name: team.name, logo: team.logo },
      editLogoFailed: false,
      editLogoWarning: '',
      imageBusy: false
    });
  },

  // 内部清理也用于降为 viewer / 球队删除，不执行资料写入。
  _dismissTeamEdit() {
    this._editSession = (this._editSession || 0) + 1;
    this._imageRequest = (this._imageRequest || 0) + 1;
    this.setData({
      showTeamEditModal: false,
      editingTeamId: '',
      teamEditForm: { name: '', logo: '' },
      editLogoFailed: false,
      editLogoWarning: '',
      imageBusy: false
    });
  },

  onCloseTeamEdit() {
    if (!auth.requireAdmin('编辑球队')) return;
    this._dismissTeamEdit();
  },

  onTeamEditInput(e) {
    if (!auth.requireAdmin('编辑球队')) return;
    if (!this.data.showTeamEditModal) return;
    this.setData({ 'teamEditForm.name': e.detail.value });
  },

  _isTeamEditCurrent(session, teamId, request) {
    if (this._unloaded || !this.data.showTeamEditModal || this._editSession !== session ||
      this.data.editingTeamId !== teamId || this._imageRequest !== request) return false;
    if (!auth.requireAdmin('编辑球队')) {
      this._dismissTeamEdit();
      return false;
    }
    if (!storage.getTeams().some((t) => t.id === teamId)) {
      this._dismissTeamEdit();
      this.loadTeams();
      return false;
    }
    return true;
  },

  onChooseTeamLogo() {
    if (!auth.requireAdmin('选择球队图片')) return;
    if (!this.data.showTeamEditModal || this.data.imageBusy) return;
    const session = this._editSession;
    const teamId = this.data.editingTeamId;
    const request = this._imageRequest = (this._imageRequest || 0) + 1;
    const current = () => this._isTeamEditCurrent(session, teamId, request);
    this.setData({ imageBusy: true });

    const finish = (logo, warning = '') => {
      if (!current()) return;
      this.setData({
        'teamEditForm.logo': logo,
        editLogoFailed: false,
        editLogoWarning: warning,
        imageBusy: false
      });
      if (warning) wx.showToast({ title: '图片未能持久保存', icon: 'none' });
    };
    const selected = (res) => {
      if (!current()) return;
      const file = res && res.tempFiles && res.tempFiles[0];
      const tempPath = (file && file.tempFilePath) || (res && res.tempFilePaths && res.tempFilePaths[0]);
      if (!tempPath) {
        this.setData({ imageBusy: false });
        wx.showToast({ title: '未取得图片，请重新选择', icon: 'none' });
        return;
      }
      const fallback = () => finish(tempPath, '图片仅临时可用，可能在重启后失效。请稍后重新选图，或清除图片恢复默认。');
      try {
        const fs = typeof wx.getFileSystemManager === 'function' && wx.getFileSystemManager();
        if (!fs || typeof fs.saveFile !== 'function') {
          fallback();
          return;
        }
        fs.saveFile({
          tempFilePath: tempPath,
          success: (saved) => saved && saved.savedFilePath ? finish(saved.savedFilePath) : fallback(),
          fail: fallback
        });
      } catch (error) {
        fallback();
      }
    };
    const failed = (error) => {
      if (!current()) return;
      this.setData({ imageBusy: false });
      const message = (error && (error.errMsg || error.message)) || '';
      if (!/cancel/i.test(message)) wx.showToast({ title: '选图失败，请检查相册权限后重试', icon: 'none' });
    };
    const legacy = () => {
      if (!current()) return;
      if (typeof wx.chooseImage !== 'function') {
        this.setData({ imageBusy: false });
        wx.showToast({ title: '当前微信暂不支持选图', icon: 'none' });
        return;
      }
      try {
        wx.chooseImage({ count: 1, success: selected, fail: failed });
      } catch (error) {
        failed(error);
      }
    };
    const mediaFailed = (error) => {
      if (!current()) return;
      const message = (error && (error.errMsg || error.message)) || '';
      if (/not supported|not support|unsupported|not available|is not a function|不支持/i.test(message)) legacy();
      else failed(error);
    };
    try {
      if (typeof wx.chooseMedia === 'function' &&
        (typeof wx.canIUse !== 'function' || wx.canIUse('chooseMedia'))) {
        wx.chooseMedia({ mediaType: ['image'], count: 1, success: selected, fail: mediaFailed });
      } else {
        legacy();
      }
    } catch (error) {
      mediaFailed(error);
    }
  },

  onClearTeamLogo() {
    if (!auth.requireAdmin('清除球队图片')) return;
    if (!this.data.showTeamEditModal) return;
    this._imageRequest = (this._imageRequest || 0) + 1;
    this.setData({ 'teamEditForm.logo': '', editLogoFailed: false, editLogoWarning: '', imageBusy: false });
  },

  onTeamEditLogoError(e) {
    if (!auth.requireAdmin('编辑球队')) return;
    const { logo, session } = e.currentTarget.dataset;
    if (!this.data.showTeamEditModal || Number(session) !== this._editSession ||
      this.data.teamEditForm.logo !== logo) return;
    this.setData({ editLogoFailed: true });
  },

  onSaveTeamEdit() {
    if (!auth.requireAdmin('保存球队资料')) return;
    if (!this.data.showTeamEditModal || this.data.imageBusy) return;
    try {
      const updated = storage.updateTeam(this.data.editingTeamId, this.data.teamEditForm);
      if (!updated) {
        this._dismissTeamEdit();
        this.loadTeams();
        wx.showToast({ title: '球队已不存在，请重新打开', icon: 'none' });
        return;
      }
      this._dismissTeamEdit();
      this.loadTeams();
      wx.showToast({ title: '球队资料已更新', icon: 'success' });
    } catch (error) {
      wx.showToast({ title: error.message || '保存失败，请重试', icon: 'none' });
    }
  },

  noop() {},

  onNewTeamInput(e) {
    this.setData({ newTeamName: e.detail.value });
  },

  onAddTeam() {
    if (!auth.requireAdmin('创建球队')) return;
    let name;
    try {
      name = storage.validateTeamName(this.data.newTeamName);
    } catch (error) {
      wx.showToast({ title: error.message, icon: 'none' });
      return;
    }
    const teams = storage.getTeams();
    teams.unshift({
      id: storage.uid('team'),
      name,
      logo: '',
      color: '#EA580C',
      players: []
    });
    storage.saveTeams(teams);
    this.setData({ newTeamName: '' });
    this.loadTeams();
    wx.showToast({ title: '已创建球队', icon: 'success' });
  },

  onDeleteTeam(e) {
    if (!auth.requireAdmin('删除球队')) return;
    const { id, name } = e.currentTarget.dataset;
    wx.showModal({
      title: '删除球队',
      content: `确定删除「${name}」吗？（不会影响已记录的历史比赛）`,
      confirmColor: theme.dialogColor(true),
      success: (res) => {
        if (res.confirm && auth.requireAdmin('删除球队')) {
          const next = storage.getTeams().filter((t) => t.id !== id);
          storage.saveTeams(next);
          this.loadTeams();
        }
      }
    });
  },

  onDraftInput(e) {
    const { teamId, field } = e.currentTarget.dataset;
    this.setData({
      [`drafts.${teamId}.${field}`]: e.detail.value
    });
  },

  onPosChange(e) {
    const { teamId } = e.currentTarget.dataset;
    this.setData({
      [`drafts.${teamId}.posIndex`]: Number(e.detail.value)
    });
  },

  onAddPlayer(e) {
    if (!auth.requireAdmin('添加球员')) return;
    const teamId = e.currentTarget.dataset.teamId;
    const draft = this.data.drafts[teamId] || { number: '', name: '', posIndex: 0 };
    const number = (draft.number || '').trim();
    const name = (draft.name || '').trim();

    if (!number || !name) {
      wx.showToast({ title: '请输入号码和姓名', icon: 'none' });
      return;
    }

    const teams = storage.getTeams();
    const target = teams.find((t) => t.id === teamId);
    if (!target) return;

    target.players.push({
      id: storage.uid('rp'),
      number,
      name,
      position: POSITIONS[draft.posIndex || 0],
      height: '',
      weight: '',
      bio: ''
    });
    storage.saveTeams(teams);

    this.setData({
      [`drafts.${teamId}`]: { number: '', name: '', posIndex: 0 }
    });
    this.loadTeams();
  },

  onOpenPlayerProfile(e) {
    const { teamId, playerId } = e.currentTarget.dataset;
    wx.navigateTo({
      url: `/pages/player-profile/player-profile?teamId=${teamId}&playerId=${playerId}`
    });
  },

  onRemovePlayer(e) {
    if (!auth.requireAdmin('移除球员')) return;
    const { teamId, playerId } = e.currentTarget.dataset;
    const teams = storage.getTeams();
    const target = teams.find((t) => t.id === teamId);
    if (!target) return;
    target.players = target.players.filter((p) => p.id !== playerId);
    storage.saveTeams(teams);
    this.loadTeams();
  },

  onResetSeed() {
    if (!auth.requireAdmin('恢复数据')) return;
    wx.showModal({
      title: '恢复示例数据',
      content: '将恢复内置的 2 支球队、2 场演示比赛与 3 场演示赛程，现有本地记录会被覆盖，确定继续？',
      confirmColor: theme.dialogColor(),
      success: (res) => {
        if (res.confirm && auth.requireAdmin('恢复数据')) {
          storage.resetToSeedData();
          this.loadTeams();
          wx.showToast({ title: '已恢复演示数据', icon: 'success' });
        }
      }
    });
  },

  onClearAll() {
    if (!auth.requireAdmin('清空数据')) return;
    wx.showModal({
      title: '清空所有数据',
      content: '确定清空本地所有球队、比赛和排行榜数据，从零开始记录吗？',
      confirmColor: theme.dialogColor(true),
      success: (res) => {
        if (res.confirm && auth.requireAdmin('清空数据')) {
          storage.clearAllData();
          this.loadTeams();
          wx.showToast({ title: '已清空数据', icon: 'success' });
        }
      }
    });
  }
});
