const theme = require('../../utils/theme');
const storage = require('../../utils/storage');
const stats = require('../../utils/stats');
const auth = require('../../utils/auth');

const POSITIONS = ['PG', 'SG', 'SF', 'PF', 'C'];

Page({
  onToggleTheme() {
    theme.togglePageTheme(this, {});
  },

  data: {
    theme: 'theme-v1',
    teamId: '',
    playerId: '',
    fallbackName: '',
    fallbackTeamName: '',
    fallbackNumber: '',
    canEdit: false,
    player: null,
    teamName: '',
    statMode: 'avg', // 'avg' | 'total'
    career: null,
    showEditModal: false,
    positions: POSITIONS,
    editForm: {
      number: '',
      name: '',
      posIndex: 0,
      height: '',
      weight: '',
      bio: ''
    }
  },

  onLoad(options) {
    theme.syncPageTheme(this, {});
    this.setData({
      teamId: options.teamId || '',
      playerId: options.playerId || '',
      fallbackName: options.name ? decodeURIComponent(options.name) : '',
      fallbackTeamName: options.teamName ? decodeURIComponent(options.teamName) : '',
      fallbackNumber: options.number ? decodeURIComponent(options.number) : ''
    });
  },

  onShow() {
    theme.syncPageTheme(this, {});
    this.loadProfile();
  },

  loadProfile() {
    const { teamId, playerId, fallbackName, fallbackTeamName, fallbackNumber } = this.data;
    let player = null;
    let teamName = fallbackTeamName || '未分配球队';
    let resolvedTeamId = teamId;
    let isRosterPlayer = false;
    let canEdit = false;

    if (playerId) {
      const found = storage.getRosterPlayer(teamId, playerId);
      if (found) {
        player = found.player;
        teamName = found.team.name;
        resolvedTeamId = found.team.id;
        isRosterPlayer = true;
        canEdit = auth.isAdmin();
      }
    }

    if (!player) {
      player = {
        id: playerId || '',
        number: fallbackNumber || '-',
        name: fallbackName || '未知球员',
        position: '',
        height: '',
        weight: '',
        bio: ''
      };
    }

    const matches = storage.getMatches();
    const career = stats.computePlayerProfileStats(matches, {
      rosterPlayerId: isRosterPlayer ? player.id : '',
      playerName: player.name,
      teamName: isRosterPlayer ? '' : teamName
    });

    this.setData({
      teamId: resolvedTeamId,
      canEdit,
      player,
      teamName,
      career
    });

    theme.setNavigationBarTitle(`${player.name} · 个人主页`);
  },

  onSwitchStatMode(e) {
    const mode = e.currentTarget.dataset.mode;
    this.setData({ statMode: mode });
  },

  onOpenMatchDetail(e) {
    const matchId = e.currentTarget.dataset.matchId;
    if (!matchId) return;
    wx.navigateTo({
      url: `/pages/match-detail/match-detail?id=${matchId}`
    });
  },

  onOpenEdit() {
    if (!auth.requireAdmin('编辑球员资料')) return;
    if (!this.data.canEdit || !this.data.player) return;
    const p = this.data.player;
    const posIndex = Math.max(0, POSITIONS.indexOf(p.position || 'PG'));
    this.setData({
      showEditModal: true,
      editForm: {
        number: p.number || '',
        name: p.name || '',
        posIndex,
        height: p.height || '',
        weight: p.weight || '',
        bio: p.bio || ''
      }
    });
  },

  onCloseEdit() {
    this.setData({ showEditModal: false });
  },

  onEditInput(e) {
    const field = e.currentTarget.dataset.field;
    this.setData({
      [`editForm.${field}`]: e.detail.value
    });
  },

  onEditPosChange(e) {
    this.setData({
      'editForm.posIndex': Number(e.detail.value)
    });
  },

  onSaveEdit() {
    if (!auth.requireAdmin('保存球员资料')) return;
    const { teamId, playerId, editForm } = this.data;
    const name = (editForm.name || '').trim();
    const number = (editForm.number || '').trim();

    if (!name || !number) {
      wx.showToast({ title: '球衣号码和姓名不能为空', icon: 'none' });
      return;
    }

    storage.updateRosterPlayer(teamId, playerId, {
      number,
      name,
      position: POSITIONS[editForm.posIndex || 0],
      height: (editForm.height || '').trim(),
      weight: (editForm.weight || '').trim(),
      bio: (editForm.bio || '').trim()
    });

    this.setData({ showEditModal: false });
    this.loadProfile();
    wx.showToast({ title: '个人资料已更新', icon: 'success' });
  },

  noop() {}
});
