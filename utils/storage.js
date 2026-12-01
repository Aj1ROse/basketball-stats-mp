const KEYS = {
  TEAMS: 'bball_teams_v1',
  MATCHES: 'bball_matches_v1',
  SCHEDULES: 'bball_schedules_v1',
  INITIALIZED: 'bball_initialized_v1'
};

// 与小程序 input maxlength 一致，按 JavaScript UTF-16 长度计数。
const TEAM_NAME_MAX_LENGTH = 24;
const STAFF_LIMITS = { referees: 3, scorers: 2 };

function normalizeStaff(values, kind) {
  if (!Object.prototype.hasOwnProperty.call(STAFF_LIMITS, kind)) throw new Error('无效的执裁人员类型');
  const names = [...new Set((Array.isArray(values) ? values : [])
    .filter((v) => typeof v === 'string').map((v) => v.trim()).filter(Boolean))];
  if (names.length > STAFF_LIMITS[kind]) throw new Error(`最多添加 ${STAFF_LIMITS[kind]} 名${kind === 'referees' ? '裁判' : '记录员'}`);
  return names;
}
function normalizeOfficials(record) {
  return { ...record, referees: normalizeStaff(record.referees, 'referees'), scorers: normalizeStaff(record.scorers, 'scorers') };
}

function uid(prefix) {
  return `${prefix}_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
}

function formatDate(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatTime(d = new Date()) {
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

function buildSeedSchedules() {
  const now = new Date();
  const in3Hours = new Date(now.getTime() + 3 * 60 * 60 * 1000);
  const in2Days = new Date(now.getTime() + 2 * 24 * 60 * 60 * 1000);
  const in5Days = new Date(now.getTime() + 5 * 24 * 60 * 60 * 1000);

  return [
    {
      id: 'sch_seed_1',
      title: 'CUIT 软工 vs 大气 · 三番决胜场',
      date: formatDate(in3Hours),
      time: `${String(in3Hours.getHours()).padStart(2, '0')}:30`,
      venue: '奥体中心室内篮球馆 2号场',
      homeTeamId: 'team_thunder',
      homeTeamName: '软工',
      awayTeamId: 'team_storm',
      awayTeamName: '大气',
      note: '主队穿橙/深色球衣，提前15分钟到场热身',
      referees: ['张伟', '李强', '王峰'],
      scorers: ['赵敏', '陈曦'],
      status: 'upcoming',
      matchId: '',
      createdAt: Date.now()
    },
    {
      id: 'sch_seed_2',
      title: 'CUIT 大气 vs 软工 · 周末邀请赛',
      date: formatDate(in2Days),
      time: '19:30',
      venue: '滨江体育公园灯光球场 A场',
      homeTeamId: 'team_storm',
      homeTeamName: '大气',
      awayTeamId: 'team_thunder',
      awayTeamName: '软工',
      note: '4节制全场，每节10分钟',
      referees: ['陈涛', '刘杰'],
      scorers: ['孙倩'],
      status: 'upcoming',
      matchId: '',
      createdAt: Date.now() - 1000
    },
    {
      id: 'sch_seed_3',
      title: 'CUIT 软工 vs 大气 · 月度积分赛',
      date: formatDate(in5Days),
      time: '20:00',
      venue: '星光运动中心 1号主场',
      homeTeamId: 'team_thunder',
      homeTeamName: '软工',
      awayTeamId: 'team_storm',
      awayTeamName: '大气',
      note: '双方按球队库名单参赛，前五人为首发',
      referees: ['李强', '王峰'],
      scorers: ['赵敏', '孙倩'],
      status: 'upcoming',
      matchId: '',
      createdAt: Date.now() - 2000
    }
  ];
}

function buildSeedData() {
  const teams = [
    {
      id: 'team_thunder',
      name: '软工',
      logo: '',
      color: '#EA580C',
      players: [
        { id: 'rp_1', number: '7', name: '陈明轩', position: 'PG', height: '178', weight: '72', bio: '球队组织大脑，擅长挡拆传导与关键抢断' },
        { id: 'rp_2', number: '11', name: '林子豪', position: 'SG', height: '183', weight: '76', bio: '底角冷血三分射手，无球跑位积极' },
        { id: 'rp_3', number: '23', name: '周凯文', position: 'SF', height: '188', weight: '84', bio: '全能锋线核心，能突能投，关键球稳健' },
        { id: 'rp_4', number: '34', name: '张大鹏', position: 'PF', height: '191', weight: '90', bio: '强硬内线蓝领，擅长护框封盖与二次进攻' },
        { id: 'rp_5', number: '15', name: '王志远', position: 'C', height: '195', weight: '96', bio: '禁区篮板怪兽，前场板拼抢凶悍' },
        { id: 'rp_11', number: '8', name: '李泽宇', position: 'SG', height: '181', weight: '74', bio: '替补后卫，擅长接球投篮' },
        { id: 'rp_12', number: '9', name: '赵天', position: 'SF', height: '185', weight: '80', bio: '轮换锋线，积极拼抢篮板' },
        { id: 'rp_13', number: '21', name: '周航', position: 'PF', height: '190', weight: '88', bio: '替补内线，擅长协防' }
      ]
    },
    {
      id: 'team_storm',
      name: '大气',
      logo: '',
      color: '#2563EB',
      players: [
        { id: 'rp_6', number: '3', name: '赵一帆', position: 'PG', height: '176', weight: '70', bio: '闪电速度控卫，反击推进极具威胁' },
        { id: 'rp_7', number: '9', name: '孙浩然', position: 'SG', height: '182', weight: '75', bio: '急停跳投稳定，外线火力支援点' },
        { id: 'rp_8', number: '24', name: '刘振宇', position: 'SF', height: '187', weight: '82', bio: '头号得分手，持球单打与三分兼备' },
        { id: 'rp_9', number: '10', name: '吴嘉诚', position: 'PF', height: '189', weight: '86', bio: '机动型四号位，擅长协防与空切终结' },
        { id: 'rp_10', number: '0', name: '郑海洋', position: 'C', height: '194', weight: '94', bio: '防守大闸，篮板与盖帽输出稳定' },
        { id: 'rp_14', number: '5', name: '何鑫', position: 'SG', height: '180', weight: '73', bio: '替补得分后卫' },
        { id: 'rp_15', number: '12', name: '冯宇', position: 'SF', height: '186', weight: '81', bio: '轮换锋线，攻防积极' },
        { id: 'rp_16', number: '33', name: '许阳', position: 'C', height: '193', weight: '92', bio: '替补中锋，保护篮板' }
      ]
    }
  ];

  const baseTime1 = Date.now() - 1000 * 60 * 60 * 48;
  const makeEvents = (rawList, baseTime) =>
    rawList.map((item, idx) => ({
      id: `ev_seed_${baseTime}_${idx}`,
      quarter: item[0],
      teamSide: item[1],
      playerId: item[2],
      type: item[3],
      timestamp: baseTime + idx * 45000
    }));

  const cloneRoster = (team, matchPrefix) => ({
    rosterTeamId: team.id,
    name: team.name,
    color: team.color,
    players: team.players.map((p) => ({
      id: `${matchPrefix}_${p.id}`,
      rosterPlayerId: p.id,
      number: p.number,
      name: p.name,
      position: p.position
    }))
  });

  // Match 1: 软工 vs 大气 (37 : 33)
  const m1Raw = [
    // Q1
    ['Q1', 'home', 'm1_rp_1', '3pm'],
    ['Q1', 'home', 'm1_rp_3', 'ast'],
    ['Q1', 'away', 'm1_rp_8', '2pm'],
    ['Q1', 'home', 'm1_rp_3', '2pm'],
    ['Q1', 'home', 'm1_rp_1', 'ast'],
    ['Q1', 'away', 'm1_rp_6', '3pa_miss'],
    ['Q1', 'home', 'm1_rp_5', 'dreb'],
    ['Q1', 'home', 'm1_rp_4', '2pa_miss'],
    ['Q1', 'home', 'm1_rp_5', 'oreb'],
    ['Q1', 'home', 'm1_rp_5', '2pm'],
    ['Q1', 'away', 'm1_rp_6', '3pm'],
    ['Q1', 'away', 'm1_rp_10', 'blk'],
    ['Q1', 'away', 'm1_rp_8', '2pm'],
    ['Q1', 'home', 'm1_rp_2', '3pm'],
    ['Q1', 'away', 'm1_rp_9', 'tov'],
    ['Q1', 'home', 'm1_rp_1', 'stl'],
    // Q2
    ['Q2', 'away', 'm1_rp_8', '3pm'],
    ['Q2', 'away', 'm1_rp_6', 'ast'],
    ['Q2', 'home', 'm1_rp_3', '2pm'],
    ['Q2', 'home', 'm1_rp_3', 'ftm'],
    ['Q2', 'away', 'm1_rp_10', 'pf'],
    ['Q2', 'away', 'm1_rp_7', '2pm'],
    ['Q2', 'home', 'm1_rp_2', '3pa_miss'],
    ['Q2', 'away', 'm1_rp_10', 'dreb'],
    ['Q2', 'away', 'm1_rp_8', '2pm'],
    ['Q2', 'home', 'm1_rp_1', '2pm'],
    ['Q2', 'home', 'm1_rp_4', 'oreb'],
    ['Q2', 'home', 'm1_rp_4', '2pm'],
    ['Q2', 'away', 'm1_rp_6', 'ftm'],
    ['Q2', 'away', 'm1_rp_6', 'ftm'],
    ['Q2', 'home', 'm1_rp_5', 'pf'],
    // Q3
    ['Q3', 'home', 'm1_rp_3', '3pm'],
    ['Q3', 'home', 'm1_rp_1', 'ast'],
    ['Q3', 'away', 'm1_rp_7', '3pm'],
    ['Q3', 'away', 'm1_rp_6', 'ast'],
    ['Q3', 'home', 'm1_rp_5', '2pm'],
    ['Q3', 'home', 'm1_rp_3', 'ast'],
    ['Q3', 'away', 'm1_rp_8', '2pa_miss'],
    ['Q3', 'away', 'm1_rp_10', 'oreb'],
    ['Q3', 'away', 'm1_rp_10', '2pm'],
    ['Q3', 'home', 'm1_rp_2', '3pm'],
    ['Q3', 'home', 'm1_rp_1', 'ast'],
    ['Q3', 'away', 'm1_rp_9', '2pm'],
    ['Q3', 'home', 'm1_rp_4', 'blk'],
    ['Q3', 'home', 'm1_rp_3', 'dreb'],
    ['Q3', 'home', 'm1_rp_3', '2pm'],
    ['Q3', 'away', 'm1_rp_6', '3pm'],
    // Q4
    ['Q4', 'away', 'm1_rp_8', '3pm'],
    ['Q4', 'away', 'm1_rp_6', 'ast'],
    ['Q4', 'home', 'm1_rp_3', '2pm'],
    ['Q4', 'home', 'm1_rp_1', 'stl'],
    ['Q4', 'home', 'm1_rp_1', '2pm'],
    ['Q4', 'away', 'm1_rp_7', '3pa_miss'],
    ['Q4', 'home', 'm1_rp_5', 'dreb'],
    ['Q4', 'home', 'm1_rp_3', 'ftm'],
    ['Q4', 'home', 'm1_rp_3', 'ftm'],
    ['Q4', 'away', 'm1_rp_9', 'pf'],
    ['Q4', 'away', 'm1_rp_8', '2pm'],
    ['Q4', 'away', 'm1_rp_10', 'dreb'],
    ['Q4', 'home', 'm1_rp_2', '2pa_miss'],
    ['Q4', 'away', 'm1_rp_6', '2pm'],
    ['Q4', 'home', 'm1_rp_3', '3pm'],
    ['Q4', 'home', 'm1_rp_1', 'ast'],
    ['Q4', 'away', 'm1_rp_8', 'tov'],
    ['Q4', 'home', 'm1_rp_5', 'dreb'],
    ['Q4', 'home', 'm1_rp_1', 'ftm'],
    ['Q4', 'home', 'm1_rp_1', 'fta_miss']
  ];

  // Match 2: 大气 vs 软工 (28 : 23)
  const baseTime2 = Date.now() - 1000 * 60 * 60 * 18;
  const m2Raw = [
    ['Q1', 'home', 'm2_rp_8', '3pm'],
    ['Q1', 'home', 'm2_rp_6', 'ast'],
    ['Q1', 'away', 'm2_rp_3', '2pm'],
    ['Q1', 'home', 'm2_rp_10', 'oreb'],
    ['Q1', 'home', 'm2_rp_10', '2pm'],
    ['Q1', 'away', 'm2_rp_1', '3pm'],
    ['Q1', 'home', 'm2_rp_6', '2pm'],
    ['Q1', 'away', 'm2_rp_2', '3pa_miss'],
    ['Q1', 'home', 'm2_rp_10', 'dreb'],
    ['Q2', 'home', 'm2_rp_7', '3pm'],
    ['Q2', 'home', 'm2_rp_6', 'ast'],
    ['Q2', 'away', 'm2_rp_3', '2pm'],
    ['Q2', 'away', 'm2_rp_3', 'dreb'],
    ['Q2', 'home', 'm2_rp_8', '2pm'],
    ['Q2', 'home', 'm2_rp_8', 'ftm'],
    ['Q2', 'away', 'm2_rp_4', 'pf'],
    ['Q2', 'away', 'm2_rp_5', 'oreb'],
    ['Q2', 'away', 'm2_rp_5', '2pm'],
    ['Q2', 'home', 'm2_rp_9', '2pm'],
    ['Q3', 'away', 'm2_rp_2', '3pm'],
    ['Q3', 'away', 'm2_rp_1', 'ast'],
    ['Q3', 'home', 'm2_rp_8', '3pm'],
    ['Q3', 'home', 'm2_rp_6', 'stl'],
    ['Q3', 'home', 'm2_rp_6', '2pm'],
    ['Q3', 'away', 'm2_rp_3', '3pm'],
    ['Q3', 'away', 'm2_rp_1', 'ast'],
    ['Q3', 'home', 'm2_rp_10', 'blk'],
    ['Q3', 'home', 'm2_rp_7', '2pm'],
    ['Q4', 'away', 'm2_rp_3', '2pm'],
    ['Q4', 'away', 'm2_rp_5', 'dreb'],
    ['Q4', 'home', 'm2_rp_8', '2pm'],
    ['Q4', 'home', 'm2_rp_6', 'ast'],
    ['Q4', 'away', 'm2_rp_1', '2pm'],
    ['Q4', 'away', 'm2_rp_1', 'ftm'],
    ['Q4', 'home', 'm2_rp_9', 'pf'],
    ['Q4', 'home', 'm2_rp_8', 'ftm'],
    ['Q4', 'home', 'm2_rp_8', 'ftm'],
    ['Q4', 'away', 'm2_rp_2', '3pm'],
    ['Q4', 'home', 'm2_rp_10', 'dreb'],
    ['Q4', 'home', 'm2_rp_6', '2pm']
  ];

  const d1 = new Date(baseTime1);
  const d2 = new Date(baseTime2);

  const matches = [
    {
      id: 'match_seed_2',
      title: 'CUIT 大气 vs 软工 · 二番战',
      date: formatDate(d2),
      createdAt: baseTime2,
      status: 'finished',
      currentQuarter: 'Q4',
      homeTeam: cloneRoster(teams[1], 'm2'),
      awayTeam: cloneRoster(teams[0], 'm2'),
      events: makeEvents(m2Raw, baseTime2)
    },
    {
      id: 'match_seed_1',
      title: 'CUIT 软工 vs 大气 · 揭幕战',
      date: formatDate(d1),
      createdAt: baseTime1,
      status: 'finished',
      currentQuarter: 'Q4',
      homeTeam: cloneRoster(teams[0], 'm1'),
      awayTeam: cloneRoster(teams[1], 'm1'),
      events: makeEvents(m1Raw, baseTime1)
    }
  ];

  const schedules = buildSeedSchedules();

  return { teams, matches, schedules };
}

function ensureInitialized() {
  const inited = wx.getStorageSync(KEYS.INITIALIZED);
  if (!inited) {
    resetToSeedData();
    return;
  }
  // 兼容已有老缓存，自动补齐演示赛程
  const existingSchedules = wx.getStorageSync(KEYS.SCHEDULES);
  if (!Array.isArray(existingSchedules)) {
    wx.setStorageSync(KEYS.SCHEDULES, buildSeedSchedules());
  }
}

function resetToSeedData() {
  const { teams, matches, schedules } = buildSeedData();
  wx.setStorageSync(KEYS.TEAMS, teams);
  wx.setStorageSync(KEYS.MATCHES, matches);
  wx.setStorageSync(KEYS.SCHEDULES, schedules);
  wx.setStorageSync(KEYS.INITIALIZED, true);
}

function clearAllData() {
  wx.setStorageSync(KEYS.TEAMS, []);
  wx.setStorageSync(KEYS.MATCHES, []);
  wx.setStorageSync(KEYS.SCHEDULES, []);
  wx.setStorageSync(KEYS.INITIALIZED, true);
}

function getTeams() {
  ensureInitialized();
  const teams = wx.getStorageSync(KEYS.TEAMS);
  return Array.isArray(teams)
    ? teams.map((team) => ({ ...team, logo: typeof team.logo === 'string' ? team.logo : '' }))
    : [];
}

function saveTeams(teams) {
  wx.setStorageSync(KEYS.TEAMS, teams.map((team) => ({
    ...team,
    logo: typeof team.logo === 'string' ? team.logo : ''
  })));
}

function validateTeamName(value, excludeTeamId = '') {
  const name = typeof value === 'string' ? value.trim() : '';
  if (!name) throw new Error('请输入球队名称');
  if (name.length > TEAM_NAME_MAX_LENGTH) {
    throw new Error(`球队名称最多 ${TEAM_NAME_MAX_LENGTH} 个字符`);
  }
  const teams = getTeams();
  const current = teams.find((team) => team.id === excludeTeamId);
  // 旧版本允许创建重名球队；保持原名换图不应被旧重复名称锁住。
  if (current && (current.name || '').trim() === name) return name;
  if (teams.some((team) => team.id !== excludeTeamId &&
    (team.name || '').trim() === name)) {
    throw new Error('球队名称已存在，请换一个名称');
  }
  return name;
}

function updateTeam(teamId, patch) {
  if (typeof teamId !== 'string' || !teamId) return null;
  const teams = getTeams();
  const index = teams.findIndex((team) => team.id === teamId);
  if (index < 0) return null;
  const changes = patch && typeof patch === 'object' ? patch : {};
  const current = teams[index];
  const name = Object.prototype.hasOwnProperty.call(changes, 'name')
    ? validateTeamName(changes.name, teamId)
    : current.name;
  if (Object.prototype.hasOwnProperty.call(changes, 'logo') && typeof changes.logo !== 'string') {
    throw new Error('球队图片无效，请重新选择');
  }
  // 只允许更新资料，不接收 id、players 等关联字段，也不改写比赛/赛程快照。
  const updated = {
    ...current,
    name,
    logo: Object.prototype.hasOwnProperty.call(changes, 'logo') ? changes.logo.trim() : current.logo
  };
  teams[index] = updated;
  saveTeams(teams);
  return updated;
}

function getRosterPlayer(teamId, playerId) {
  const teams = getTeams();
  let foundTeam = null;
  let foundPlayer = null;
  for (let i = 0; i < teams.length; i += 1) {
    const t = teams[i];
    if (teamId && t.id !== teamId) continue;
    const p = (t.players || []).find((item) => item.id === playerId);
    if (p) {
      foundTeam = t;
      foundPlayer = p;
      break;
    }
  }
  if (!foundPlayer) return null;
  return { team: foundTeam, player: foundPlayer };
}

function updateRosterPlayer(teamId, playerId, patch) {
  const teams = getTeams();
  const team = teams.find((t) => t.id === teamId);
  if (!team) return null;
  const idx = (team.players || []).findIndex((p) => p.id === playerId);
  if (idx < 0) return null;
  team.players[idx] = { ...team.players[idx], ...patch };
  saveTeams(teams);
  return team.players[idx];
}

function getMatches() {
  ensureInitialized();
  const list = wx.getStorageSync(KEYS.MATCHES);
  return (Array.isArray(list) ? list : []).map(normalizeOfficials);
}

function saveMatches(matches) {
  const normalized = matches.map(normalizeOfficials);
  wx.setStorageSync(KEYS.MATCHES, normalized);
}

function getMatchById(matchId) {
  const matches = getMatches();
  return matches.find((m) => m.id === matchId) || null;
}

function upsertMatch(match) {
  match = normalizeOfficials(match);
  const matches = getMatches();
  const idx = matches.findIndex((m) => m.id === match.id);
  if (idx >= 0) {
    matches[idx] = match;
  } else {
    matches.unshift(match);
  }
  saveMatches(matches);
  return match;
}

function deleteMatch(matchId) {
  const matches = getMatches().filter((m) => m.id !== matchId);
  saveMatches(matches);
}

function getSchedules() {
  ensureInitialized();
  const list = wx.getStorageSync(KEYS.SCHEDULES);
  return (Array.isArray(list) ? list : []).map(normalizeOfficials);
}

function saveSchedules(schedules) {
  const normalized = schedules.map(normalizeOfficials);
  wx.setStorageSync(KEYS.SCHEDULES, normalized);
}

function getScheduleById(scheduleId) {
  const list = getSchedules();
  return list.find((s) => s.id === scheduleId) || null;
}

function upsertSchedule(schedule) {
  schedule = normalizeOfficials(schedule);
  const list = getSchedules();
  const idx = list.findIndex((s) => s.id === schedule.id);
  if (idx >= 0) {
    list[idx] = schedule;
  } else {
    list.unshift(schedule);
  }
  saveSchedules(list);
  return schedule;
}

function deleteSchedule(scheduleId) {
  const list = getSchedules().filter((s) => s.id !== scheduleId);
  saveSchedules(list);
}

module.exports = {
  STAFF_LIMITS, normalizeStaff, normalizeOfficials,
  TEAM_NAME_MAX_LENGTH,
  uid,
  formatDate,
  formatTime,
  ensureInitialized,
  resetToSeedData,
  clearAllData,
  getTeams,
  saveTeams,
  validateTeamName,
  updateTeam,
  getRosterPlayer,
  updateRosterPlayer,
  getMatches,
  saveMatches,
  getMatchById,
  upsertMatch,
  deleteMatch,
  getSchedules,
  saveSchedules,
  getScheduleById,
  upsertSchedule,
  deleteSchedule
};
