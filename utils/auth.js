const theme = require('./theme');

const KEYS = {
  ROLE: 'bball_role_v1',
  ADMIN_PASSCODE: 'bball_admin_passcode_v1'
};

const ROLES = {
  ADMIN: 'admin',
  VIEWER: 'viewer'
};

const DEFAULT_PASSCODE = '1234';

function getRole() {
  const role = wx.getStorageSync(KEYS.ROLE);
  if (role === ROLES.ADMIN || role === ROLES.VIEWER) {
    return role;
  }
  // 新用户默认普通用户（只读），防止误操作修改数据
  wx.setStorageSync(KEYS.ROLE, ROLES.VIEWER);
  return ROLES.VIEWER;
}

function isAdmin() {
  return getRole() === ROLES.ADMIN;
}

function getRoleLabel(role = getRole()) {
  return role === ROLES.ADMIN ? '管理员' : '普通用户';
}

function getPasscode() {
  const saved = wx.getStorageSync(KEYS.ADMIN_PASSCODE);
  return saved ? String(saved) : DEFAULT_PASSCODE;
}

function setPasscode(newPasscode) {
  const trimmed = String(newPasscode || '').trim();
  if (!trimmed || trimmed.length < 4) {
    return { ok: false, message: '口令至少需要 4 位字符' };
  }
  wx.setStorageSync(KEYS.ADMIN_PASSCODE, trimmed);
  return { ok: true, message: '管理员口令已更新' };
}

function switchToViewer() {
  wx.setStorageSync(KEYS.ROLE, ROLES.VIEWER);
  return ROLES.VIEWER;
}

function switchToAdmin(passcode) {
  const input = String(passcode || '').trim();
  const expected = getPasscode();
  if (input !== expected) {
    return { ok: false, message: '口令错误，请重试' };
  }
  wx.setStorageSync(KEYS.ROLE, ROLES.ADMIN);
  return { ok: true, role: ROLES.ADMIN, message: '已切换为管理员模式' };
}

function requireAdmin(actionName = '该操作') {
  if (isAdmin()) return true;
  wx.showToast({
    title: `普通用户无权进行${actionName}`,
    icon: 'none'
  });
  return false;
}

/**
 * 通用角色切换交互弹窗（供各页面复用）
 * @param {Function} onChanged 角色变更成功后的回调
 */
function promptRoleSwitch(onChanged) {
  if (isAdmin()) {
    wx.showModal({
      title: '切换为普通用户',
      content: '切换后将进入只读查看模式，隐藏所有新建、编辑、删除和记分功能。确定切换吗？',
      confirmText: '切换普通用户',
      confirmColor: theme.dialogColor(),
      success: (res) => {
        if (res.confirm) {
          switchToViewer();
          wx.showToast({ title: '已切换为普通用户', icon: 'success' });
          if (typeof onChanged === 'function') onChanged(ROLES.VIEWER);
        }
      }
    });
    return;
  }

  wx.showModal({
    title: '验证管理员身份',
    editable: true,
    placeholderText: `请输入管理员口令（默认 ${DEFAULT_PASSCODE}）`,
    confirmText: '验证切换',
    confirmColor: theme.dialogColor(),
    success: (res) => {
      if (!res.confirm) return;
      const result = switchToAdmin(res.content);
      if (result.ok) {
        wx.showToast({ title: '已切换为管理员', icon: 'success' });
        if (typeof onChanged === 'function') onChanged(ROLES.ADMIN);
      } else {
        wx.showToast({ title: result.message, icon: 'none' });
      }
    }
  });
}

module.exports = {
  ROLES,
  DEFAULT_PASSCODE,
  getRole,
  isAdmin,
  getRoleLabel,
  getPasscode,
  setPasscode,
  switchToViewer,
  switchToAdmin,
  requireAdmin,
  promptRoleSwitch
};
