const assert = require('assert');
const fs = require('fs');
const path = require('path');

// Mock WeChat wx global for testing storage + seed data + auth
const memoryStore = {};
let lastToast = '';
global.wx = {
  getStorageSync: (k) => memoryStore[k],
  setStorageSync: (k, v) => {
    memoryStore[k] = v;
  },
  showToast: (opts) => {
    lastToast = opts.title || '';
  }
};

const stats = require('../utils/stats');
const storage = require('../utils/storage');
const auth = require('../utils/auth');

console.log('--- Running Basketball Stats Mini Program Tests ---');

// 1. Test exact formula calculations (PTS, FG%, 3P%, FT%, OREB/DREB/REB, EFF, MVP)
const testMatch = {
  id: 'test_m1',
  title: '单元测试赛',
  date: '2026-11-30',
  status: 'finished',
  currentQuarter: 'OT',
  homeTeam: {
    name: '红队',
    players: [
      { id: 'h1', rosterPlayerId: 'p1', number: '23', name: '张三' },
      { id: 'h2', rosterPlayerId: 'p2', number: '7', name: '李四' }
    ]
  },
  awayTeam: {
    name: '蓝队',
    players: [
      { id: 'a1', rosterPlayerId: 'p3', number: '10', name: '王五' }
    ]
  },
  events: [
    // 张三: 2x 2pm (4pts), 1x 2pa_miss, 2x 3pm (6pts), 1x 3pa_miss, 1x ftm (1pt), 1x fta_miss
    // PTS = 11, FGM = 4, FGA = 6 (66.7%), 3PM = 2, 3PA = 3 (66.7%), FTM = 1, FTA = 2 (50%)
    // OREB = 2, DREB = 3 (REB = 5), AST = 4, STL = 1, BLK = 1, TOV = 2, PF = 1
    // EFF = 11 + 5 + 4 + 1 + 1 - (6-4) - (2-1) - 2 = 22 - 2 - 1 - 2 = 17
    { id: 'e1', quarter: 'Q1', teamSide: 'home', playerId: 'h1', type: '2pm', timestamp: 1000 },
    { id: 'e2', quarter: 'Q1', teamSide: 'home', playerId: 'h1', type: '2pm', timestamp: 2000 },
    { id: 'e3', quarter: 'Q1', teamSide: 'home', playerId: 'h1', type: '2pa_miss', timestamp: 3000 },
    { id: 'e4', quarter: 'Q2', teamSide: 'home', playerId: 'h1', type: '3pm', timestamp: 4000 },
    { id: 'e5', quarter: 'Q2', teamSide: 'home', playerId: 'h1', type: '3pm', timestamp: 5000 },
    { id: 'e6', quarter: 'Q2', teamSide: 'home', playerId: 'h1', type: '3pa_miss', timestamp: 6000 },
    { id: 'e7', quarter: 'Q3', teamSide: 'home', playerId: 'h1', type: 'ftm', timestamp: 7000 },
    { id: 'e8', quarter: 'Q3', teamSide: 'home', playerId: 'h1', type: 'fta_miss', timestamp: 8000 },
    { id: 'e9', quarter: 'Q3', teamSide: 'home', playerId: 'h1', type: 'oreb', timestamp: 9000 },
    { id: 'e10', quarter: 'Q3', teamSide: 'home', playerId: 'h1', type: 'oreb', timestamp: 10000 },
    { id: 'e11', quarter: 'Q3', teamSide: 'home', playerId: 'h1', type: 'dreb', timestamp: 11000 },
    { id: 'e12', quarter: 'Q3', teamSide: 'home', playerId: 'h1', type: 'dreb', timestamp: 12000 },
    { id: 'e13', quarter: 'Q3', teamSide: 'home', playerId: 'h1', type: 'dreb', timestamp: 13000 },
    { id: 'e14', quarter: 'Q4', teamSide: 'home', playerId: 'h1', type: 'ast', timestamp: 14000 },
    { id: 'e15', quarter: 'Q4', teamSide: 'home', playerId: 'h1', type: 'ast', timestamp: 15000 },
    { id: 'e16', quarter: 'Q4', teamSide: 'home', playerId: 'h1', type: 'ast', timestamp: 16000 },
    { id: 'e17', quarter: 'Q4', teamSide: 'home', playerId: 'h1', type: 'ast', timestamp: 17000 },
    { id: 'e18', quarter: 'Q4', teamSide: 'home', playerId: 'h1', type: 'stl', timestamp: 18000 },
    { id: 'e19', quarter: 'Q4', teamSide: 'home', playerId: 'h1', type: 'blk', timestamp: 19000 },
    { id: 'e20', quarter: 'Q4', teamSide: 'home', playerId: 'h1', type: 'tov', timestamp: 20000 },
    { id: 'e21', quarter: 'Q4', teamSide: 'home', playerId: 'h1', type: 'tov', timestamp: 21000 },
    { id: 'e22', quarter: 'Q4', teamSide: 'home', playerId: 'h1', type: 'pf', timestamp: 22000 },

    // 李四: 1x 3pm in OT (3pts) -> Home total = 14
    { id: 'e23', quarter: 'OT', teamSide: 'home', playerId: 'h2', type: '3pm', timestamp: 23000 },

    // 王五 (蓝队): 4x 3pm (12pts) + 8 dreb -> EFF = 20 (higher than 张三's 17, but 蓝队 lost 12:14!)
    { id: 'e24', quarter: 'Q1', teamSide: 'away', playerId: 'a1', type: '3pm', timestamp: 24000 },
    { id: 'e25', quarter: 'Q2', teamSide: 'away', playerId: 'a1', type: '3pm', timestamp: 25000 },
    { id: 'e26', quarter: 'Q3', teamSide: 'away', playerId: 'a1', type: '3pm', timestamp: 26000 },
    { id: 'e27', quarter: 'Q4', teamSide: 'away', playerId: 'a1', type: '3pm', timestamp: 27000 },
    { id: 'e28', quarter: 'Q4', teamSide: 'away', playerId: 'a1', type: 'dreb', timestamp: 28000 },
    { id: 'e29', quarter: 'Q4', teamSide: 'away', playerId: 'a1', type: 'dreb', timestamp: 29000 },
    { id: 'e30', quarter: 'Q4', teamSide: 'away', playerId: 'a1', type: 'dreb', timestamp: 30000 },
    { id: 'e31', quarter: 'Q4', teamSide: 'away', playerId: 'a1', type: 'dreb', timestamp: 31000 },
    { id: 'e32', quarter: 'Q4', teamSide: 'away', playerId: 'a1', type: 'dreb', timestamp: 32000 },
    { id: 'e33', quarter: 'Q4', teamSide: 'away', playerId: 'a1', type: 'dreb', timestamp: 33000 },
    { id: 'e34', quarter: 'Q4', teamSide: 'away', playerId: 'a1', type: 'dreb', timestamp: 34000 },
    { id: 'e35', quarter: 'Q4', teamSide: 'away', playerId: 'a1', type: 'dreb', timestamp: 35000 }
  ]
};

const res = stats.computeMatchStats(testMatch);
const p1 = res.playerMap['h1'];

assert.strictEqual(res.homeScore, 14, 'Home score should be 14');
assert.strictEqual(res.awayScore, 12, 'Away score should be 12');
assert.strictEqual(res.winnerSide, 'home');
assert.strictEqual(res.quarterScores.Q1.home, 4);
assert.strictEqual(res.quarterScores.Q2.home, 6);
assert.strictEqual(res.quarterScores.Q3.home, 1);
assert.strictEqual(res.quarterScores.OT.home, 3);
assert.strictEqual(res.quarterList.length, 5, 'Should include OT when OT events exist');

assert.strictEqual(p1.pts, 11);
assert.strictEqual(p1.fgm, 4);
assert.strictEqual(p1.fga, 6);
assert.strictEqual(p1.fgPct, 66.7);
assert.strictEqual(p1.tpm, 2);
assert.strictEqual(p1.tpa, 3);
assert.strictEqual(p1.tpPct, 66.7);
assert.strictEqual(p1.ftm, 1);
assert.strictEqual(p1.fta, 2);
assert.strictEqual(p1.ftPct, 50);
assert.strictEqual(p1.oreb, 2);
assert.strictEqual(p1.dreb, 3);
assert.strictEqual(p1.reb, 5);
assert.strictEqual(p1.ast, 4);
assert.strictEqual(p1.stl, 1);
assert.strictEqual(p1.blk, 1);
assert.strictEqual(p1.tov, 2);
assert.strictEqual(p1.pf, 1);
assert.strictEqual(p1.eff, 17, 'EFF should match NBA/FIBA formula');

// Winner MVP vs Overall MVP
assert.strictEqual(res.mvp.id, 'h1', 'Winner MVP should be home team highest EFF (张三)');
assert.strictEqual(res.overallMvp.id, 'a1', 'Overall MVP should be overall highest EFF (王五)');
console.log('✓ Single match stats, quarter breakdown, EFF, and MVP assertions passed');

// 2. Test seed data + leaderboard aggregation
storage.resetToSeedData();
const seedMatches = storage.getMatches();
const seedTeams = storage.getTeams();
assert.strictEqual(seedTeams.length, 2);
assert.strictEqual(seedMatches.length, 2);

const ptsAvgBoard = stats.computeLeaderboard(seedMatches, { metric: 'pts', mode: 'avg' });
const ptsTotalBoard = stats.computeLeaderboard(seedMatches, { metric: 'pts', mode: 'total' });
const fgBoard = stats.computeLeaderboard(seedMatches, { metric: 'fgPct', mode: 'avg' });

assert.strictEqual(ptsAvgBoard.list.length, 10, 'All 10 seed players should be aggregated across 2 matches');
assert.strictEqual(ptsAvgBoard.list[0].gp, 2, 'Top player played 2 games');
assert.strictEqual(ptsTotalBoard.list[0].pts >= ptsTotalBoard.list[1].pts, true);
assert.strictEqual(fgBoard.list.every((p) => p.fga >= 5), true, 'FG% board must enforce min 5 FGA threshold');
console.log(`✓ Seed leaderboard verified: #1 scorer ${ptsAvgBoard.list[0].name} (${ptsAvgBoard.list[0].displayValue} PPG, EFF ${ptsAvgBoard.list[0].avgEff})`);

// 3. Test text report formatting
const m0Computed = stats.computeMatchStats(seedMatches[0]);
const reportText = stats.formatTextReport(seedMatches[0], m0Computed);
assert.ok(reportText.includes('本场MVP'), 'Text report should include MVP line');
assert.ok(reportText.includes('节次：'), 'Text report should include quarter line');
console.log('✓ Text report formatting verified');

// 3.5 Test player profile stats & roster player update
const profileStats = stats.computePlayerProfileStats(seedMatches, { rosterPlayerId: 'rp_3' });
assert.strictEqual(profileStats.gp, 2, '周凯文 played 2 seed matches');
assert.strictEqual(profileStats.wins, 1, '周凯文 won 1 seed match');
assert.strictEqual(profileStats.losses, 1, '周凯文 lost 1 seed match');
assert.strictEqual(profileStats.winRateText, '50%');
assert.ok(profileStats.careerHighs.pts > 0, 'Career high pts should be recorded');
assert.strictEqual(profileStats.gameLogs.length, 2);

const updatedPlayer = storage.updateRosterPlayer('team_thunder', 'rp_3', { height: '189', bio: '更新简介' });
assert.strictEqual(updatedPlayer.height, '189');
assert.strictEqual(storage.getRosterPlayer('team_thunder', 'rp_3').player.bio, '更新简介');
console.log('✓ Player profile career stats, career highs, and profile edit persistence verified');

// 3.6 Test schedule countdown & CRUD
const seedSchedules = storage.getSchedules();
assert.strictEqual(seedSchedules.length, 3, 'Should seed 3 upcoming schedules');

const fixedNow = new Date(2026, 10, 30, 17, 0, 0).getTime(); // 2026-11-30 17:00
const cdDays = stats.formatScheduleCountdown('2026-12-02', '19:30', fixedNow);
assert.strictEqual(cdDays.countdownText, '距离开打还有 2天 2小时');
assert.strictEqual(cdDays.badgeType, 'upcoming');

const cdHours = stats.formatScheduleCountdown('2026-11-30', '19:30', fixedNow);
assert.strictEqual(cdHours.countdownText, '还有 2小时 30分钟开打');
assert.strictEqual(cdHours.badgeType, 'soon');

const cdUrgent = stats.formatScheduleCountdown('2026-11-30', '17:20', fixedNow);
assert.strictEqual(cdUrgent.countdownText, '即将开打（还有 20 分钟）');
assert.strictEqual(cdUrgent.badgeType, 'urgent');

const cdReady = stats.formatScheduleCountdown('2026-11-30', '16:30', fixedNow);
assert.strictEqual(cdReady.badgeType, 'ready');

storage.upsertSchedule({
  id: 'sch_test_new',
  title: '测试赛程',
  date: '2026-12-10',
  time: '20:00',
  venue: '测试球馆',
  homeTeamName: '红队',
  awayTeamName: '蓝队',
  status: 'upcoming'
});
assert.ok(storage.getScheduleById('sch_test_new'), 'Schedule upsert should persist');
storage.deleteSchedule('sch_test_new');
assert.strictEqual(storage.getScheduleById('sch_test_new'), null, 'Schedule delete should remove');
console.log('✓ Schedule countdown calculation and CRUD verified');

// 3.7 Test Role-Based Access Control (viewer vs admin + passcode)
assert.strictEqual(auth.getRole(), auth.ROLES.VIEWER, 'Fresh install should default to viewer');
assert.strictEqual(auth.isAdmin(), false);
assert.strictEqual(auth.requireAdmin('删除比赛'), false, 'Viewer should be blocked from admin actions');
assert.ok(lastToast.includes('普通用户无权'));

const badLogin = auth.switchToAdmin('0000');
assert.strictEqual(badLogin.ok, false, 'Wrong passcode must fail');
assert.strictEqual(auth.isAdmin(), false);

const okLogin = auth.switchToAdmin('1234');
assert.strictEqual(okLogin.ok, true, 'Default passcode 1234 should unlock admin');
assert.strictEqual(auth.isAdmin(), true);
assert.strictEqual(auth.requireAdmin('删除比赛'), true);

assert.strictEqual(auth.setPasscode('12').ok, false, 'Short passcode should be rejected');
assert.strictEqual(auth.setPasscode('8888').ok, true, 'Custom 4+ char passcode should succeed');

auth.switchToViewer();
assert.strictEqual(auth.isAdmin(), false, 'Switch back to viewer should revoke admin');
assert.strictEqual(auth.switchToAdmin('1234').ok, false, 'Old passcode should fail after update');
assert.strictEqual(auth.switchToAdmin('8888').ok, true, 'New passcode should unlock admin');
console.log('✓ RBAC role switching, passcode verification, and viewer guards verified');

// 4. Validate all JSON files and app.json page paths & icon assets
const rootDir = path.resolve(__dirname, '..');
const appJson = JSON.parse(fs.readFileSync(path.join(rootDir, 'app.json'), 'utf8'));

appJson.pages.forEach((p) => {
  ['.js', '.json', '.wxml', '.wxss'].forEach((ext) => {
    const fp = path.join(rootDir, `${p}${ext}`);
    assert.ok(fs.existsSync(fp), `Missing page file: ${p}${ext}`);
    if (ext === '.json') {
      JSON.parse(fs.readFileSync(fp, 'utf8'));
    }
  });
});

appJson.tabBar.list.forEach((tab) => {
  assert.ok(fs.existsSync(path.join(rootDir, tab.iconPath)), `Missing icon: ${tab.iconPath}`);
  assert.ok(fs.existsSync(path.join(rootDir, tab.selectedIconPath)), `Missing selected icon: ${tab.selectedIconPath}`);
});

JSON.parse(fs.readFileSync(path.join(rootDir, 'project.config.json'), 'utf8'));
JSON.parse(fs.readFileSync(path.join(rootDir, 'sitemap.json'), 'utf8'));
console.log('✓ All app.json pages, configs, and tabBar icon assets exist and are valid');

// Focused regression fixtures: no runtime dependencies beyond Node and wx/Page mocks.
let regressionGroups = 0;
function regression(name, run) {
  run();
  regressionGroups += 1;
  console.log(`✓ ${name}`);
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function matchWithEvents(events = []) {
  return { ...clone(testMatch), currentQuarter: 'Q1', events };
}

function event(playerId, type, extra = {}) {
  return { playerId, type, quarter: 'Q1', timestamp: 1000, ...extra };
}

function createTestPage(modulePath) {
  const previousPage = global.Page;
  let definition;
  global.Page = (page) => { definition = page; };
  try {
    delete require.cache[require.resolve(modulePath)];
    require(modulePath);
  } finally {
    if (previousPage === undefined) delete global.Page;
    else global.Page = previousPage;
  }
  return {
    ...definition,
    data: clone(definition.data),
    setData(patch, callback) {
      // wx.setData 支持点路径；让所有页面测试使用相同的真实字段更新语义。
      Object.keys(patch).forEach((key) => {
        const parts = key.split('.');
        let target = this.data;
        parts.slice(0, -1).forEach((part) => {
          if (!target[part]) target[part] = {};
          target = target[part];
        });
        target[parts[parts.length - 1]] = patch[key];
      });
      if (callback) callback();
    }
  };
}

const tap = (dataset) => ({ currentTarget: { dataset } });

regression('M1: empty/missing/invalid events return no MVP; inactive players cannot win', () => {
  const noValidEvents = [
    [], undefined, null, 'invalid',
    [event('h1', 'invalid')],
    [event('missing', '3pm')],
    [null, undefined, {}]
  ];
  noValidEvents.forEach((events) => {
    const match = matchWithEvents();
    match.events = events;
    const computed = stats.computeMatchStats(match);
    assert.strictEqual(computed.mvp, null);
    assert.strictEqual(computed.overallMvp, null);
    assert.strictEqual(computed.homeScore, 0);
    assert.strictEqual(computed.awayScore, 0);
    const report = stats.formatTextReport(match, computed);
    assert.ok(report.includes('本场MVP：暂无有效球员统计，暂不评选'));
    assert.ok(!/undefined|null|NaN/.test(report));
  });
  const noPlayers = matchWithEvents();
  noPlayers.homeTeam.players = [];
  noPlayers.awayTeam.players = [];
  assert.strictEqual(stats.computeMatchStats(noPlayers).mvp, null);
  const negativeEff = stats.computeMatchStats(matchWithEvents([event('h1', '2pa_miss')]));
  assert.strictEqual(negativeEff.mvp.id, 'h1');
  assert.strictEqual(negativeEff.mvp.eff, -1);
  const zeroEff = stats.computeMatchStats(matchWithEvents([event('a1', 'pf')]));
  assert.strictEqual(zeroEff.mvp.id, 'a1', 'A valid foul event counts even at zero EFF');
});

regression('Negative events: malformed types/IDs are ignored; player/team/quarter scores agree', () => {
  const invalidEvents = [null, undefined, 'bad', {},
    ...['bad', '__proto__', 'constructor', 'toString', 'hasOwnProperty', null, 3,
      ['3pm'], {}, { toString: null, valueOf: null }].map((type) => event('h1', type)),
    ...['missing', '__proto__', 'constructor', '', null, undefined, 1, ['h1'], {},
      { toString: null, valueOf: null }].map((id) => event(id, '3pm'))
  ];
  const computed = stats.computeMatchStats(matchWithEvents([
    ...invalidEvents,
    event('h1', '3pm', { teamSide: 'away', quarter: 'unknown' }),
    event('a1', '2pm', { teamSide: 'invalid' }),
    event('a1', 'pf'),
    event('h2', 'ast')
  ]));
  assert.strictEqual(computed.homeScore, 3);
  assert.strictEqual(computed.awayScore, 2);
  assert.strictEqual(computed.quarterScores.Q1.home, 3);
  assert.strictEqual(computed.quarterScores.Q1.away, 2);
  assert.strictEqual(computed.quarterFouls.Q1.away, 1);
  assert.strictEqual(computed.playerMap.h1.pts, 3);
  assert.strictEqual(computed.playerMap.a1.pts, 2);
  assert.strictEqual(computed.homeTeamStats.ast, 1);
  assert.strictEqual(computed.recentEvents.length, 4);
  assert.strictEqual(computed.mvp.id, 'h1');
  computed.quarterList.forEach((q) => assert.ok(Number.isFinite(q.home) && Number.isFinite(q.away)));
  assert.strictEqual(computed.homePlayers.reduce((sum, p) => sum + p.pts, 0), computed.homeScore);
  assert.strictEqual(computed.awayPlayers.reduce((sum, p) => sum + p.pts, 0), computed.awayScore);
});

regression('Text report: score/date/title/quarters/MVP/team blocks/player fields are complete', () => {
  const report = stats.formatTextReport(testMatch, res);
  const lines = report.split('\n');
  assert.strictEqual(lines[0], '🏀 【红队 14 : 12 蓝队】');
  assert.strictEqual(lines[1], '📅 日期：2026-11-30 · 单元测试赛');
  assert.strictEqual(lines[2], '⏱ 节次：Q1 4-3 | Q2 6-3 | Q3 1-3 | Q4 0-3 | OT 3-0');
  assert.strictEqual(lines[3], '🏆 本场MVP：红队 #23 张三（11分 5板 4助，投篮4/6，EFF 17）');
  assert.ok(report.includes('\n\n【红队】14分 | 投篮'));
  assert.ok(report.includes('\n\n【蓝队】12分 | 投篮'));
  assert.ok(report.includes('#23 张三：11分 5板(2前/3后) 4助 1断 1帽 | 4/6 | EFF 17'));
  assert.ok(report.includes('#10 王五：12分 8板'));
  assert.ok(!/undefined|null|NaN/.test(report));
  const noTitle = { ...testMatch, title: '' };
  assert.strictEqual(stats.formatTextReport(noTitle, res).split('\n')[1], '📅 日期：2026-11-30');
});

regression('L1: empty/illegal/calendar-overflow dates and invalid times are pending', () => {
  ['', null, undefined, 'invalid', '2026-13-01', '2026-00-01', '2026-02-29',
    '2026-02-30', '2026-11-31', '2026-12-00', '2026-12-01junk',
    '2026-12-01-02', '999999-12-01'].forEach((date) => {
    assert.deepStrictEqual(stats.formatScheduleCountdown(date, '19:30', fixedNow), {
      timestamp: 0, isPast: false, badgeType: 'pending', countdownText: '待定时间'
    });
  });
  ['invalid', '24:00', '19:60', '-1:30', '19:30junk'].forEach((time) => {
    assert.strictEqual(stats.formatScheduleCountdown('2026-12-01', time, fixedNow).badgeType, 'pending');
  });
  assert.strictEqual(stats.parseScheduleTimestamp('2028-02-29', '19:30'), new Date(2028, 1, 29, 19, 30).getTime());
  assert.strictEqual(stats.parseScheduleTimestamp('2026-12-01', ''), new Date(2026, 11, 1, 19, 30).getTime());
});

regression('Countdown boundaries: days/hours/minutes/zero/past and exact 2-hour cutoff', () => {
  const minute = 60 * 1000;
  const hour = 60 * minute;
  const day = 24 * hour;
  const start = new Date(2026, 11, 1, 19, 30).getTime();
  const cases = [
    [2 * day + 2 * hour, 'upcoming', false, '距离开打还有 2天 2小时'],
    [2 * day, 'upcoming', false, '距离开打还有 2天'],
    [day, 'soon', false, '距离开打还有 1天'],
    [90 * minute, 'soon', false, '还有 1小时 30分钟开打'],
    [hour, 'soon', false, '还有 1小时开打'],
    [59 * minute, 'urgent', false, '即将开打（还有 59 分钟）'],
    [1, 'urgent', false, '即将开打（还有 1 分钟）'],
    [0, 'ready', true, '已到开赛时间，可随时开打'],
    [-30 * minute, 'ready', true, '已到开赛时间，可随时开打'],
    [-2 * hour, 'ready', true, '已到开赛时间，可随时开打'],
    [-2 * hour - 1, 'expired', true, '已过预定开赛时间']
  ];
  cases.forEach(([diff, badgeType, isPast, countdownText]) => {
    assert.deepStrictEqual(stats.formatScheduleCountdown('2026-12-01', '19:30', start - diff), {
      timestamp: start, badgeType, isPast, countdownText
    });
  });
});

regression('Leaderboard: total/average order, EFF/PTS tie breaks and one-decimal precision', () => {
  const games = [
    matchWithEvents([event('h1', '3pm'), event('h2', '2pm'), event('a1', '2pm')]),
    matchWithEvents([event('h1', '3pm'), event('h2', '2pm'), event('h2', 'ast')]),
    matchWithEvents([event('h1', 'ftm'), event('h2', '2pm')])
  ];
  games.forEach((game, i) => { game.id = `ranking_${i}`; });
  const total = stats.computeLeaderboard(games, { metric: 'pts', mode: 'total' });
  assert.deepStrictEqual(total.list.map((p) => p.name), ['张三', '李四', '王五']);
  assert.deepStrictEqual(total.list.map((p) => p.pts), [7, 6, 2]);
  assert.deepStrictEqual(total.list.map((p) => p.rank), [1, 2, 3]);
  assert.strictEqual(total.list[0].displayValue, '7');
  const avg = stats.computeLeaderboard(games, { metric: 'pts', mode: 'avg' });
  assert.deepStrictEqual(avg.list.map((p) => p.avgPts), [2.3, 2, 0.7]);
  assert.strictEqual(avg.list[0].displayValue, '2.3');
  assert.strictEqual(avg.list[1].avgAst, 0.3);
  assert.strictEqual(avg.list[1].avgEff, 2.3);
  const tie = matchWithEvents([event('h1', '2pm'), event('h2', '2pm'), event('h2', 'ast')]);
  assert.strictEqual(stats.computeLeaderboard([tie], { metric: 'pts', mode: 'total' }).list[0].name, '李四');
  assert.strictEqual(stats.computeLeaderboard([games[0]], { metric: 'eff', mode: 'total' }).list[0].name, '张三');
  const effTie = matchWithEvents([event('h1', '2pm'), event('h2', 'ast'), event('h2', 'ast')]);
  assert.strictEqual(stats.computeLeaderboard([effTie], { metric: 'eff', mode: 'avg' }).list[0].name, '张三');
  const oneGame = matchWithEvents([event('h2', '3pm')]);
  oneGame.homeTeam.players = oneGame.homeTeam.players.filter((p) => p.id !== 'h1');
  const twoGames = [games[0], oneGame];
  assert.strictEqual(stats.computeLeaderboard(twoGames, { metric: 'pts', mode: 'total' }).list[0].name, '李四');
  assert.strictEqual(stats.computeLeaderboard(twoGames, { metric: 'pts', mode: 'avg' }).list[0].name, '张三');
  assert.deepStrictEqual(stats.computeLeaderboard([], { metric: 'pts' }).list, []);
});

regression('Leaderboard shooting thresholds: below/exact FGA=5, 3PA=3 and FTA=3; weighted rates', () => {
  const groups = [
    ['fgPct', '2pm', '2pa_miss', 'fga', 5],
    ['tpPct', '3pm', '3pa_miss', 'tpa', 3],
    ['ftPct', 'ftm', 'fta_miss', 'fta', 3]
  ];
  groups.forEach(([metric, make, miss, attemptsKey, threshold]) => {
    const first = matchWithEvents([
      ...Array.from({ length: threshold - 1 }, () => event('h1', make)),
      event('h2', make),
      ...Array.from({ length: threshold }, () => event('a1', make))
    ]);
    const below = stats.computeLeaderboard([first], { metric });
    assert.deepStrictEqual(below.list.map((p) => p.name), ['王五']);
    const second = matchWithEvents([event('h1', miss)]);
    const qualified = stats.computeLeaderboard([first, second], { metric, mode: 'avg' });
    assert.deepStrictEqual(qualified.list.map((p) => p.name), ['王五', '张三']);
    assert.strictEqual(qualified.list[1][attemptsKey], threshold);
    const expected = Number((((threshold - 1) / threshold) * 100).toFixed(1));
    assert.strictEqual(qualified.list[1][metric], expected);
    assert.strictEqual(qualified.list[1].displayValue, `${expected.toFixed(1)}%`);
    assert.ok(qualified.thresholdNote.includes(`≥ ${threshold} 次`));
    assert.deepStrictEqual(stats.computeLeaderboard([first, second], { metric, mode: 'total' }).list.map((p) => p[metric]), [100, expected]);
  });
});

regression('Player profiles without matches: zero totals/averages/highs, no logs/MVP, safe percentages', () => {
  [[], undefined, seedMatches].forEach((matches) => {
    const profile = stats.computePlayerProfileStats(matches, { rosterPlayerId: 'not-on-roster' });
    const zeroFields = ['gp', 'wins', 'losses', 'ties', 'mvpCount', 'pts', 'twoPm', 'twoPa',
      'tpm', 'tpa', 'fgm', 'fga', 'ftm', 'fta', 'oreb', 'dreb', 'reb', 'ast', 'stl', 'blk',
      'tov', 'pf', 'eff', 'fgPct', 'tpPct', 'ftPct', 'avgPts', 'avgReb', 'avgOreb', 'avgDreb',
      'avgAst', 'avgStl', 'avgBlk', 'avgTov', 'avgEff'];
    zeroFields.forEach((key) => assert.strictEqual(profile[key], 0, key));
    ['fgPctText', 'tpPctText', 'ftPctText', 'winRateText'].forEach((key) => assert.strictEqual(profile[key], '-'));
    assert.deepStrictEqual(profile.careerHighs, { pts: 0, reb: 0, ast: 0, eff: 0, tpm: 0 });
    assert.deepStrictEqual(profile.gameLogs, []);
  });
  const emptyGame = matchWithEvents();
  const profile = stats.computePlayerProfileStats([emptyGame], { rosterPlayerId: 'p1' });
  assert.strictEqual(profile.gp, 1);
  assert.strictEqual(profile.mvpCount, 0);
  assert.strictEqual(profile.gameLogs[0].isMvp, false);
});

regression('Cross-match identity: roster IDs merge across sides/names; ad-hoc names merge per team', () => {
  const first = matchWithEvents([event('h1', '2pm')]);
  const second = matchWithEvents([event('new-h1', '3pm', { teamSide: 'away' })]);
  second.id = 'cross_2';
  second.homeTeam = { name: '其他队', players: [] };
  second.awayTeam = { name: '红队', players: [{ id: 'new-h1', rosterPlayerId: 'p1', name: '张三改名', number: '8' }] };
  const board = stats.computeLeaderboard([first, second], { metric: 'pts', mode: 'total' });
  assert.strictEqual(board.totalPlayers, 3, 'p1 has one row despite new match ID, side and name');
  const merged = board.list.find((p) => p.key === 'roster::p1');
  assert.strictEqual(merged.gp, 2);
  assert.strictEqual(merged.pts, 5);
  assert.strictEqual(merged.avgPts, 2.5);
  assert.strictEqual(merged.gameLogs.length, 2);
  const profile = stats.computePlayerProfileStats([first, second], { rosterPlayerId: 'p1' });
  assert.strictEqual(profile.gp, 2);
  assert.strictEqual(profile.pts, 5);
  assert.strictEqual(profile.avgPts, 2.5);
  assert.strictEqual(profile.wins, 2);
  assert.strictEqual(profile.mvpCount, 2);
  assert.deepStrictEqual(profile.gameLogs.map((log) => log.matchId), [first.id, second.id]);
  assert.strictEqual(profile.careerHighs.pts, 3);

  const adhocFirst = clone(first);
  adhocFirst.homeTeam.players = [{ id: 'temp1', rosterPlayerId: '', name: '临时球员', number: '1' }];
  adhocFirst.awayTeam.players = [{ id: 'same-name', rosterPlayerId: '', name: '临时球员', number: '2' }];
  adhocFirst.events = [event('temp1', '2pm'), event('same-name', 'ftm')];
  const adhocSecond = clone(adhocFirst);
  adhocSecond.id = 'adhoc_2';
  adhocSecond.homeTeam.players[0].id = 'temp2';
  adhocSecond.events = [event('temp2', '3pm')];
  const adhocBoard = stats.computeLeaderboard([adhocFirst, adhocSecond], { mode: 'total' });
  assert.strictEqual(adhocBoard.totalPlayers, 2, 'Same name on different teams stays separate');
  assert.strictEqual(adhocBoard.list[0].gp, 2);
  assert.strictEqual(adhocBoard.list[0].pts, 5);
  const adhocProfile = stats.computePlayerProfileStats([adhocFirst, adhocSecond], { playerName: '临时球员', teamName: '红队' });
  assert.strictEqual(adhocProfile.gp, 2);
  assert.strictEqual(adhocProfile.pts, 5);
});

regression('L2 live Page: stale side, tab transition, missing player, ad-hoc players and undo', () => {
  const savedMatches = clone(storage.getMatches());
  const page = createTestPage('../pages/match-live/match-live');
  try {
    storage.saveMatches([matchWithEvents()]);
    page.data.matchId = testMatch.id;
    page.loadAndCompute();
    page.onSelectPlayer(tap({ id: 'h1' }));
    page.data.activeSide = 'away'; // Simulate stale selection versus active UI tab.
    page.onRecordEvent(tap({ type: '2pm' }));
    assert.strictEqual(page.data.match.events[0].teamSide, 'home');
    assert.strictEqual(page.data.homeScore, 2);
    assert.strictEqual(page.data.awayScore, 0);
    page.onUndoLast();
    assert.strictEqual(page.data.homeScore, 0);
    assert.strictEqual(page.data.match.events.length, 0);
    page.onUndoLast();
    assert.strictEqual(lastToast, '暂无可撤销的记录');

    let pendingCallback;
    const syncSetData = page.setData;
    page.setData = function (patch, callback) {
      Object.assign(this.data, patch);
      if (callback) pendingCallback = callback;
    };
    page.onSwitchSide(tap({ side: 'home' }));
    assert.strictEqual(page.data.selectedPlayer, null);
    assert.strictEqual(page.data.selectedPlayerId, '');
    page.onRecordEvent(tap({ type: '3pm' }));
    assert.strictEqual(lastToast, '请先选择一名球员');
    assert.strictEqual(page.data.match.events.length, 0);
    page.setData = syncSetData;
    pendingCallback();
    assert.strictEqual(page.data.selectedPlayer.teamSide, 'home');

    page.onSwitchSide(tap({ side: 'away' }));
    assert.strictEqual(page.data.selectedPlayer.id, 'a1');
    page.onRecordEvent(tap({ type: '3pm' }));
    assert.strictEqual(page.data.match.events[0].teamSide, 'away');
    assert.strictEqual(page.data.awayScore, 3);
    page.onUndoLast();
    page.onSwitchSide(tap({ side: 'invalid' }));
    assert.strictEqual(page.data.activeSide, 'away');
    page.onSelectPlayer(tap({ id: 'h1' }));
    assert.strictEqual(page.data.selectedPlayerId, '');
    page.onRecordEvent(tap({ type: '2pm' }));
    assert.strictEqual(page.data.match.events.length, 0);

    page.onSelectPlayer(tap({ id: 'a1' }));
    page.onRecordEvent(tap({ type: 'constructor' }));
    assert.strictEqual(page.data.match.events.length, 0);
    page.data.selectedPlayer = { ...page.data.selectedPlayer, id: 'h1' };
    page.onRecordEvent(tap({ type: '2pm' }));
    assert.strictEqual(lastToast, '球员不在当前阵容，请重新选择');
    assert.strictEqual(page.data.match.events.length, 0);
    page.data.match.events = [null];
    page.onUndoLast();
    assert.strictEqual(page.data.match.events.length, 0);
    assert.ok(page.data.lastFlash.includes('无效记录'));
    page.data.match.events = 'invalid';
    page.onUndoLast();
    assert.strictEqual(lastToast, '暂无可撤销的记录');
    page.onRecordEvent(tap({ type: '2pm' }));
    assert.strictEqual(page.data.match.events.length, 1);
    assert.strictEqual(page.data.match.events[0].teamSide, 'away');
    page.onUndoLast();
    page.data.match.awayTeam.players = [];
    page.onRecordEvent(tap({ type: '2pm' }));
    assert.strictEqual(lastToast, '球员不在当前阵容，请重新选择');
    assert.strictEqual(page.data.match.events.length, 0);
    page.onSwitchSide(tap({ side: 'home' }));
    page.onSwitchSide(tap({ side: 'away' }));
    assert.strictEqual(page.data.selectedPlayer, null, 'Empty team clears selection');
    page.onRecordEvent(tap({ type: '2pm' }));
    assert.strictEqual(page.data.match.events.length, 0);

    ['home', 'away'].forEach((side) => {
      page.onSwitchSide(tap({ side }));
      page.setData({ newPlayerName: `临时${side}`, newPlayerNum: '99' });
      page.onConfirmAddPlayer();
      const id = page.data.selectedPlayerId;
      assert.strictEqual(page.data.selectedPlayer.teamSide, side);
      assert.strictEqual(page.data.selectedPlayer.rosterPlayerId, '');
      page.onRecordEvent(tap({ type: '2pm' }));
      assert.strictEqual(page.data.match.events[0].playerId, id);
      assert.strictEqual(page.data.match.events[0].teamSide, side);
      assert.strictEqual(page.data[`${side}Score`], 2);
      page.onUndoLast();
      assert.strictEqual(page.data[`${side}Score`], 0);
    });
    const beforeCount = page.data.match.awayTeam.players.length;
    auth.switchToViewer();
    page.onConfirmAddPlayer();
    assert.strictEqual(page.data.match.awayTeam.players.length, beforeCount);
  } finally {
    auth.switchToAdmin('8888');
    storage.saveMatches(savedMatches);
  }
});

regression('Consumer Pages: null MVP modes/copy/home, pending styles/filter/order and next-game fallback', () => {
  const savedMatches = clone(storage.getMatches());
  const savedSchedules = clone(storage.getSchedules());
  const previousNow = Date.now;
  const previousClipboard = wx.setClipboardData;
  try {
    Date.now = () => fixedNow;
    const empty = matchWithEvents();
    storage.saveMatches([empty]);
    const detail = createTestPage('../pages/match-detail/match-detail');
    detail.data.matchId = empty.id;
    detail.loadDetail();
    assert.strictEqual(detail.data.displayMvp, null);
    detail.onMvpModeTap(tap({ mode: 'overall' }));
    assert.strictEqual(detail.data.displayMvp, null);
    let copied = '';
    wx.setClipboardData = ({ data, success }) => { copied = data; success(); };
    detail.onCopyReport();
    assert.ok(copied.includes('暂无有效球员统计'));

    storage.saveSchedules([
      { id: 'pending', date: '', time: '', status: 'upcoming' },
      { id: 'invalid', date: 'not-a-date', time: '19:30', status: 'upcoming' },
      { id: 'future', date: '2026-12-02', time: '19:30', status: 'upcoming' },
      { id: 'started', date: '', time: '', status: 'started' },
      { id: 'past', date: '2026-11-29', time: '19:30', status: 'upcoming' }
    ]);
    const schedule = createTestPage('../pages/schedule/schedule');
    const home = createTestPage('../pages/index/index');
    schedule.loadSchedules();
    home.loadMatches();
    assert.strictEqual(schedule.data.nextGame.id, 'future');
    assert.strictEqual(home.data.nextSchedule.id, 'future');
    assert.strictEqual(home.data.allMatches[0].mvp, null);
    assert.deepStrictEqual(schedule.data.counts, { upcoming: 4, all: 5, started: 1 });
    assert.deepStrictEqual(schedule.data.filteredSchedules.map((s) => s.id), ['past', 'future', 'pending', 'invalid']);
    assert.strictEqual(schedule.data.allSchedules.find((s) => s.id === 'pending').badgeType, 'pending');
    assert.strictEqual(schedule.data.allSchedules.find((s) => s.id === 'started').badgeType, 'started');
    schedule.onFilterTap(tap({ filter: 'started' }));
    assert.deepStrictEqual(schedule.data.filteredSchedules.map((s) => s.id), ['started']);
    schedule.onFilterTap(tap({ filter: 'all' }));
    assert.strictEqual(schedule.data.filteredSchedules.length, 5);
    storage.saveSchedules(storage.getSchedules().filter((s) => s.id !== 'future'));
    schedule.loadSchedules();
    home.loadMatches();
    assert.strictEqual(schedule.data.nextGame.badgeType, 'pending');
    assert.strictEqual(home.data.nextSchedule.badgeType, 'pending');
    storage.saveSchedules([]);
    schedule.loadSchedules();
    home.loadMatches();
    assert.strictEqual(schedule.data.nextGame, null);
    assert.strictEqual(home.data.nextSchedule, null);

    const read = (file) => fs.readFileSync(path.join(rootDir, file), 'utf8');
    assert.ok(read('pages/match-detail/match-detail.wxml').includes('wx:if="{{displayMvp && computed.totalEvents > 0}}"'));
    assert.ok(read('pages/index/index.wxml').includes('wx:if="{{item.mvp && item.totalEvents > 0}}"'));
    assert.ok(read('pages/schedule/schedule.wxss').includes('.pill-pending {'));
    assert.ok(read('pages/schedule/schedule.wxml').includes('pill-{{item.badgeType}}'));
    assert.ok(read('pages/index/index.wxss').includes('.nsc-pending {'));
  } finally {
    Date.now = previousNow;
    if (previousClipboard === undefined) delete wx.setClipboardData;
    else wx.setClipboardData = previousClipboard;
    storage.saveMatches(savedMatches);
    storage.saveSchedules(savedSchedules);
  }
});

// Team editing/folding: preserve each fixture's wx APIs, role, and local data.
function teamRegression(name, run) {
  regression(name, () => {
    const savedStore = clone(memoryStore);
    const savedWx = { ...wx };
    try {
      storage.resetToSeedData();
      auth.switchToAdmin(auth.getPasscode());
      run();
    } finally {
      Object.keys(memoryStore).forEach((key) => { delete memoryStore[key]; });
      Object.assign(memoryStore, savedStore);
      Object.keys(wx).forEach((key) => { delete wx[key]; });
      Object.assign(wx, savedWx);
    }
  });
}

const rosterPage = () => {
  const page = createTestPage('../pages/roster/roster');
  page.onShow();
  return page;
};
const openTeam = (page, id = 'team_thunder') => page.onOpenTeamEdit(tap({ id }));
const teamInput = (page, value) => page.onTeamEditInput({ detail: { value } });
const rawTeams = () => clone(wx.getStorageSync('bball_teams_v1'));

teamRegression('Team storage: trimmed name/logo persist; IDs, players, and other teams remain intact', () => {
  const before = storage.getTeams();
  const updated = storage.updateTeam('team_thunder', {
    name: '  新雷霆队  ', logo: ' wxfile://saved/logo.png ', id: 'forged', players: []
  });
  assert.strictEqual(updated.name, '新雷霆队');
  assert.strictEqual(updated.logo, 'wxfile://saved/logo.png');
  assert.strictEqual(updated.id, 'team_thunder');
  assert.deepStrictEqual(updated.players, before[0].players);
  assert.deepStrictEqual(rawTeams()[1], before[1]);
  delete require.cache[require.resolve('../utils/storage')];
  const reopenedStorage = require('../utils/storage');
  assert.strictEqual(reopenedStorage.getTeams()[0].name, '新雷霆队');
  assert.strictEqual(reopenedStorage.getTeams()[0].logo, 'wxfile://saved/logo.png');
  assert.strictEqual(storage.updateTeam('team_thunder', { name: ' 新雷霆队 ', logo: 'other.png' }).logo, 'other.png');
  assert.strictEqual(storage.updateTeam('team_thunder', { logo: '' }).logo, '');
  const legacyDuplicates = storage.getTeams();
  legacyDuplicates[1].name = legacyDuplicates[0].name;
  storage.saveTeams(legacyDuplicates);
  assert.strictEqual(storage.updateTeam('team_thunder', {
    name: ' 新雷霆队 ', logo: 'legacy-duplicate.png'
  }).logo, 'legacy-duplicate.png', 'Keeping a legacy duplicate name must still allow an image edit');
});

teamRegression('Team validation: blank, 24/25 length, duplicate, invalid logo/ID are atomic', () => {
  assert.strictEqual(storage.TEAM_NAME_MAX_LENGTH, 24);
  for (const name of ['', ' \n ', null, 42, '队'.repeat(25), ' 疾风突击队 ']) {
    const before = rawTeams();
    assert.throws(() => storage.updateTeam('team_thunder', { name, logo: 'should-not-save.png' }));
    assert.deepStrictEqual(rawTeams(), before, 'Invalid patches must not partially save a logo');
  }
  assert.strictEqual(storage.updateTeam('team_thunder', { name: '队'.repeat(24) }).name.length, 24);
  assert.strictEqual(storage.updateTeam('team_thunder', { name: '🏀'.repeat(12) }).name.length, 24);
  assert.throws(() => storage.updateTeam('team_thunder', { name: '🏀'.repeat(13) }), /最多 24/);
  assert.throws(() => storage.updateTeam('team_thunder', { logo: null }), /图片无效/);
  const before = rawTeams();
  for (const id of ['', null, undefined, 'missing', 'constructor']) {
    assert.strictEqual(storage.updateTeam(id, { name: '不会生效', logo: 'bad.png' }), null);
  }
  assert.deepStrictEqual(rawTeams(), before);
});

teamRegression('Team legacy cache: missing logo reads empty; update, clear, and seed restore remain compatible', () => {
  assert.ok(storage.getTeams().every((t) => t.logo === ''));
  const legacy = storage.getTeams();
  legacy.forEach((team) => { delete team.logo; });
  // 仅此处通过 wx 模拟升级前实际缓存；所有业务验证均经 storage 读写。
  wx.setStorageSync('bball_teams_v1', legacy);
  assert.ok(storage.getTeams().every((t) => t.logo === ''));
  assert.strictEqual(storage.updateTeam('team_thunder', { name: '兼容队' }).logo, '');
  assert.ok(rawTeams().every((t) => t.logo === ''));
  storage.clearAllData();
  assert.deepStrictEqual(storage.getTeams(), []);
  storage.resetToSeedData();
  assert.strictEqual(storage.getTeams().length, 2);
  assert.ok(storage.getTeams().every((t) => t.logo === ''));
});

teamRegression('Roster folding: viewer starts collapsed, toggles independently, and opens player profiles', () => {
  auth.switchToViewer();
  const page = rosterPage();
  assert.deepStrictEqual(page.data.expandedTeamIds, []);
  assert.ok(page.data.teams.every((t) => !t.expanded));
  page.onToggleTeam(tap({ id: 'team_thunder' }));
  assert.deepStrictEqual(page.data.teams.map((t) => t.expanded), [true, false]);
  page.onToggleTeam(tap({ id: 'team_storm' }));
  assert.deepStrictEqual(page.data.teams.map((t) => t.expanded), [true, true]);
  page.onToggleTeam(tap({ id: 'team_thunder' }));
  assert.deepStrictEqual(page.data.teams.map((t) => t.expanded), [false, true]);
  page.onToggleTeam(tap({ id: 'missing' }));
  assert.deepStrictEqual(page.data.expandedTeamIds, ['team_storm']);
  let url = '';
  wx.navigateTo = (options) => { url = options.url; };
  page.onOpenPlayerProfile(tap({ teamId: 'team_storm', playerId: 'rp_8' }));
  assert.ok(url.includes('teamId=team_storm&playerId=rp_8'));
  assert.ok(rosterPage().data.teams.every((t) => !t.expanded), 'A new page starts collapsed');
});

teamRegression('Roster refresh: editing, player add/remove, team creation, and role switches retain open teams', () => {
  storage.updateTeam('team_thunder', { logo: 'saved.png' });
  const page = rosterPage();
  page.onToggleTeam(tap({ id: 'team_thunder' }));
  openTeam(page);
  assert.deepStrictEqual(page.data.teamEditForm, { name: '雷霆兄弟队', logo: 'saved.png' });
  teamInput(page, '   ');
  page.onSaveTeamEdit();
  assert.strictEqual(page.data.showTeamEditModal, true);
  teamInput(page, '疾风突击队');
  page.onSaveTeamEdit();
  assert.strictEqual(page.data.showTeamEditModal, true);
  teamInput(page, ' 更名后的雷霆 ');
  page.onSaveTeamEdit();
  assert.strictEqual(storage.getTeams()[0].name, '更名后的雷霆');
  assert.strictEqual(page.data.teams[0].expanded, true);
  page.onDraftInput({ ...tap({ teamId: 'team_thunder', field: 'number' }), detail: { value: '88' } });
  page.onDraftInput({ ...tap({ teamId: 'team_thunder', field: 'name' }), detail: { value: '新球员' } });
  page.onPosChange({ ...tap({ teamId: 'team_thunder' }), detail: { value: '2' } });
  page.onAddPlayer(tap({ teamId: 'team_thunder' }));
  const added = storage.getTeams()[0].players.find((p) => p.name === '新球员');
  assert.strictEqual(added.position, 'SF');
  assert.strictEqual(page.data.teams[0].expanded, true);
  assert.strictEqual(page.data.drafts.team_thunder.name, '');
  page.onRemovePlayer(tap({ teamId: 'team_thunder', playerId: added.id }));
  assert.strictEqual(storage.getTeams()[0].players.length, 5);
  assert.strictEqual(page.data.teams[0].expanded, true);
  page.onNewTeamInput({ detail: { value: '新增队' } });
  page.onAddTeam();
  assert.strictEqual(page.data.teams[0].expanded, false);
  assert.strictEqual(page.data.teams[0].logo, '');
  assert.deepStrictEqual(page.data.expandedTeamIds, ['team_thunder']);
  wx.showModal = ({ success }) => success({ confirm: true });
  openTeam(page);
  page.onSwitchRole();
  assert.strictEqual(page.data.isAdmin, false);
  assert.strictEqual(page.data.showTeamEditModal, false);
  assert.deepStrictEqual(page.data.expandedTeamIds, ['team_thunder']);
  wx.showModal = ({ success }) => success({ confirm: true, content: auth.getPasscode() });
  page.onSwitchRole();
  assert.strictEqual(page.data.isAdmin, true);
  page.onShow();
  assert.deepStrictEqual(page.data.expandedTeamIds, ['team_thunder']);
});

teamRegression('Roster deletion: removes expanded/draft/error state; delayed viewer confirmation cannot delete', () => {
  storage.updateTeam('team_thunder', { logo: 'bad.png' });
  const page = rosterPage();
  page.onToggleTeam(tap({ id: 'team_thunder' }));
  page.onToggleTeam(tap({ id: 'team_storm' }));
  page.onTeamLogoError(tap({ id: 'team_thunder', logo: 'bad.png' }));
  openTeam(page);
  let confirm;
  wx.showModal = ({ success }) => { confirm = success; };
  page.onDeleteTeam(tap({ id: 'team_thunder', name: '雷霆兄弟队' }));
  auth.switchToViewer();
  confirm({ confirm: true });
  assert.strictEqual(storage.getTeams().length, 2);
  auth.switchToAdmin(auth.getPasscode());
  page.onDeleteTeam(tap({ id: 'team_thunder', name: '雷霆兄弟队' }));
  confirm({ confirm: true });
  assert.deepStrictEqual(page.data.expandedTeamIds, ['team_storm']);
  assert.strictEqual(page.data.drafts.team_thunder, undefined);
  assert.strictEqual(page.data.logoFailures.team_thunder, undefined);
  assert.strictEqual(page.data.showTeamEditModal, false);
});

teamRegression('RBAC: direct viewer edit/input/choose/clear/error/close/save calls leave data unchanged', () => {
  const page = rosterPage();
  openTeam(page);
  teamInput(page, '禁止保存');
  auth.switchToViewer();
  const before = rawTeams();
  const beforeUi = clone(page.data);
  let chosen = 0;
  wx.chooseMedia = () => { chosen += 1; };
  const actions = [
    () => openTeam(page, 'team_storm'),
    () => teamInput(page, '绕过输入'),
    () => page.onChooseTeamLogo(),
    () => page.onClearTeamLogo(),
    () => page.onTeamEditLogoError(tap({ logo: '', session: page.data.editSession })),
    () => page.onCloseTeamEdit(),
    () => page.onSaveTeamEdit()
  ];
  actions.forEach((run) => {
    lastToast = '';
    run();
    assert.ok(lastToast.includes('普通用户无权'), 'Every edit entry must enforce requireAdmin');
    assert.deepStrictEqual(rawTeams(), before);
    assert.deepStrictEqual(page.data, beforeUi);
  });
  assert.strictEqual(chosen, 0);
});

teamRegression('Team media: chooseMedia + FileSystemManager.saveFile persist only after explicit save', () => {
  const page = rosterPage();
  openTeam(page);
  let choose;
  let save;
  wx.chooseMedia = (options) => { choose = options; };
  wx.getFileSystemManager = () => ({ saveFile: (options) => { save = options; } });
  page.onChooseTeamLogo();
  assert.deepStrictEqual(choose.mediaType, ['image']);
  assert.strictEqual(choose.count, 1);
  assert.strictEqual(page.data.imageBusy, true);
  teamInput(page, '选图中的新名称');
  page.onSaveTeamEdit();
  assert.strictEqual(storage.getTeams()[0].name, '雷霆兄弟队');
  choose.success({ tempFiles: [{ tempFilePath: 'wxfile://temp.png' }] });
  assert.strictEqual(save.tempFilePath, 'wxfile://temp.png');
  assert.strictEqual(page.data.imageBusy, true);
  save.success({ savedFilePath: 'wxfile://saved.png' });
  assert.strictEqual(page.data.imageBusy, false);
  assert.strictEqual(page.data.teamEditForm.logo, 'wxfile://saved.png');
  assert.strictEqual(storage.getTeams()[0].logo, '');
  page.onSaveTeamEdit();
  assert.strictEqual(storage.getTeams()[0].logo, 'wxfile://saved.png');
  assert.strictEqual(rosterPage().data.teams[0].logo, 'wxfile://saved.png');
});

teamRegression('Team media compatibility: chooseImage when media absent, capability false, unsupported fail/throw', () => {
  const scenarios = ['absent', 'capability', 'failed', 'thrown'];
  scenarios.forEach((scenario) => {
    const page = rosterPage();
    openTeam(page);
    let legacyCalls = 0;
    wx.chooseImage = (options) => {
      legacyCalls += 1;
      assert.strictEqual(options.count, 1);
      options.success({ tempFilePaths: ['legacy-temp.png'] });
    };
    wx.getFileSystemManager = () => ({ saveFile: ({ success }) => success({ savedFilePath: 'legacy-saved.png' }) });
    delete wx.chooseMedia;
    delete wx.canIUse;
    if (scenario === 'capability') {
      wx.canIUse = () => false;
      wx.chooseMedia = () => assert.fail('Unavailable capability must not be called');
    }
    if (scenario === 'failed') wx.chooseMedia = ({ fail }) => fail({ errMsg: 'chooseMedia:fail not supported' });
    if (scenario === 'thrown') wx.chooseMedia = () => { throw new Error('chooseMedia is not a function'); };
    page.onChooseTeamLogo();
    assert.strictEqual(legacyCalls, 1, scenario);
    assert.strictEqual(page.data.teamEditForm.logo, 'legacy-saved.png');
    page.onCloseTeamEdit();
  });
});

teamRegression('Team media failures: save failure/missing API/throw/missing result retain warned temporary preview', () => {
  const scenarios = ['failed', 'missing-manager', 'missing-save', 'throw-manager', 'throw-save', 'empty-result'];
  scenarios.forEach((scenario) => {
    const page = rosterPage();
    openTeam(page);
    wx.chooseMedia = ({ success }) => success({ tempFiles: [{ tempFilePath: 'temporary.png' }] });
    delete wx.getFileSystemManager;
    if (scenario === 'failed') wx.getFileSystemManager = () => ({ saveFile: ({ fail }) => fail({ errMsg: 'quota exceeded' }) });
    if (scenario === 'missing-save') wx.getFileSystemManager = () => ({});
    if (scenario === 'throw-manager') wx.getFileSystemManager = () => { throw new Error('unavailable'); };
    if (scenario === 'throw-save') wx.getFileSystemManager = () => ({ saveFile: () => { throw new Error('disk full'); } });
    if (scenario === 'empty-result') wx.getFileSystemManager = () => ({ saveFile: ({ success }) => success({}) });
    page.onChooseTeamLogo();
    assert.strictEqual(page.data.teamEditForm.logo, 'temporary.png', scenario);
    assert.ok(page.data.editLogoWarning.includes('重启后失效'));
    assert.strictEqual(lastToast, '图片未能持久保存');
    assert.strictEqual(page.data.imageBusy, false);
    page.onSaveTeamEdit();
    assert.strictEqual(storage.getTeams()[0].logo, 'temporary.png');
  });
});

teamRegression('Team media cancellation/errors: silent cancellation, permission failure, empty result, and no picker', () => {
  const page = rosterPage();
  openTeam(page);
  for (const media of [true, false]) {
    lastToast = '';
    delete wx.chooseMedia;
    if (media) wx.chooseMedia = ({ fail }) => fail({ errMsg: 'chooseMedia:fail cancel' });
    wx.chooseImage = ({ fail }) => fail({ errMsg: 'chooseImage:fail cancel' });
    page.onChooseTeamLogo();
    assert.strictEqual(lastToast, '');
    assert.strictEqual(page.data.imageBusy, false);
    assert.strictEqual(page.data.teamEditForm.logo, '');
  }
  wx.chooseMedia = ({ fail }) => fail({ errMsg: 'chooseMedia:fail auth deny' });
  wx.chooseImage = () => assert.fail('Permission denial must not reopen a second picker');
  page.onChooseTeamLogo();
  assert.ok(lastToast.includes('相册权限'));
  wx.chooseMedia = ({ success }) => success({ tempFiles: [] });
  page.onChooseTeamLogo();
  assert.strictEqual(lastToast, '未取得图片，请重新选择');
  delete wx.chooseMedia;
  delete wx.chooseImage;
  page.onChooseTeamLogo();
  assert.strictEqual(lastToast, '当前微信暂不支持选图');
  assert.strictEqual(page.data.imageBusy, false);
});

teamRegression('Team image fallback: binderror uses default; replacement recovers; clear commits empty logo', () => {
  storage.updateTeam('team_thunder', { logo: 'broken.png' });
  const page = rosterPage();
  page.onTeamLogoError(tap({ id: 'team_thunder', logo: 'broken.png' }));
  assert.strictEqual(page.data.teams[0].logoFailed, true);
  assert.strictEqual(page.data.teams[0].initial, '雷');
  assert.strictEqual(storage.getTeams()[0].logo, 'broken.png', 'Display fallback must not change data');
  openTeam(page);
  page.onTeamEditLogoError(tap({ logo: 'broken.png', session: page.data.editSession }));
  assert.strictEqual(page.data.editLogoFailed, true);
  wx.chooseMedia = ({ success }) => success({ tempFiles: [{ tempFilePath: 'new.png' }] });
  wx.getFileSystemManager = () => ({ saveFile: ({ success }) => success({ savedFilePath: 'new-saved.png' }) });
  page.onChooseTeamLogo();
  page.onTeamEditLogoError(tap({ logo: 'broken.png', session: page.data.editSession }));
  assert.strictEqual(page.data.editLogoFailed, false, 'Late old image error cannot hide a new image');
  page.onSaveTeamEdit();
  page.onTeamLogoError(tap({ id: 'team_thunder', logo: 'broken.png' }));
  assert.strictEqual(page.data.teams[0].logoFailed, false);
  assert.strictEqual(page.data.teams[0].logo, 'new-saved.png');
  openTeam(page);
  page.onClearTeamLogo();
  assert.strictEqual(page.data.teamEditForm.logo, '');
  assert.strictEqual(page.data.editLogoWarning, '');
  page.onSaveTeamEdit();
  assert.strictEqual(storage.getTeams()[0].logo, '');
});

teamRegression('Team asynchronous boundaries: closed/reopened/cleared/role-changed/deleted/unloaded sessions ignore late callbacks', () => {
  for (const stage of ['picker', 'save-file']) {
    for (const action of ['close', 'reopen', 'clear', 'viewer', 'role-switch', 'delete', 'unload']) {
      for (const outcome of ['success', 'failure']) {
        storage.resetToSeedData();
        auth.switchToAdmin(auth.getPasscode());
        const page = rosterPage();
        openTeam(page);
        let picker;
        let saved;
        wx.chooseMedia = (options) => { picker = options; };
        wx.getFileSystemManager = () => ({ saveFile: (options) => { saved = options; } });
        page.onChooseTeamLogo();
        if (stage === 'save-file') picker.success({ tempFiles: [{ tempFilePath: 'late-temp.png' }] });
        if (action === 'close') page.onCloseTeamEdit();
        if (action === 'reopen') { page.onCloseTeamEdit(); openTeam(page, 'team_storm'); }
        if (action === 'clear') page.onClearTeamLogo();
        if (action === 'viewer') auth.switchToViewer();
        if (action === 'role-switch') {
          wx.showModal = ({ success }) => success({ confirm: true });
          page.onSwitchRole();
          auth.switchToAdmin(auth.getPasscode());
          openTeam(page, 'team_storm');
        }
        if (action === 'delete') storage.saveTeams(storage.getTeams().filter((t) => t.id !== 'team_thunder'));
        if (action === 'unload') page.onUnload();
        const before = rawTeams();
        const beforeUi = clone(page.data);
        if (outcome === 'failure') {
          (stage === 'picker' ? picker : saved).fail({ errMsg: 'late failure' });
        } else if (stage === 'picker') picker.success({ tempFiles: [{ tempFilePath: 'late-temp.png' }] });
        else saved.success({ savedFilePath: 'late-saved.png' });
        assert.deepStrictEqual(rawTeams(), before, `${stage}/${action} cannot write local teams`);
        assert.ok(!page.data.teamEditForm.logo.includes('late'), `${stage}/${action} cannot set a stale preview`);
        if (!['viewer', 'delete'].includes(action)) assert.deepStrictEqual(page.data, beforeUi);
        if (action === 'reopen' || action === 'role-switch') assert.strictEqual(page.data.editingTeamId, 'team_storm');
        if (action === 'viewer' || action === 'delete') assert.strictEqual(page.data.showTeamEditModal, false);
      }
    }
  }
});

teamRegression('Team asynchronous replacement: clear/new pick fences old success/failure and stale preview errors', () => {
  const page = rosterPage();
  openTeam(page);
  const picks = [];
  wx.chooseMedia = (options) => picks.push(options);
  wx.getFileSystemManager = () => ({ saveFile: ({ success }) => success({ savedFilePath: 'latest.png' }) });
  page.onChooseTeamLogo();
  page.onClearTeamLogo();
  page.onChooseTeamLogo();
  picks[1].success({ tempFiles: [{ tempFilePath: 'latest-temp.png' }] });
  picks[0].fail({ errMsg: 'late error' });
  picks[0].success({ tempFiles: [{ tempFilePath: 'old-temp.png' }] });
  assert.strictEqual(page.data.teamEditForm.logo, 'latest.png');
  const oldSession = page.data.editSession;
  page.onCloseTeamEdit();
  openTeam(page);
  page.onTeamEditLogoError(tap({ logo: '', session: oldSession }));
  assert.strictEqual(page.data.editLogoFailed, false);
});

teamRegression('Team save recovery: storage errors retain form, deleted target closes safely, creation validates names', () => {
  const page = rosterPage();
  openTeam(page);
  teamInput(page, '写入失败的队名');
  const previousSet = wx.setStorageSync;
  wx.setStorageSync = (key, value) => {
    if (key === 'bball_teams_v1') throw new Error('本地空间不足，请重试');
    previousSet(key, value);
  };
  page.onSaveTeamEdit();
  assert.strictEqual(page.data.showTeamEditModal, true);
  assert.strictEqual(page.data.teamEditForm.name, '写入失败的队名');
  assert.strictEqual(storage.getTeams()[0].name, '雷霆兄弟队');
  assert.ok(lastToast.includes('空间不足'));
  wx.setStorageSync = previousSet;
  storage.saveTeams(storage.getTeams().filter((t) => t.id !== 'team_thunder'));
  page.onSaveTeamEdit();
  assert.strictEqual(page.data.showTeamEditModal, false);
  assert.strictEqual(storage.getTeams().length, 1);
  for (const name of [' ', '队'.repeat(25), ' 疾风突击队 ']) {
    page.onNewTeamInput({ detail: { value: name } });
    page.onAddTeam();
    assert.strictEqual(storage.getTeams().length, 1);
  }
});

teamRegression('Roster data lifecycle: restore preserves surviving open IDs; clear removes all; stale viewer dialogs cannot reset/clear', () => {
  const page = rosterPage();
  page.onToggleTeam(tap({ id: 'team_thunder' }));
  let confirmed;
  wx.showModal = ({ success }) => { confirmed = success; };
  page.onResetSeed();
  auth.switchToViewer();
  storage.updateTeam('team_thunder', { name: '保留更名' });
  confirmed({ confirm: true });
  assert.strictEqual(storage.getTeams()[0].name, '保留更名');
  auth.switchToAdmin(auth.getPasscode());
  page.onResetSeed();
  confirmed({ confirm: true });
  assert.strictEqual(storage.getTeams()[0].name, '雷霆兄弟队');
  assert.deepStrictEqual(page.data.expandedTeamIds, ['team_thunder']);
  page.onClearAll();
  auth.switchToViewer();
  confirmed({ confirm: true });
  assert.strictEqual(storage.getTeams().length, 2);
  auth.switchToAdmin(auth.getPasscode());
  openTeam(page);
  page.onClearAll();
  confirmed({ confirm: true });
  assert.deepStrictEqual(page.data.teams, []);
  assert.deepStrictEqual(page.data.expandedTeamIds, []);
  assert.deepStrictEqual(page.data.drafts, {});
  assert.strictEqual(page.data.showTeamEditModal, false);
});

teamRegression('Team rename integration: current selectors/profile use new name; saved schedules/history/stats retain snapshots and IDs', () => {
  const history = clone(storage.getMatches());
  const schedules = clone(storage.getSchedules());
  const beforeBoard = stats.computeLeaderboard(history, { metric: 'pts', mode: 'avg' });
  const beforeCareer = stats.computePlayerProfileStats(history, { rosterPlayerId: 'rp_3' });
  storage.updateTeam('team_thunder', { name: '改名后的雷霆', logo: 'saved.png' });
  assert.deepStrictEqual(storage.getMatches(), history);
  assert.deepStrictEqual(storage.getSchedules(), schedules);
  assert.deepStrictEqual(stats.computeLeaderboard(storage.getMatches(), { metric: 'pts', mode: 'avg' }), beforeBoard);
  wx.setNavigationBarTitle = () => {};
  const profile = createTestPage('../pages/player-profile/player-profile');
  profile.onLoad({ teamId: 'team_thunder', playerId: 'rp_3' });
  profile.onShow();
  assert.strictEqual(profile.data.teamName, '改名后的雷霆');
  assert.deepStrictEqual(profile.data.career, beforeCareer);
  const schedule = createTestPage('../pages/schedule/schedule');
  schedule.onOpenCreateModal();
  assert.strictEqual(schedule.data.form.homeTeamName, '改名后的雷霆');
  assert.strictEqual(schedule.data.form.homeTeamId, 'team_thunder');
  let choices;
  wx.showActionSheet = (options) => { choices = options; };
  schedule.onPickRosterTeam(tap({ side: 'away' }));
  assert.ok(choices.itemList[0].includes('改名后的雷霆'));
  choices.success({ tapIndex: 0 });
  assert.strictEqual(schedule.data.form.awayTeamId, 'team_thunder');
  const setup = createTestPage('../pages/match-setup/match-setup');
  setup.onLoad({ scheduleId: 'sch_seed_1' });
  assert.strictEqual(setup.data.homeTeam.name, '改名后的雷霆');
  assert.strictEqual(setup.data.homeTeam.rosterTeamId, 'team_thunder');
  assert.strictEqual(setup.data.homeTeam.players[2].rosterPlayerId, 'rp_3');
  setup.onImportTeam(tap({ side: 'home' }));
  assert.ok(choices.itemList[0].includes('改名后的雷霆'));
  choices.success({ tapIndex: 0 });
  wx.redirectTo = () => {};
  setup.onStartMatch();
  const newMatch = storage.getMatches().find((m) => !history.some((old) => old.id === m.id));
  assert.strictEqual(newMatch.homeTeam.name, '改名后的雷霆');
  assert.strictEqual(newMatch.homeTeam.rosterTeamId, 'team_thunder');
  assert.deepStrictEqual(storage.getMatches().filter((m) => m.id !== newMatch.id), history);
});

console.log(`--- ALL TESTS PASSED (7 existing groups + ${regressionGroups} regression groups) ---`);
