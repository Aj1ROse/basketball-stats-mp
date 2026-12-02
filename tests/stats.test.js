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

assert.strictEqual(ptsAvgBoard.list.length, 16, 'All 16 seed players should be aggregated across 2 matches');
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
  assert.strictEqual(lines[1], '🏀 【红队 14 : 12 蓝队】');
  assert.strictEqual(lines[2], '📅 日期：2026-11-30 · 单元测试赛');
  assert.strictEqual(lines[3], '⏱ 节次：Q1 4-3 | Q2 6-3 | Q3 1-3 | Q4 0-3 | OT 3-0');
  assert.strictEqual(lines[4], '🏆 本场MVP：红队 #23 张三（11分 5板 4助，投篮4/6，EFF 17）');
  assert.ok(report.includes('\n\n【红队】14分 | 投篮'));
  assert.ok(report.includes('\n\n【蓝队】12分 | 投篮'));
  assert.ok(report.includes('#23 张三：11分 5板(2前/3后) 4助 1断 1帽 | 4/6 | EFF 17'));
  assert.ok(report.includes('#10 王五：12分 8板'));
  assert.ok(!/undefined|null|NaN/.test(report));
  const noTitle = { ...testMatch, title: '' };
  assert.strictEqual(stats.formatTextReport(noTitle, res).split('\n')[2], '📅 日期：2026-11-30');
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
    name: '  新软工队  ', logo: ' wxfile://saved/logo.png ', id: 'forged', players: []
  });
  assert.strictEqual(updated.name, '新软工队');
  assert.strictEqual(updated.logo, 'wxfile://saved/logo.png');
  assert.strictEqual(updated.id, 'team_thunder');
  assert.deepStrictEqual(updated.players, before[0].players);
  assert.deepStrictEqual(rawTeams()[1], before[1]);
  delete require.cache[require.resolve('../utils/storage')];
  const reopenedStorage = require('../utils/storage');
  assert.strictEqual(reopenedStorage.getTeams()[0].name, '新软工队');
  assert.strictEqual(reopenedStorage.getTeams()[0].logo, 'wxfile://saved/logo.png');
  assert.strictEqual(storage.updateTeam('team_thunder', { name: ' 新软工队 ', logo: 'other.png' }).logo, 'other.png');
  assert.strictEqual(storage.updateTeam('team_thunder', { logo: '' }).logo, '');
  const legacyDuplicates = storage.getTeams();
  legacyDuplicates[1].name = legacyDuplicates[0].name;
  storage.saveTeams(legacyDuplicates);
  assert.strictEqual(storage.updateTeam('team_thunder', {
    name: ' 新软工队 ', logo: 'legacy-duplicate.png'
  }).logo, 'legacy-duplicate.png', 'Keeping a legacy duplicate name must still allow an image edit');
});

teamRegression('Team validation: blank, 24/25 length, duplicate, invalid logo/ID are atomic', () => {
  assert.strictEqual(storage.TEAM_NAME_MAX_LENGTH, 24);
  for (const name of ['', ' \n ', null, 42, '队'.repeat(25), ' 大气 ']) {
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
  assert.deepStrictEqual(page.data.teamEditForm, { name: '软工', logo: 'saved.png' });
  teamInput(page, '   ');
  page.onSaveTeamEdit();
  assert.strictEqual(page.data.showTeamEditModal, true);
  teamInput(page, '大气');
  page.onSaveTeamEdit();
  assert.strictEqual(page.data.showTeamEditModal, true);
  teamInput(page, ' 更名后的软工 ');
  page.onSaveTeamEdit();
  assert.strictEqual(storage.getTeams()[0].name, '更名后的软工');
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
  assert.strictEqual(storage.getTeams()[0].players.length, 8);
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
  page.onDeleteTeam(tap({ id: 'team_thunder', name: '软工' }));
  auth.switchToViewer();
  confirm({ confirm: true });
  assert.strictEqual(storage.getTeams().length, 2);
  auth.switchToAdmin(auth.getPasscode());
  page.onDeleteTeam(tap({ id: 'team_thunder', name: '软工' }));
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
  assert.strictEqual(storage.getTeams()[0].name, '软工');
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
  assert.strictEqual(page.data.teams[0].initial, '软');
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
  assert.strictEqual(storage.getTeams()[0].name, '软工');
  assert.ok(lastToast.includes('空间不足'));
  wx.setStorageSync = previousSet;
  storage.saveTeams(storage.getTeams().filter((t) => t.id !== 'team_thunder'));
  page.onSaveTeamEdit();
  assert.strictEqual(page.data.showTeamEditModal, false);
  assert.strictEqual(storage.getTeams().length, 1);
  for (const name of [' ', '队'.repeat(25), ' 大气 ']) {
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
  assert.strictEqual(storage.getTeams()[0].name, '软工');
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
  storage.updateTeam('team_thunder', { name: '改名后的软工', logo: 'saved.png' });
  assert.deepStrictEqual(storage.getMatches(), history);
  assert.deepStrictEqual(storage.getSchedules(), schedules);
  assert.deepStrictEqual(stats.computeLeaderboard(storage.getMatches(), { metric: 'pts', mode: 'avg' }), beforeBoard);
  wx.setNavigationBarTitle = () => {};
  const profile = createTestPage('../pages/player-profile/player-profile');
  profile.onLoad({ teamId: 'team_thunder', playerId: 'rp_3' });
  profile.onShow();
  assert.strictEqual(profile.data.teamName, '改名后的软工');
  assert.deepStrictEqual(profile.data.career, beforeCareer);
  const schedule = createTestPage('../pages/schedule/schedule');
  schedule.onOpenCreateModal();
  assert.strictEqual(schedule.data.form.homeTeamName, '改名后的软工');
  assert.strictEqual(schedule.data.form.homeTeamId, 'team_thunder');
  let choices;
  wx.showActionSheet = (options) => { choices = options; };
  schedule.onPickRosterTeam(tap({ side: 'away' }));
  assert.ok(choices.itemList[0].includes('改名后的软工'));
  choices.success({ tapIndex: 0 });
  assert.strictEqual(schedule.data.form.awayTeamId, 'team_thunder');
  const setup = createTestPage('../pages/match-setup/match-setup');
  setup.onLoad({ scheduleId: 'sch_seed_1' });
  assert.strictEqual(setup.data.homeTeam.name, '改名后的软工');
  assert.strictEqual(setup.data.homeTeam.rosterTeamId, 'team_thunder');
  assert.strictEqual(setup.data.homeTeam.players[2].rosterPlayerId, 'rp_3');
  setup.onImportTeam(tap({ side: 'home' }));
  assert.ok(choices.itemList[0].includes('改名后的软工'));
  choices.success({ tapIndex: 0 });
  wx.redirectTo = () => {};
  setup.onStartMatch();
  const newMatch = storage.getMatches().find((m) => !history.some((old) => old.id === m.id));
  assert.strictEqual(newMatch.homeTeam.name, '改名后的软工');
  assert.strictEqual(newMatch.homeTeam.rosterTeamId, 'team_thunder');
  assert.deepStrictEqual(storage.getMatches().filter((m) => m.id !== newMatch.id), history);
});

const businessRegressionGroups = regressionGroups;
let themeGroups = 0;
function themeRegression(name, run) {
  regression(name, () => {
    const savedStore = clone(memoryStore);
    const savedClient = global.wx;
    const savedApis = { ...savedClient };
    const previousTimeout = global.setTimeout;
    const previousInterval = global.setInterval;
    try {
      storage.resetToSeedData();
      delete memoryStore.bball_theme_v1;
      auth.switchToAdmin(auth.getPasscode());
      run();
    } finally {
      global.wx = savedClient;
      Object.keys(savedClient).forEach((key) => { delete savedClient[key]; });
      Object.assign(savedClient, savedApis);
      Object.keys(memoryStore).forEach((key) => { delete memoryStore[key]; });
      Object.assign(memoryStore, savedStore);
      global.setTimeout = previousTimeout;
      global.setInterval = previousInterval;
    }
    themeGroups += 1;
  });
}

function freshTheme() {
  delete require.cache[require.resolve('../utils/theme')];
  return require('../utils/theme');
}

const nativeNames = ['setNavigationBarColor', 'setBackgroundColor', 'setBackgroundTextStyle', 'setTabBarStyle', 'setTabBarItem'];
function captureChrome() {
  const calls = [];
  nativeNames.forEach((name) => { wx[name] = (options) => calls.push({ name, ...options }); });
  return calls;
}
const nativeCallCount = (name) => name === 'setTabBarItem' ? 4 : 1;
const readSource = (file) => fs.readFileSync(path.join(rootDir, file), 'utf8');

themeRegression('T01 theme default: empty cache is V1 without writing a preference', () => {
  const theme = freshTheme();
  let writes = 0;
  const original = wx.setStorageSync;
  wx.setStorageSync = (...args) => { writes += 1; original(...args); };
  assert.strictEqual(theme.KEY, 'bball_theme_v1');
  assert.strictEqual(theme.get(), 'theme-v1');
  assert.strictEqual(writes, 0);
  assert.strictEqual(memoryStore[theme.KEY], undefined);
  appJson.pages.forEach((route) => assert.strictEqual(createTestPage('../' + route).data.theme, theme.V1));
});

themeRegression('T02 theme round trip: class values, aliases, persistence and module restart', () => {
  const theme = freshTheme();
  assert.strictEqual(theme.toggle(), theme.V2);
  assert.strictEqual(memoryStore[theme.KEY], theme.V2);
  assert.strictEqual(freshTheme().get(), theme.V2, 'A new process module reads the saved theme');
  assert.strictEqual(theme.toggle(), theme.V1);
  assert.strictEqual(theme.set('v2'), theme.V2);
  assert.strictEqual(theme.get(), theme.V2);
  assert.strictEqual(theme.set('v1'), theme.V1);
  assert.strictEqual(theme.get(), theme.V1);
});

themeRegression('T03 invalid cache/set and cleared cache normalize without stale preference leakage', () => {
  const theme = freshTheme();
  ['garbage', 'v2', false, 42, {}, [], null, undefined, ''].forEach((bad) => {
    theme.set(theme.V2);
    memoryStore[theme.KEY] = bad;
    assert.strictEqual(theme.get(), theme.V1);
  });
  ['garbage', false, 42, {}, [], null, undefined, ''].forEach((bad) => {
    assert.strictEqual(theme.set(bad), theme.V1);
    assert.strictEqual(memoryStore[theme.KEY], theme.V1);
  });
  theme.set(theme.V2);
  delete memoryStore[theme.KEY];
  assert.strictEqual(theme.get(), theme.V1, 'A readable empty cache overrides old memory');
});

themeRegression('T04 Node without wx: get/set/toggle/shell are safe and client fallback is isolated', () => {
  const originalWx = global.wx;
  delete global.wx;
  const theme = freshTheme();
  assert.strictEqual(theme.get(), theme.V1);
  assert.strictEqual(theme.toggle(), theme.V2);
  assert.strictEqual(theme.toggle(), theme.V1);
  assert.doesNotThrow(() => theme.applyThemeToNativeChrome(theme.V2, { tabBar: true }));
  assert.doesNotThrow(() => theme.setNavigationBarTitle('测试'));
  theme.set(theme.V2);
  global.wx = {};
  assert.strictEqual(theme.get(), theme.V1, 'A new client must not inherit Node memory');
  theme.toggle();
  assert.strictEqual(theme.get(), theme.V2);
  global.wx = originalWx;
  assert.strictEqual(theme.get(), theme.V1);
});

themeRegression('T05 cache exceptions and absent APIs are silent; readable recovery and new client reset', () => {
  const theme = freshTheme();
  const originalWx = global.wx;
  global.wx = {
    getStorageSync() { throw new Error('read denied'); },
    setStorageSync() { throw new Error('quota'); }
  };
  assert.strictEqual(theme.get(), theme.V1);
  assert.strictEqual(theme.set(theme.V2), theme.V2);
  assert.strictEqual(theme.get(), theme.V2);
  assert.strictEqual(theme.toggle(), theme.V1);
  theme.set(theme.V2);
  global.wx.getStorageSync = () => '';
  assert.strictEqual(theme.get(), theme.V1);
  theme.set(theme.V2);
  global.wx = Object.defineProperty({}, 'getStorageSync', { get() { throw new Error('accessor unavailable'); } });
  assert.strictEqual(theme.get(), theme.V1);
  assert.doesNotThrow(() => theme.set(theme.V2));
  global.wx = originalWx;
  assert.strictEqual(theme.get(), theme.V1);
});

themeRegression('T06 native shell: exact V1/V2 colors, legal frontColor and Tab-only icon synchronization', () => {
  const theme = freshTheme();
  [theme.V1, theme.V2].forEach((value) => {
    const dark = value === theme.V1;
    const calls = captureChrome();
    theme.applyThemeToNativeChrome(value);
    assert.deepStrictEqual(calls.map((c) => c.name), nativeNames.slice(0, 3));
    const nav = calls[0];
    assert.strictEqual(nav.frontColor, dark ? '#ffffff' : '#000000');
    assert.strictEqual(nav.backgroundColor, dark ? '#0A0F18' : '#F5F5F7');
    assert.strictEqual(calls[1].backgroundColor, nav.backgroundColor);
    assert.strictEqual(calls[1].backgroundColorTop, nav.backgroundColor);
    assert.strictEqual(calls[1].backgroundColorBottom, nav.backgroundColor);
    assert.strictEqual(calls[2].textStyle, dark ? 'light' : 'dark');
    calls.length = 0;
    theme.applyThemeToNativeChrome(value, { tabBar: true });
    const tab = calls.find((c) => c.name === 'setTabBarStyle');
    assert.deepStrictEqual([tab.backgroundColor, tab.color, tab.selectedColor, tab.borderStyle],
      dark ? ['#0C121C', '#8A99AF', '#FF7A1A', 'black'] : ['#FFFFFF', '#64748B', '#EA580C', 'white']);
    assert.deepStrictEqual(calls.filter((c) => c.name === 'setTabBarItem').map((c) => c.index), [0, 1, 2, 3]);
    calls.filter((c) => c.name === 'setTabBarItem').forEach((c, index) => {
      assert.strictEqual(c.iconPath, (dark ? theme.ICONS_DARK : theme.ICONS_LIGHT)[index].icon);
      assert.strictEqual(c.selectedIconPath, (dark ? theme.ICONS_DARK : theme.ICONS_LIGHT)[index].active);
    });
    calls.forEach((c) => assert.strictEqual(typeof c.fail, 'function'));
  });
});

themeRegression('T07 each missing native API leaves all other shell and icon calls intact', () => {
  const theme = freshTheme();
  nativeNames.forEach((missing) => {
    const calls = captureChrome();
    delete wx[missing];
    assert.doesNotThrow(() => theme.applyThemeToNativeChrome(theme.V2, { tabBar: true }));
    nativeNames.filter((name) => name !== missing).forEach((name) => {
      assert.strictEqual(calls.filter((c) => c.name === name).length, nativeCallCount(name), missing + '/' + name);
    });
  });
});

themeRegression('T08 each throwing native API is isolated, including property access failures', () => {
  const theme = freshTheme();
  nativeNames.forEach((broken) => {
    for (const accessor of [false, true]) {
      const calls = captureChrome();
      if (accessor) Object.defineProperty(wx, broken, { configurable: true, get() { throw new Error('missing platform property'); } });
      else wx[broken] = () => { throw new Error('simulator throw'); };
      assert.doesNotThrow(() => theme.applyThemeToNativeChrome(theme.V2, { tabBar: true }));
      nativeNames.filter((name) => name !== broken).forEach((name) => {
        assert.strictEqual(calls.filter((c) => c.name === name).length, nativeCallCount(name), broken + '/' + name);
      });
      delete wx[broken];
    }
  });
});

themeRegression('T09 each asynchronous native fail is silent and never aborts remaining synchronization', () => {
  const theme = freshTheme();
  nativeNames.forEach((broken) => {
    const calls = captureChrome();
    wx[broken] = (options) => { calls.push({ name: broken, ...options }); options.fail({ errMsg: 'not supported' }); };
    assert.doesNotThrow(() => theme.applyThemeToNativeChrome(theme.V1, { tabBar: true }));
    nativeNames.forEach((name) => assert.strictEqual(calls.filter((c) => c.name === name).length, nativeCallCount(name)));
  });
});

themeRegression('T10 one failed TabBar item cannot skip later items; optional native title is guarded', () => {
  const theme = freshTheme();
  for (let brokenIndex = 0; brokenIndex < 4; brokenIndex += 1) {
    const indexes = [];
    wx.setTabBarItem = ({ index }) => { indexes.push(index); if (index === brokenIndex) throw new Error('item error'); };
    theme.applyNative(theme.V1, { tabBar: true });
    assert.deepStrictEqual(indexes, [0, 1, 2, 3]);
  }
  [undefined, () => { throw new Error('title error'); }, ({ fail }) => fail({})].forEach((api) => {
    wx.setNavigationBarTitle = api;
    assert.doesNotThrow(() => theme.setNavigationBarTitle('球员 · 个人主页'));
  });
});

themeRegression('T11 syncPageTheme and toggle only patch theme; cached business/role data remain identical', () => {
  const theme = freshTheme();
  const page = createTestPage('../pages/index/index');
  page.onShow();
  const beforeUi = clone(page.data);
  const beforeStore = clone(memoryStore);
  const patches = [];
  const setData = page.setData;
  page.setData = function (patch, callback) { patches.push(patch); setData.call(this, patch, callback); };
  page.onToggleTheme();
  assert.deepStrictEqual(patches, [{ theme: theme.V2 }]);
  assert.deepStrictEqual({ ...page.data, theme: beforeUi.theme }, beforeUi);
  const { bball_theme_v1: preference, ...afterBusiness } = memoryStore;
  assert.deepStrictEqual(afterBusiness, beforeStore);
  assert.strictEqual(preference, theme.V2);
});

themeRegression('T12 shared toggle: current-theme moon/sun SVG, accessible label and all 8 root bindings', () => {
  const css = readSource('app.wxss');
  const template = readSource('templates/theme-toggle.wxml');
  const icons = [...css.matchAll(/data:image\/svg\+xml;base64,([^"\)]+)/g)].map((m) => Buffer.from(m[1], 'base64').toString());
  assert.strictEqual(icons.length, 2);
  assert.ok(icons[0].includes('stroke="#FFD24A"') && icons[0].includes('M21 12.8A9'));
  assert.ok(icons[1].includes('stroke="#FF5A1F"') && icons[1].includes('<circle'));
  assert.ok(template.includes('aria-role="button"'));
  assert.ok(template.includes("theme === 'theme-v1' ? '当前暗黑模式，点击切换为亮白模式' : '当前亮白模式，点击切换为暗黑模式'"));
  assert.ok(!template.includes('isAdmin'));
  appJson.pages.forEach((route) => {
    const wxml = readSource(route + '.wxml');
    assert.ok(wxml.includes('<view class="app-root {{theme}}">'));
    assert.strictEqual((wxml.match(/<template is="theme-toggle"/g) || []).length, 1);
    assert.ok(wxml.includes('data="{{theme: theme}}"'));
    assert.ok(wxml.includes('src="../../templates/theme-toggle.wxml"'));
  });
});

function loadPageForTheme(route) {
  const page = createTestPage('../' + route);
  page.onLoad({ id: 'match_seed_1', teamId: 'team_thunder', playerId: 'rp_3', scheduleId: 'sch_seed_1' });
  page.onShow();
  return page;
}

themeRegression('T13 all 8 actual onLoad/onShow lifecycles synchronize V1 and persisted V2 with correct shell scope', () => {
  const theme = freshTheme();
  [theme.V1, theme.V2].forEach((value) => {
    if (value === theme.V2) theme.set(value);
    appJson.pages.forEach((route, index) => {
      const calls = captureChrome();
      const page = createTestPage('../' + route);
      assert.strictEqual(page.data.theme, theme.V1);
      page.onLoad({ id: 'match_seed_1', teamId: 'team_thunder', playerId: 'rp_3', scheduleId: 'sch_seed_1' });
      assert.strictEqual(page.data.theme, value, route + ' onLoad');
      page.onShow();
      assert.strictEqual(page.data.theme, value, route + ' onShow');
      assert.strictEqual(calls.filter((c) => c.name === 'setNavigationBarColor').length, 2);
      assert.strictEqual(calls.filter((c) => c.name === 'setTabBarStyle').length, index < 4 ? 2 : 0);
      assert.strictEqual(calls.filter((c) => c.name === 'setTabBarItem').length, index < 4 ? 8 : 0);
      assert.ok(calls.filter((c) => c.frontColor).every((c) => c.frontColor === (value === theme.V1 ? '#ffffff' : '#000000')));
      if (page.onUnload) page.onUnload();
    });
  });
});

themeRegression('T14 viewer can toggle all 8 handlers while lifecycle access guards and role stay intact', () => {
  const theme = freshTheme();
  auth.switchToViewer();
  const redirects = [];
  const waits = [];
  wx.redirectTo = (o) => redirects.push(o.url);
  global.setTimeout = (callback, ms) => { waits.push(ms); return 1; };
  appJson.pages.forEach((route) => {
    delete memoryStore[theme.KEY];
    const page = loadPageForTheme(route);
    assert.strictEqual(page.data.theme, theme.V1);
    page.onToggleTheme();
    assert.strictEqual(page.data.theme, theme.V2);
    assert.strictEqual(auth.getRole(), 'viewer');
    assert.strictEqual(memoryStore[theme.KEY], theme.V2);
    page.onToggleTheme();
    assert.strictEqual(page.data.theme, theme.V1);
    if (page.onUnload) page.onUnload();
  });
  assert.ok(redirects.includes('/pages/match-detail/match-detail?id=match_seed_1'), 'Live viewer redirect remains');
  assert.deepStrictEqual(waits, [600], 'Setup viewer return remains; theme creates no timers');
});

themeRegression('T15 cross-page matrix: every A toggle reaches every B onShow and return in both directions', () => {
  const theme = freshTheme();
  const pages = appJson.pages.map(loadPageForTheme);
  pages.forEach((a) => pages.forEach((b, index) => {
    theme.set(theme.V1);
    a.onShow();
    a.onToggleTheme();
    const calls = captureChrome();
    b.onShow();
    assert.strictEqual(b.data.theme, theme.V2);
    assert.strictEqual(calls[0].frontColor, '#000000');
    assert.strictEqual(calls.filter((c) => c.name === 'setTabBarStyle').length, index < 4 ? 1 : 0);
    a.onToggleTheme();
    b.onShow();
    assert.strictEqual(b.data.theme, theme.V1);
    assert.strictEqual(calls.filter((c) => c.name === 'setNavigationBarColor').pop().frontColor, '#ffffff');
  }));
  pages.forEach((p) => { if (p.onUnload) p.onUnload(); });
});

themeRegression('T16 original business lifecycles still load list/counts/IDs/schedule-prefill/computed/profile', () => {
  freshTheme();
  const pages = appJson.pages.map(loadPageForTheme);
  assert.strictEqual(pages[0].data.summary.totalMatches, 2);
  assert.strictEqual(pages[1].data.counts.all, 3);
  assert.strictEqual(pages[2].data.list.length, 16);
  assert.strictEqual(pages[3].data.teams.length, 2);
  assert.strictEqual(pages[3]._unloaded, false);
  assert.strictEqual(pages[4].data.fromScheduleId, 'sch_seed_1');
  assert.strictEqual(pages[4].data.homeTeam.rosterTeamId, 'team_thunder');
  assert.strictEqual(pages[4].data.homeTeam.players[2].rosterPlayerId, 'rp_3');
  assert.strictEqual(pages[5].data.matchId, 'match_seed_1');
  assert.ok(pages[5].data.homeScore > 0);
  assert.strictEqual(pages[6].data.matchId, 'match_seed_1');
  assert.ok(pages[6].data.computed.mvp);
  assert.strictEqual(pages[7].data.playerId, 'rp_3');
  assert.strictEqual(pages[7].data.career.gp, 2);
  const fallback = createTestPage('../pages/player-profile/player-profile');
  fallback.onLoad({ name: encodeURIComponent('临时 球员'), teamName: encodeURIComponent('自由队'), number: '99' });
  fallback.onShow();
  assert.strictEqual(fallback.data.player.name, '临时 球员');
  pages[3].onUnload();
  assert.strictEqual(pages[3]._unloaded, true);
});

themeRegression('T17 theme preserves live selection, setup drafts and open team/profile/schedule modals', () => {
  freshTheme();
  const setup = loadPageForTheme('pages/match-setup/match-setup');
  setup.onDraftInput({ ...tap({ side: 'home', field: 'name' }), detail: { value: '未提交球员' } });
  const beforeSetup = clone(setup.data);
  setup.onToggleTheme(); setup.onShow();
  assert.deepStrictEqual({ ...setup.data, theme: beforeSetup.theme }, beforeSetup);
  const live = loadPageForTheme('pages/match-live/match-live');
  live.onSwitchSide(tap({ side: 'away' }));
  live.onSelectPlayer(tap({ id: live.data.activePlayers[1].id }));
  live.onOpenAddModal();
  live.onNewNameInput({ detail: { value: '待加球员' } });
  const selected = live.data.selectedPlayerId;
  live.onToggleTheme(); live.onShow();
  assert.strictEqual(live.data.selectedPlayerId, selected);
  assert.strictEqual(live.data.newPlayerName, '待加球员');
  assert.strictEqual(live.data.showAddModal, true);
  const roster = rosterPage();
  roster.onToggleTeam(tap({ id: 'team_thunder' }));
  openTeam(roster); teamInput(roster, '未保存队名');
  const session = roster.data.editSession;
  roster.onToggleTheme(); roster.onShow();
  assert.strictEqual(roster.data.teamEditForm.name, '未保存队名');
  assert.strictEqual(roster.data.editSession, session);
  assert.strictEqual(roster.data.showTeamEditModal, true);
  assert.deepStrictEqual(roster.data.expandedTeamIds, ['team_thunder']);
  const schedule = loadPageForTheme('pages/schedule/schedule');
  schedule.onOpenCreateModal();
  schedule.onFormInput({ ...tap({ field: 'title' }), detail: { value: '未保存赛程' } });
  schedule.onToggleTheme(); schedule.onShow();
  assert.strictEqual(schedule.data.showFormModal, true);
  assert.strictEqual(schedule.data.form.title, '未保存赛程');
  const profile = loadPageForTheme('pages/player-profile/player-profile');
  profile.onOpenEdit();
  profile.onEditInput({ ...tap({ field: 'bio' }), detail: { value: '未保存简介' } });
  profile.onToggleTheme(); profile.onShow();
  assert.strictEqual(profile.data.showEditModal, true);
  assert.strictEqual(profile.data.editForm.bio, '未保存简介');
  roster.onUnload();
});

themeRegression('T18 both themes: all 13 event handlers, EFF/quarter fouls/MVP and complete undo round trip', () => {
  const theme = freshTheme();
  [theme.V1, theme.V2].forEach((value) => {
    theme.set(value);
    storage.saveMatches([matchWithEvents()]);
    const live = createTestPage('../pages/match-live/match-live');
    live.onLoad({ id: testMatch.id }); live.onShow();
    live.onSelectPlayer(tap({ id: 'h1' }));
    stats.EVENT_TYPES.forEach(({ key }, index) => {
      live.onToggleTheme();
      live.onRecordEvent(tap({ type: key }));
      assert.strictEqual(live.data.match.events.length, index + 1);
      assert.strictEqual(live.data.selectedPlayerId, 'h1');
    });
    const computed = stats.computeMatchStats(live.data.match);
    assert.strictEqual(computed.homeScore, 6);
    assert.strictEqual(computed.awayScore, 0);
    assert.strictEqual(computed.playerMap.h1.eff, 7);
    assert.strictEqual(computed.playerMap.h1.reb, 2);
    assert.strictEqual(computed.quarterFouls.Q1.home, 1);
    assert.strictEqual(computed.mvp.id, 'h1');
    for (let index = 0; index < 13; index += 1) live.onUndoLast();
    assert.strictEqual(live.data.homeScore, 0);
    assert.strictEqual(live.data.match.events.length, 0);
    assert.strictEqual(stats.computeMatchStats(live.data.match).mvp, null);
  });
});

themeRegression('T19 theme resources: 8 transparent 48x48 dark PNGs, original V2 set and valid paths', () => {
  const theme = freshTheme();
  assert.strictEqual(fs.readdirSync(path.join(rootDir, 'assets/icons/dark')).length, 8);
  [...theme.ICONS_DARK, ...theme.ICONS_LIGHT].forEach((item) => {
    [item.icon, item.active].forEach((file) => {
      const data = fs.readFileSync(path.join(rootDir, file));
      assert.strictEqual(data.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
      assert.strictEqual(data[25], 6, 'RGBA alpha channel required');
      if (file.includes('/dark/')) {
        assert.strictEqual(data.readUInt32BE(16), 48);
        assert.strictEqual(data.readUInt32BE(20), 48);
      }
    });
  });
  appJson.tabBar.list.forEach((tab, index) => {
    assert.strictEqual('/' + tab.iconPath, theme.ICONS_DARK[index].icon);
    assert.strictEqual('/' + tab.selectedIconPath, theme.ICONS_DARK[index].active);
  });
});

function projectFiles(dir = rootDir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name === '.git' || entry.name === 'node_modules') return [];
    const file = path.join(dir, entry.name);
    return entry.isDirectory() ? projectFiles(file) : [file];
  });
}

themeRegression('T20 JSON/template references, token vocabulary, input placeholders and no runtime dependencies', () => {
  const css = readSource('app.wxss');
  const tokens = new Set([...css.matchAll(/(--[\w-]+):/g)].map((m) => m[1]));
  projectFiles().forEach((file) => {
    if (file.endsWith('.json')) {
      const config = JSON.parse(fs.readFileSync(file, 'utf8'));
      Object.values(config.usingComponents || {}).forEach((ref) => {
        if (!ref.startsWith('plugin://')) assert.ok(fs.existsSync(path.resolve(path.dirname(file), ref + '.json')));
      });
    }
    if (file.endsWith('.wxss')) {
      const src = fs.readFileSync(file, 'utf8');
      if (file !== path.join(rootDir, 'app.wxss')) assert.ok(!/#([\da-f]{3,8})\b|rgba?\(/i.test(src), file + ' hardcoded color');
      [...src.matchAll(/var\((--[\w-]+)\)/g)].forEach((m) => assert.ok(tokens.has(m[1]), 'Missing token ' + m[1]));
    }
    if (file.endsWith('.wxml')) {
      const src = fs.readFileSync(file, 'utf8');
      [...src.matchAll(/<(?:import|include)\s+src="([^"]+)"/g)].forEach((m) => assert.ok(fs.existsSync(path.resolve(path.dirname(file), m[1]))));
      [...src.matchAll(/<input\b[^>]*>/g)].forEach((m) => assert.ok(m[0].includes('placeholder-class="input-placeholder"')));
    }
  });
  assert.ok(!fs.existsSync(path.join(rootDir, 'node_modules')));
  assert.ok(!fs.existsSync(path.join(rootDir, 'package.json')));
});

themeRegression('T21 CUIT branding: all repository files, native/config identity and report heading/opponent line', () => {
  const forbidden = String.fromCodePoint(0x7bee, 0x575b, 0x6570, 0x636e, 0x5b98);
  projectFiles().forEach((file) => assert.ok(!fs.readFileSync(file).includes(Buffer.from(forbidden)), 'Old brand in ' + file));
  const brand = 'CUIT 篮球数据记录';
  assert.strictEqual(appJson.window.navigationBarTitleText, brand);
  assert.strictEqual(JSON.parse(readSource('pages/index/index.json')).navigationBarTitleText, brand);
  const projectConfig = JSON.parse(readSource('project.config.json'));
  assert.strictEqual(projectConfig.projectname, brand);
  assert.ok(projectConfig.description.includes(brand));
  assert.ok(projectConfig.appid === 'touristappid' || /^wx[\da-f]{16}$/.test(projectConfig.appid));
  assert.strictEqual(projectConfig.libVersion, '3.4.0');
  assert.ok(readSource('app.js').includes("appName: '" + brand + "'"));
  assert.ok(readSource('README.md').startsWith('# ' + brand));
  assert.ok(readSource('pages/index/index.wxml').includes('hero-title">' + brand));
  const lines = stats.formatTextReport(testMatch, res).split('\n');
  assert.strictEqual(lines[0], '🏀 ' + brand + ' · 本场战报');
  assert.strictEqual(lines[1], '🏀 【红队 14 : 12 蓝队】');
});

function themeTokens(value) {
  const body = readSource('app.wxss').match(new RegExp('\\.' + value + '\\s*\\{([^}]+)\\}'))[1];
  return Object.fromEntries([...body.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2]]));
}
function color(value) {
  if (value.startsWith('#')) {
    const h = value.slice(1);
    return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)).concat(1);
  }
  const nums = value.match(/[\d.]+/g).map(Number);
  return nums.length === 3 ? nums.concat(1) : nums;
}
function over(fg, bg) {
  return fg.slice(0, 3).map((v, i) => v * fg[3] + bg[i] * (1 - fg[3])).concat(1);
}
function colors(value, background = [0, 0, 0, 1]) {
  const found = value.match(/#[\da-fA-F]{6}|rgba?\([^)]*\)/g);
  assert.ok(found, 'Unrecognized color ' + value);
  return found.map((c) => over(color(c), background));
}
function contrast(a, b) {
  const luminance = (rgb) => rgb.slice(0, 3).map((v) => v / 255).map((v) => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
    .reduce((total, v, i) => total + v * [0.2126, 0.7152, 0.0722][i], 0);
  const la = luminance(a), lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}
function checkTokenPair(tokens, fg, bg, under, threshold = 4.5) {
  const ratios = colors(tokens[bg], under).map((surface) => contrast(over(color(tokens[fg]), surface), surface));
  assert.ok(Math.min(...ratios) >= threshold, fg + '/' + bg + ' minimum=' + Math.min(...ratios).toFixed(3));
  return Math.min(...ratios);
}

themeRegression('T22 actual token contrast: four status badges and every 13-key foreground on gradient endpoints', () => {
  ['theme-v1', 'theme-v2'].forEach((value) => {
    const tokens = themeTokens(value);
    const under = color(tokens['--bg-card']);
    ['pending', 'live', 'finished', 'started', 'make', 'make3', 'makeft', 'miss', 'reb', 'pos', 'neg'].forEach((key) => {
      checkTokenPair(tokens, '--' + key + '-fg', '--' + key + '-bg', under);
    });
    const wxml = readSource('pages/match-live/match-live.wxml');
    const keys = [...wxml.matchAll(/class="act-btn [^"]+" data-type="([^"]+)"/g)].map((m) => m[1]);
    assert.strictEqual(keys.length, 13);
    assert.deepStrictEqual([...keys].sort(), stats.EVENT_TYPES.map((e) => e.key).sort());
    const css = readSource('pages/match-live/match-live.wxss');
    assert.ok(/\.act-sub\s*\{[^}]*opacity: 1;/.test(css));
    const actions = { 'act-make': 'make', 'act-make-three': 'make3', 'act-make-ft': 'makeft',
      'act-miss': 'miss', 'act-reb': 'reb', 'act-pos': 'pos', 'act-neg': 'neg' };
    Object.entries(actions).forEach(([className, key]) => {
      const body = css.match(new RegExp('\\.' + className + '\\s*\\{([^}]+)\\}'))[1];
      assert.ok(body.includes('background: var(--' + key + '-bg)'));
      assert.ok(body.includes('color: var(--' + key + '-fg)'));
    });
    assert.ok(wxml.includes("item.type === 'oreb' || item.type === 'dreb' ? 'reb' : item.tone"));
    assert.ok(/\.tone-reb\s*\{[^}]*color: var\(--reb-fg\);/.test(css));
  });
});

themeRegression('T23 actual token contrast: gold MVP, dark cards/banner, jersey, rank badges, score and progress', () => {
  ['theme-v1', 'theme-v2'].forEach((value) => {
    const t = themeTokens(value), card = color(t['--bg-card']);
    [['--mvp-fg', '--mvp-bg'], ['--on-brand', '--brand-fill'], ['--on-brand', '--brand'],
      ['--silver-fg', '--silver-bg'], ['--bronze-fg', '--bronze-bg'], ['--mvp-eff-fg', '--mvp-eff-bg'],
      ['--on-dark-brand', '--mvp-eff-bg'], ['--gold-fg', '--bg-card']].forEach(([fg, bg]) => checkTokenPair(t, fg, bg, card));
    ['--on-dark', '--on-dark-secondary', '--on-dark-muted', '--on-dark-brand'].forEach((fg) => {
      checkTokenPair(t, fg, '--dark-card-bg', card);
      checkTokenPair(t, fg, '--banner-bg', card);
    });
    colors(t['--hero-bg']).forEach((hero) => {
      const subtle = colors(t['--hero-stats-bg'], hero)[0];
      ['--text-primary', '--text-secondary', '--text-tertiary', '--text-weak'].forEach((fg) => {
        assert.ok(contrast(color(t[fg]), subtle) >= 4.5, value + '/' + fg);
      });
    });
    checkTokenPair(t, '--text-primary', '--board-bg', card, 7);
    const track = colors(t['--bg-subtle'], colors(t['--bg-subtle'], card)[0])[0];
    ['--brand-fg', '--reb-fg', '--progress-ft'].forEach((fg) => assert.ok(contrast(color(t[fg]), track) >= 3, value + ' progress ' + fg));
    assert.ok(contrast(color(t['--border-input']), colors(t['--bg-subtle'], card)[0]) >= 1.5);
  });
  const mvpCss = readSource('pages/match-detail/match-detail.wxss');
  ['.mvp-heading', '.mvp-player-name', '.mvp-team-name', '.mg-val', '.mg-lbl'].forEach((selector) => {
    const block = mvpCss.slice(mvpCss.indexOf(selector));
    assert.ok(block.slice(0, block.indexOf('}')).includes('var(--mvp-fg)'), selector + ' must not inherit bright primary on gold');
  });
});

themeRegression('T24 first-row avoidance, exact toggle hit area, unconditional root and untruncated narrow-screen brand', () => {
  const css = readSource('app.wxss');
  assert.ok(/\.theme-toggle\s*\{[^}]*position: fixed;[^}]*top: 20rpx;[^}]*right: 24rpx;[^}]*width: 72rpx; height: 72rpx;/.test(css));
  assert.ok(/\.theme-safe-row\s*\{[^}]*padding-right: 96rpx;/.test(css));
  appJson.pages.forEach((route) => assert.ok(readSource(route + '.wxml').includes('theme-safe-row')));
  assert.ok(!appJson.window.navigationStyle || appJson.window.navigationStyle === 'default');
  const home = readSource('pages/index/index.wxss');
  assert.ok(/\.hero-title\s*\{[^}]*font-size: 34rpx;[^}]*white-space: nowrap;/.test(home));
  assert.ok(!/\.hero-title\s*\{[^}]*(ellipsis|overflow: hidden)/.test(home));
  assert.ok(/\.hero-top\s*\{[^}]*flex-direction: column;/.test(home));
  [320, 414].forEach((width) => {
    const unit = width / 750;
    // Conservative 10em estimate: header padding + reserved button lane, role badge is below.
    assert.ok(10 * 34 * unit < (750 - 56 - 96) * unit);
  });
});

themeRegression('T25 repeated theme handlers create no timers and never call storage business writers', () => {
  const theme = freshTheme();
  const pages = appJson.pages.map(loadPageForTheme);
  global.setTimeout = () => assert.fail('Theme must not start a timeout');
  global.setInterval = () => assert.fail('Theme must not start an interval');
  const original = wx.setStorageSync;
  const writes = [];
  wx.setStorageSync = (key, value) => {
    writes.push(key);
    assert.strictEqual(key, theme.KEY);
    original(key, value);
  };
  pages.forEach((page) => {
    for (let index = 0; index < 10; index += 1) page.onToggleTheme();
  });
  assert.strictEqual(writes.length, 80);
  assert.strictEqual(auth.getRole(), 'admin');
});

const originalRegressionGroups = regressionGroups;
regression('V2 rules: durations, personal foul ceiling and FIBA last-two-minute boundary', () => {
  assert.strictEqual(stats.FOUL_OUT_LIMIT, 5);
  assert.strictEqual(stats.quarterDuration('Q1'), 600);
  assert.strictEqual(stats.quarterDuration('Q4'), 600);
  assert.strictEqual(stats.quarterDuration('OT'), 300);
  assert.strictEqual(stats.quarterDuration('OT2'), 300);
  const match = { ...matchWithEvents(), currentQuarter: 'Q4', timeouts: [] };
  assert.strictEqual(stats.getTimeoutState(match, 'home', 'Q4', 121).remaining, 3);
  assert.strictEqual(stats.getTimeoutState(match, 'home', 'Q4', 120).remaining, 2);
  match.timeouts = [119, 120].map((seconds, i) => ({ id: 't' + i, teamSide: 'home', quarter: 'Q4', clockSeconds: seconds }));
  assert.strictEqual(stats.getTimeoutState(match, 'home', 'Q4', 119).remaining, 0);
  assert.strictEqual(stats.getTimeoutState(match, 'home', 'OT', 300).remaining, 1);
  assert.strictEqual(stats.getTimeoutState(match, 'away', 'Q4', 119).remaining, 2);
});

// V2 uses controllable wall time, no real waiting and no third-party test dependencies.
function v2Regression(name, run) {
  regression(name, () => {
    const savedStore = clone(memoryStore), savedWx = { ...wx };
    const originals = { now: Date.now, interval: global.setInterval, clear: global.clearInterval, timeout: global.setTimeout };
    let now = 1800000000000, nextId = 0;
    const timers = new Map();
    Date.now = () => now;
    global.setInterval = (fn, ms) => { const id = ++nextId; timers.set(id, { fn, ms }); return id; };
    global.clearInterval = (id) => timers.delete(id);
    global.setTimeout = () => 0;
    try {
      storage.resetToSeedData(); auth.switchToAdmin(auth.getPasscode());
      wx.redirectTo = () => {}; wx.navigateTo = () => {}; wx.navigateBack = () => {};
      wx.vibrateShort = () => {}; wx.showModal = ({ success }) => success({ confirm: true });
      run({ timers, now: () => now, advance(ms) { now += ms; [...timers.values()].forEach(({ fn }) => fn()); } });
    } finally {
      Date.now = originals.now; global.setInterval = originals.interval; global.clearInterval = originals.clear; global.setTimeout = originals.timeout;
      Object.keys(memoryStore).forEach((k) => delete memoryStore[k]); Object.assign(memoryStore, savedStore);
      Object.keys(wx).forEach((k) => delete wx[k]); Object.assign(wx, savedWx);
    }
  });
}
function liveFixture(events = []) {
  const m = matchWithEvents(events);
  m.status = 'live';
  m.homeTeam.players = Array.from({ length: 8 }, (_, i) => ({ id: 'h' + (i + 1), number: String(i + 1), name: '主' + (i + 1) }));
  m.awayTeam.players = Array.from({ length: 7 }, (_, i) => ({ id: 'a' + (i + 1), number: String(i + 1), name: '客' + (i + 1) }));
  return m;
}
function livePage(match = liveFixture()) {
  storage.saveMatches([match]);
  const p = createTestPage('../pages/match-live/match-live');
  p.onLoad({ id: match.id }); p.onShow();
  return p;
}
const input = (value, dataset = {}) => ({ ...tap(dataset), detail: { value } });

v2Regression('V2 seed: two 8-player teams, three staff schedules and unchanged main-player history', () => {
  const teams = storage.getTeams(), games = storage.getMatches(), schedules = storage.getSchedules();
  assert.deepStrictEqual(teams.map((t) => t.name), ['软工', '大气']);
  teams.forEach((t) => assert.ok(t.players.length >= 7 && t.players.length <= 8));
  schedules.forEach((s) => {
    assert.ok(s.title.includes('软工') && s.title.includes('大气'));
    assert.ok(['软工', '大气'].includes(s.homeTeamName) && ['软工', '大气'].includes(s.awayTeamName));
    assert.ok(s.referees.length >= 1 && s.referees.length <= 3);
    assert.ok(s.scorers.length >= 1 && s.scorers.length <= 2);
  });
  assert.deepStrictEqual(games.map((m) => [stats.computeMatchStats(m).homeScore, stats.computeMatchStats(m).awayScore]), [[28, 23], [37, 33]]);
  games.forEach((m) => {
    assert.ok(m.title.includes('软工') && m.title.includes('大气'));
    assert.deepStrictEqual(stats.normalizeLiveMatch(m).onCourt.home, m.homeTeam.players.slice(0, 5).map((p) => p.id));
  });
  const first = stats.computeLeaderboard(games, { metric: 'pts', mode: 'avg' }).list[0];
  assert.strictEqual(first.name, '刘振宇'); assert.strictEqual(first.displayValue, '13.5'); assert.strictEqual(first.avgEff, 12.5);
  const forbiddenNames = [String.fromCodePoint(38647, 38662, 20804, 24351, 38431), String.fromCodePoint(30142, 39118, 31361, 20987, 38431)];
  projectFiles().forEach((f) => forbiddenNames.forEach((n) => assert.ok(!fs.readFileSync(f).includes(Buffer.from(n)), f)));
});

v2Regression('V2 staff: old cache defaults, trim/deduplicate and atomic over-limit rejection', () => {
  wx.setStorageSync('bball_schedules_v1', [{ id: 'legacy' }]);
  assert.deepStrictEqual(storage.getSchedules()[0], { id: 'legacy', referees: [], scorers: [] });
  const s = storage.upsertSchedule({ id: 'legacy', referees: [' 张伟 ', '', '张伟', null, '李强'], scorers: [' 赵敏 ', ' ', '赵敏'] });
  assert.deepStrictEqual(s.referees, ['张伟', '李强']); assert.deepStrictEqual(s.scorers, ['赵敏']);
  const before = clone(storage.getSchedules());
  assert.throws(() => storage.upsertSchedule({ id: 'legacy', referees: ['1', '2', '3', '4'] }), /最多.*3.*裁判/);
  assert.throws(() => storage.saveSchedules([{ id: 'other' }, { id: 'legacy', scorers: ['1', '2', '3'] }]), /最多.*2.*记录员/);
  assert.deepStrictEqual(storage.getSchedules(), before);
  wx.setStorageSync('bball_schedules_v1', [{ id: 'legacy', referees: [' A ', 'A', ' ', 'B'], scorers: [' C '] }]);
  assert.deepStrictEqual(storage.getScheduleById('legacy').referees, ['A', 'B']);
  wx.setStorageSync('bball_schedules_v1', [{ id: 'too-many', referees: ['1', '2', '3', '4'] }]);
  assert.throws(() => storage.getSchedules(), /最多/);
});

v2Regression('V2 schedule: staff input/add/remove, limits and schedule-to-setup-to-match persistence', () => {
  const p = createTestPage('../pages/schedule/schedule'); p.onShow(); p.onOpenCreateModal();
  p.onStaffInput(input(' 张伟 ', { kind: 'referees' })); p.onAddStaff(tap({ kind: 'referees' }));
  p.onStaffInput(input('张伟', { kind: 'referees' })); p.onAddStaff(tap({ kind: 'referees' }));
  assert.deepStrictEqual(p.data.form.referees, ['张伟']); assert.ok(lastToast.includes('已添加'));
  ['李强', '王峰', '第四人'].forEach((n) => { p.onStaffInput(input(n, { kind: 'referees' })); p.onAddStaff(tap({ kind: 'referees' })); });
  assert.strictEqual(p.data.form.referees.length, 3); assert.ok(lastToast.includes('最多添加 3 名裁判'));
  p.onRemoveStaff(tap({ kind: 'referees', index: 1 })); assert.deepStrictEqual(p.data.form.referees, ['张伟', '王峰']);
  ['赵敏', '陈曦', '第三人'].forEach((n) => { p.onStaffInput(input(n, { kind: 'scorers' })); p.onAddStaff(tap({ kind: 'scorers' })); });
  assert.strictEqual(p.data.form.scorers.length, 2); assert.ok(lastToast.includes('最多添加 2 名记录员'));
  p.onSaveSchedule(); const sch = storage.getSchedules()[0];
  p.onOpenEditModal(tap({ id: sch.id })); assert.deepStrictEqual(p.data.form.scorers, ['赵敏', '陈曦']);
  const setup = createTestPage('../pages/match-setup/match-setup'); setup.onLoad({ scheduleId: sch.id });
  assert.deepStrictEqual(setup.data.referees, ['张伟', '王峰']); setup.onStartMatch();
  const m = storage.getMatchById(storage.getScheduleById(sch.id).matchId);
  assert.deepStrictEqual(m.referees, sch.referees); assert.deepStrictEqual(m.scorers, sch.scorers);
  assert.strictEqual(m.onCourt.home.length, 5); assert.strictEqual(m.clock.remainingSeconds, 600);
  const detail = createTestPage('../pages/match-detail/match-detail'); detail.data.matchId = m.id; detail.loadDetail();
  assert.deepStrictEqual(detail.data.match.scorers, sch.scorers);
});

v2Regression('V2 lineup: roster order, short roster, legacy cache and invalid IDs', () => {
  const m = liveFixture([event('h5', '3pm')]);
  const p = livePage(m);
  assert.deepStrictEqual(p.data.activePlayers.map((x) => x.id), ['h1', 'h2', 'h3', 'h4', 'h5']);
  assert.deepStrictEqual(storage.getMatchById(m.id).onCourt.away, ['a1', 'a2', 'a3', 'a4', 'a5']);
  assert.strictEqual(p.data.homeScore, 3);
  const short = matchWithEvents(); assert.deepStrictEqual(stats.normalizeLiveMatch(short).onCourt.home, ['h1', 'h2']);
  m.onCourt = { home: ['h3', 'h3', 'a1', 'missing', 'h2', 'h4', 'h5', 'h1', 'h6'] };
  assert.deepStrictEqual(stats.normalizeLiveMatch(m).onCourt.home, ['h3', 'h2', 'h4', 'h5', 'h1']);
  assert.deepStrictEqual(stats.normalizeLiveMatch(m).onCourt.away, ['a1', 'a2', 'a3', 'a4', 'a5']);
  assert.strictEqual(m.onCourt.home.length, 9, 'Normalization must not mutate caller data');
});

v2Regression('V2 substitution: two highlighted picks, independent log, bench history and return accumulation', () => {
  const p = livePage(liveFixture([event('h1', '3pm'), event('h1', 'oreb'), event('h1', 'pf')]));
  p.onSelectPlayer(tap({ id: 'h1' })); p.onOpenSubstitution();
  p.onPickSubOut(tap({ id: 'h1' })); p.onPickSubIn(tap({ id: 'h6' }));
  assert.strictEqual(p.data.subOutId, 'h1'); assert.strictEqual(p.data.subInId, 'h6');
  assert.ok(p.data.subCourt.find((x) => x.id === 'h1').picked);
  assert.ok(p.data.subBench.find((x) => x.id === 'h6').picked);
  p.onConfirmSubstitution();
  assert.strictEqual(p.data.selectedPlayerId, 'h6'); assert.strictEqual(p.data.match.events.length, 3);
  assert.strictEqual(p.data.match.substitutions.length, 1); assert.strictEqual(p.data.recentEvents[0].kind, 'substitution');
  const history = stats.computeMatchStats(p.data.match).playerMap.h1;
  assert.deepStrictEqual([history.pts, history.reb, history.pf], [3, 1, 1]);
  p.onOpenSubstitution(); p.onPickSubOut(tap({ id: 'h6' })); p.onPickSubIn(tap({ id: 'h1' })); p.onConfirmSubstitution();
  p.onRecordEvent(tap({ type: '2pm' }));
  const returned = stats.computeMatchStats(p.data.match).playerMap.h1;
  assert.deepStrictEqual([returned.pts, returned.reb, returned.pf], [5, 1, 1]);
});

v2Regression('V2 substitution: five-foul bench blocked, no bench empty state and invalid/cross-side swaps', () => {
  const p = livePage(liveFixture(Array.from({ length: 5 }, () => event('h6', 'pf'))));
  p.onOpenSubstitution(); p.onPickSubOut(tap({ id: 'h1' })); p.onPickSubIn(tap({ id: 'h6' }));
  assert.strictEqual(p.data.subInId, ''); assert.ok(lastToast.includes('5 犯'));
  p.setData({ subInId: 'h6' }); p.onConfirmSubstitution(); assert.strictEqual(p.data.match.substitutions.length, 0);
  p.onPickSubIn(tap({ id: 'a6' })); assert.notStrictEqual(p.data.subInId, 'a6');
  p.onPickSubOut(tap({ id: 'h8' })); assert.notStrictEqual(p.data.subOutId, 'h8');
  const short = livePage(matchWithEvents()); short.onOpenSubstitution(); assert.deepStrictEqual(short.data.subBench, []);
});

v2Regression('V2 personal fouls: across quarters, BAN blocks every event, undo and individual delete unlock', () => {
  const p = livePage(liveFixture(Array.from({ length: 4 }, (_, i) => event('h1', 'pf', { id: 'f' + i, quarter: i < 2 ? 'Q1' : 'Q2' }))));
  p.onSwitchQuarter(tap({ quarter: 'Q3' })); p.onSelectPlayer(tap({ id: 'h1' }));
  p.onRecordEvent(tap({ type: 'pf' })); assert.ok(p.data.selectedPlayer.isFouledOut);
  const count = p.data.match.events.length;
  stats.EVENT_TYPES.forEach(({ key }) => {
    p.onRecordEvent(tap({ type: key })); assert.strictEqual(p.data.match.events.length, count);
    assert.strictEqual(lastToast, '该球员已 5 犯离场，请点击换人');
  });
  p.onUndoLast(); assert.strictEqual(p.data.selectedPlayer.pf, 4); assert.strictEqual(p.data.selectedPlayer.isFouledOut, false);
  p.onRecordEvent(tap({ type: 'pf' }));
  p.onDeleteEvent(tap({ id: p.data.match.events.at(-1).id, kind: 'event', desc: '第5犯' }));
  assert.strictEqual(p.data.selectedPlayer.pf, 4); p.onRecordEvent(tap({ type: 'ast' })); assert.strictEqual(p.data.selectedPlayer.ast, 1);
});

v2Regression('V2 team fouls: progress and BONUS at five, new quarter zero and personal totals retained', () => {
  const p = livePage(liveFixture());
  ['h1', 'h2', 'h3', 'h4', 'h5', 'h2'].forEach((id) => { p.onSelectPlayer(tap({ id })); p.onRecordEvent(tap({ type: 'pf' })); });
  assert.strictEqual(p.data.homeQuarterFouls, 6); assert.strictEqual(p.data.homeBonus, true);
  assert.deepStrictEqual(p.data.homeFoulDots, [true, true, true, true, true]);
  p.onSwitchQuarter(tap({ quarter: 'Q2' }));
  assert.strictEqual(p.data.homeQuarterFouls, 0); assert.strictEqual(p.data.homeBonus, false);
  assert.strictEqual(stats.computeMatchStats(p.data.match).playerMap.h2.pf, 2);
  p.onRecordEvent(tap({ type: 'pf' })); assert.strictEqual(p.data.homeQuarterFouls, 1);
});

v2Regression('V2 FIBA quotas: first half shared, second half shared, teams and each overtime independent', () => {
  const p = livePage();
  p.onTimeout(tap({ side: 'home' })); p.onSwitchQuarter(tap({ quarter: 'Q2' })); p.onTimeout(tap({ side: 'home' }));
  assert.strictEqual(p.data.homeTimeout.remaining, 0); p.onTimeout(tap({ side: 'home' })); assert.strictEqual(p.data.match.timeouts.length, 2);
  assert.strictEqual(p.data.awayTimeout.remaining, 2);
  p.onSwitchQuarter(tap({ quarter: 'Q3' })); assert.strictEqual(p.data.homeTimeout.remaining, 3);
  p.onTimeout(tap({ side: 'home' })); p.onSwitchQuarter(tap({ quarter: 'Q4' })); assert.strictEqual(p.data.homeTimeout.remaining, 2);
  p.onSwitchQuarter(tap({ quarter: 'OT' })); p.onTimeout(tap({ side: 'home' })); assert.strictEqual(p.data.homeTimeout.remaining, 0);
  p.onNextQuarter(); assert.strictEqual(p.data.match.currentQuarter, 'OT2'); assert.strictEqual(p.data.homeTimeout.remaining, 1);
  p.onTimeout(tap({ side: 'home' })); p.onNextQuarter(); assert.strictEqual(p.data.match.currentQuarter, 'OT3'); assert.strictEqual(p.data.homeTimeout.remaining, 1);
  assert.strictEqual(p.data.match.events.length, 0); assert.strictEqual(p.data.homeScore, 0);
});

v2Regression('V2 FIBA boundary: unused third forfeited at 120 seconds, exact cutoff and undo restores allowance', () => {
  const m = liveFixture(); m.currentQuarter = 'Q4';
  const p = livePage(m); p.data.match.clock.remainingSeconds = 121; storage.upsertMatch(p.data.match); p.loadAndCompute();
  assert.strictEqual(p.data.homeTimeout.remaining, 3);
  p.data.match.clock.remainingSeconds = 120; storage.upsertMatch(p.data.match); p.loadAndCompute();
  assert.strictEqual(p.data.homeTimeout.remaining, 2);
  p.onTimeout(tap({ side: 'home' })); p.onTimeout(tap({ side: 'home' })); p.onTimeout(tap({ side: 'home' }));
  assert.strictEqual(lastToast, 'FIBA 规则：第 4 节最后 2 分钟最多使用 2 次暂停');
  assert.strictEqual(p.data.match.timeouts.length, 2); assert.strictEqual(p.data.homeTimeout.remaining, 0);
  p.onUndoLast(); assert.strictEqual(p.data.homeTimeout.remaining, 1); p.onTimeout(tap({ side: 'home' })); assert.strictEqual(p.data.homeTimeout.remaining, 0);
  const early = { ...m, timeouts: [{ teamSide: 'home', quarter: 'Q3', clockSeconds: 50 }, { teamSide: 'home', quarter: 'Q4', clockSeconds: 121 }] };
  assert.strictEqual(stats.getTimeoutState(early, 'home', 'Q4', 120).remaining, 1);
});

v2Regression('V2 unified undo: same timestamp event/timeout/substitution order and stats remain isolated', () => {
  const p = livePage();
  p.onRecordEvent(tap({ type: '3pm' })); p.onTimeout(tap({ side: 'away' }));
  p.onOpenSubstitution(); p.onPickSubOut(tap({ id: 'h1' })); p.onPickSubIn(tap({ id: 'h6' })); p.onConfirmSubstitution();
  assert.deepStrictEqual(p.data.recentEvents.slice(0, 3).map((r) => r.kind), ['substitution', 'timeout', 'event']);
  p.onUndoLast(); assert.strictEqual(p.data.match.onCourt.home[0], 'h1'); assert.strictEqual(p.data.homeScore, 3);
  assert.strictEqual(p.data.selectedPlayerId, 'h1');
  p.onUndoLast(); assert.strictEqual(p.data.awayTimeout.remaining, 2); assert.strictEqual(p.data.homeScore, 3);
  p.onUndoLast(); assert.strictEqual(p.data.homeScore, 0);
  assert.strictEqual(stats.computeMatchStats(p.data.match).playerMap.h1.eff, 0);
});

v2Regression('V2 clock: idle 600, kickoff, duplicate mount, delayed ticks and manual stop persistence', ({ advance, timers }) => {
  const p = livePage(); assert.strictEqual(p.data.match.clock.remainingSeconds, 600); assert.strictEqual(p.data.clockStatus, '待开球'); assert.strictEqual(timers.size, 0);
  p.onStartClock(); p.onStartClock(); assert.strictEqual(timers.size, 1);
  advance(2500); assert.strictEqual(p.data.match.clock.remainingSeconds, 598);
  advance(500); assert.strictEqual(p.data.match.clock.remainingSeconds, 597);
  p.onStopClock(); assert.strictEqual(timers.size, 0); assert.strictEqual(p.data.match.clock.pauseReason, 'manual');
  advance(10000); assert.strictEqual(p.data.match.clock.remainingSeconds, 597);
  p.onUnload(); const restored = createTestPage('../pages/match-live/match-live'); restored.onLoad({ id: testMatch.id }); restored.onShow();
  assert.strictEqual(restored.data.match.clock.remainingSeconds, 597); assert.strictEqual(restored.data.match.clock.running, false);
});

v2Regression('V2 clock: all fouls and team timeouts stop timer with exact reasons and keep EFF isolated', ({ timers }) => {
  const p = livePage();
  p.onStartClock(); p.onRecordEvent(tap({ type: 'pf' })); assert.strictEqual(timers.size, 0); assert.strictEqual(p.data.match.clock.pauseReason, 'foul');
  ['home', 'away'].forEach((side) => {
    p.onStartClock(); p.onTimeout(tap({ side })); assert.strictEqual(timers.size, 1); assert.strictEqual(p._clockTimer, null);
    assert.strictEqual(p.data.match.clock.pauseReason, 'timeout_' + side);
    assert.strictEqual(p.data.clockStatus, side === 'home' ? '主队暂停' : '客队暂停');
  });
  assert.strictEqual(p.data.match.events.length, 1); assert.strictEqual(p.data.selectedPlayer.eff, 0);
});

v2Regression('V2 clock: hide/unload clear intervals, background/relaunch reconcile elapsed without resetting', ({ advance, timers }) => {
  const p = livePage(); p.onStartClock(); advance(3300); p.onHide(); assert.strictEqual(timers.size, 0);
  advance(10200); p.onShow(); assert.strictEqual(timers.size, 1); assert.strictEqual(p.data.match.clock.remainingSeconds, 587);
  p.onShow(); assert.strictEqual(timers.size, 1); p.onUnload(); assert.strictEqual(timers.size, 0);
  advance(2000); const p2 = createTestPage('../pages/match-live/match-live'); p2.onLoad({ id: testMatch.id }); p2.onShow();
  assert.strictEqual(p2.data.match.clock.remainingSeconds, 585); assert.strictEqual(timers.size, 1);
  p2.onUnload(); assert.strictEqual(timers.size, 0);
});

v2Regression('V2 clock: expiration at zero, refusal to restart, next quarter and OT 300 seconds', ({ advance, timers }) => {
  const p = livePage(); p.onStartClock(); advance(600001);
  assert.strictEqual(p.data.match.clock.remainingSeconds, 0); assert.strictEqual(p.data.match.clock.expired, true);
  assert.strictEqual(p.data.match.clock.running, false); assert.strictEqual(timers.size, 0); assert.strictEqual(p.data.clockText, '00:00');
  p.onStartClock(); assert.ok(lastToast.includes('下一节')); assert.strictEqual(timers.size, 0);
  p.onNextQuarter(); assert.strictEqual(p.data.match.currentQuarter, 'Q2'); assert.strictEqual(p.data.match.clock.remainingSeconds, 600); assert.strictEqual(p.data.match.clock.expired, false);
  p.onSwitchQuarter(tap({ quarter: 'OT' })); assert.strictEqual(p.data.match.clock.remainingSeconds, 300);
  p.onStartClock(); advance(300000); assert.strictEqual(p.data.match.clock.expired, true);
  p.onNextQuarter(); assert.strictEqual(p.data.match.currentQuarter, 'OT2'); assert.strictEqual(p.data.match.clock.remainingSeconds, 300);
});

v2Regression('V2 clock: rollback, corrupt cache, fraction drift and finish clear timer safely', ({ advance, timers, now }) => {
  assert.strictEqual(stats.advanceClock({ quarter: 'Q1', remainingSeconds: 10, running: true, updatedAt: now() + 1000 }, now()).remainingSeconds, 10);
  const broken = liveFixture(); broken.clock = { quarter: 'Q1', remainingSeconds: NaN, running: true };
  const normalized = stats.normalizeLiveMatch(broken, now()); assert.strictEqual(normalized.clock.remainingSeconds, 600); assert.strictEqual(normalized.clock.running, false);
  const p = livePage(); p.onStartClock(); for (let i = 0; i < 10; i += 1) advance(333);
  assert.strictEqual(p.data.match.clock.remainingSeconds, 597);
  p.onFinishMatch(); assert.strictEqual(timers.size, 0); assert.strictEqual(storage.getMatchById(testMatch.id).clock.running, false);
  p.onUnload(); advance(10000); assert.strictEqual(timers.size, 0);
});

v2Regression('V2 RBAC: all new handlers, delayed dialogs and lifecycle callbacks protect viewer state', ({ advance, timers }) => {
  const p = livePage(); p.onOpenSubstitution(); p.onPickSubOut(tap({ id: 'h1' })); p.onPickSubIn(tap({ id: 'h6' })); p.onOpenAddModal();
  auth.switchToViewer(); const before = clone(p.data), beforeStore = clone(memoryStore);
  const actions = [() => p.onStartClock(), () => p.onStopClock(), () => p.onTimeout(tap({ side: 'home' })), () => p.onNextQuarter(), () => p.onSwitchQuarter(tap({ quarter: 'Q3' })),
    () => p.onOpenSubstitution(), () => p.onPickSubOut(tap({ id: 'h2' })), () => p.onPickSubIn(tap({ id: 'h7' })), () => p.onConfirmSubstitution(), () => p.onCloseSubstitution(),
    () => p.onOpenAddModal(), () => p.onCloseAddModal(), () => p.onNewNumInput(input('88')), () => p.onNewNameInput(input('绕过')), () => p.onConfirmAddPlayer(), () => p.onUndoLast(), () => p.onDeleteEvent(tap({ id: 'x' }))];
  actions.forEach((fn) => { fn(); assert.deepStrictEqual(p.data, before); assert.deepStrictEqual(memoryStore, beforeStore); });
  assert.strictEqual(timers.size, 0);
  auth.switchToAdmin(auth.getPasscode()); p.onStartClock(); auth.switchToViewer(); advance(1000);
  assert.strictEqual(timers.size, 0); const afterRoleChange = clone(memoryStore); p.onHide(); p.onUnload(); assert.deepStrictEqual(memoryStore, afterRoleChange);
  const sch = createTestPage('../pages/schedule/schedule'); auth.switchToAdmin(auth.getPasscode()); sch.onOpenCreateModal(); auth.switchToViewer();
  const ui = clone(sch.data); sch.onStaffInput(input('越权', { kind: 'referees' })); sch.onAddStaff(tap({ kind: 'referees' })); sch.onRemoveStaff(tap({ kind: 'referees', index: 0 }));
  assert.deepStrictEqual(sch.data, ui);
});

v2Regression('V2 static layout: 5-column jerseys, dual highlights, all 13 keys, timer warning and semantic colors', () => {
  const wxml = readSource('pages/match-live/match-live.wxml'), css = readSource('pages/match-live/match-live.wxss');
  assert.ok(/\.player-grid\s*\{[^}]*grid-template-columns:\s*repeat\(5,\s*1fr\)/.test(css));
  assert.ok(!wxml.slice(wxml.indexOf('class="player-grid"'), wxml.indexOf('<!-- 记录面板')).includes('{{item.name}}'));
  assert.ok(wxml.includes('subOutId === item.id') && wxml.includes('subInId === item.id'));
  assert.ok(wxml.includes('暂无替补') && wxml.includes('BAN'));
  assert.ok(wxml.includes('match.clock.expired') && wxml.includes('onNextQuarter'));
  assert.ok(css.includes('@keyframes') && css.includes('prefers-reduced-motion'));
  assert.strictEqual((wxml.match(/data-type="/g) || []).length, 13);
  assert.ok(!wxml.includes('bindtap="onOpenAddModal">+ 临时加人'));
  const schedule = readSource('pages/schedule/schedule.wxml');
  assert.ok(schedule.includes('item.referees.length}}/3') && schedule.includes('item.scorers.length}}/2') && schedule.includes('待指派'));
  assert.ok(readSource('pages/match-detail/match-detail.wxml').includes('match.referees.length || match.scorers.length'));
  projectFiles().filter((p) => /pages\/.*\.wxss$/.test(p)).forEach((p) => {
    const declarations = fs.readFileSync(p, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/var\(--[\w-]+\)/g, '');
    assert.ok(!/#([\da-f]{3,8})\b|rgba?\(|hsla?\(|:\s*(?:red|white|black|transparent)\b/i.test(declarations), p);
  });
});

v2Regression('V2 expired boundary: event before the next interval callback persists zero and stops timer', ({ timers, now }) => {
  const p = livePage(); p.onStartClock();
  p.data.match.clock.updatedAt = now() - 600000;
  p.onRecordEvent(tap({ type: '2pm' }));
  assert.strictEqual(p.data.match.events.length, 0); assert.strictEqual(lastToast, '本节时间到，请切换至下一节');
  assert.strictEqual(p.data.match.clock.expired, true); assert.strictEqual(timers.size, 0);
});

v2Regression('V2 stale dialogs: role change and unload prevent event deletion and match finish', ({ timers }) => {
  const p = livePage(); p.onRecordEvent(tap({ type: '2pm' })); p.onStartClock();
  let confirm; wx.showModal = ({ success }) => { confirm = success; };
  p.onDeleteEvent(tap({ id: p.data.match.events[0].id }));
  auth.switchToViewer(); const before = clone(memoryStore); confirm({ confirm: true }); assert.deepStrictEqual(memoryStore, before);
  auth.switchToAdmin(auth.getPasscode()); p.onFinishMatch(); p.onUnload();
  const afterUnload = clone(memoryStore); confirm({ confirm: true }); assert.deepStrictEqual(memoryStore, afterUnload); assert.strictEqual(timers.size, 0);
});

v2Regression('V2 substitution deletion: dependent rows are refused atomically, newest undo restores lineup', () => {
  const p = livePage();
  const swap = (out, incoming) => { p.onOpenSubstitution(); p.onPickSubOut(tap({ id: out })); p.onPickSubIn(tap({ id: incoming })); p.onConfirmSubstitution(); };
  swap('h1', 'h6'); swap('h6', 'h7');
  const first = p.data.match.substitutions[0], before = clone(p.data.match);
  p.onDeleteEvent(tap({ id: first.id, kind: 'substitution' }));
  assert.ok(lastToast.includes('后续换人依赖')); assert.deepStrictEqual(p.data.match, before);
  p.onUndoLast(); assert.strictEqual(p.data.match.onCourt.home[0], 'h6');
  p.onDeleteEvent(tap({ id: first.id, kind: 'substitution' })); assert.strictEqual(p.data.match.onCourt.home[0], 'h1');
  assert.strictEqual(p.data.match.substitutions.length, 0);
});

v2Regression('V2 staff: forged over-limit save keeps editor and disk intact; independent category limits', () => {
  const p = createTestPage('../pages/schedule/schedule'); p.onShow(); p.onOpenCreateModal();
  p.setData({ 'form.referees': ['1', '2', '3', '4'] }); const before = clone(storage.getSchedules());
  p.onSaveSchedule(); assert.ok(lastToast.includes('最多添加 3 名裁判')); assert.strictEqual(p.data.showFormModal, true); assert.deepStrictEqual(storage.getSchedules(), before);
  p.setData({ 'form.referees': [' A ', 'A', '', 'B'], 'form.scorers': [' C ', 'C'] }); p.onSaveSchedule();
  assert.deepStrictEqual(storage.getSchedules()[0].referees, ['A', 'B']); assert.deepStrictEqual(storage.getSchedules()[0].scorers, ['C']);
  const setup = createTestPage('../pages/match-setup/match-setup'); setup.onLoad({ scheduleId: storage.getSchedules()[0].id });
  setup.setData({ scorers: ['1', '2', '3'] }); const games = clone(storage.getMatches()); setup.onStartMatch(); assert.deepStrictEqual(storage.getMatches(), games);
});

v2Regression('V2 old cache: no officials, lineup, timeout or clock fields still reaches setup/detail/live safely', () => {
  wx.setStorageSync('bball_schedules_v1', [{ id: 'legacy', homeTeamId: 'team_thunder', awayTeamId: 'team_storm' }]);
  const setup = createTestPage('../pages/match-setup/match-setup'); setup.onLoad({ scheduleId: 'legacy' }); setup.onStartMatch();
  const created = storage.getMatchById(storage.getScheduleById('legacy').matchId);
  assert.deepStrictEqual(created.referees, []); assert.deepStrictEqual(created.scorers, []);
  const p = livePage(liveFixture([event('h2', '3pm')])); assert.strictEqual(p.data.homeScore, 3); assert.strictEqual(p.data.clockText, '10:00'); assert.strictEqual(p.data.match.clock.running, false);
  const detail = createTestPage('../pages/match-detail/match-detail'); detail.data.matchId = p.data.matchId; detail.loadDetail();
  assert.deepStrictEqual(detail.data.match.referees, []); assert.deepStrictEqual(detail.data.match.scorers, []);
});

v2Regression('V2 timer isolation: each match resumes its own clock and timeout quota after navigation', ({ advance, timers }) => {
  const p = livePage(); p.onStartClock(); advance(5000); p.onTimeout(tap({ side: 'home' })); p.onHide();
  const firstId = p.data.matchId, other = liveFixture(); other.id = 'independent'; storage.upsertMatch(other);
  const p2 = createTestPage('../pages/match-live/match-live'); p2.onLoad({ id: other.id }); p2.onShow();
  assert.strictEqual(p2.data.clockText, '10:00'); assert.strictEqual(p2.data.homeTimeout.remaining, 2);
  p2.onStartClock(); advance(10000); p2.onHide();
  p.onShow(); assert.strictEqual(p.data.matchId, firstId); assert.strictEqual(p.data.clockText, '09:55'); assert.strictEqual(p.data.homeTimeout.remaining, 1); assert.strictEqual(timers.size, 1);
  assert.strictEqual(p.data.timeoutCountdown.remainingSec, 50); p.onHide();
  p2.onShow(); assert.strictEqual(p2.data.clockText, '09:50'); assert.strictEqual(timers.size, 1); p2.onUnload();
});

v2Regression('V2 halftime and late-timeout corrections recalculate stage allowance, no player/EFF effects', () => {
  const m = liveFixture(); m.currentQuarter = 'Q4';
  const p = livePage(m); p.onTimeout(tap({ side: 'away' }));
  p.data.match.clock.remainingSeconds = 120; storage.upsertMatch(p.data.match); p.loadAndCompute();
  p.onTimeout(tap({ side: 'away' })); const t = p.data.match.timeouts.at(-1);
  assert.strictEqual(p.data.awayTimeout.remaining, 1);
  p.onDeleteEvent(tap({ id: t.id, kind: 'timeout' })); assert.strictEqual(p.data.awayTimeout.remaining, 2);
  p.onSwitchQuarter(tap({ quarter: 'Q2' })); assert.strictEqual(p.data.awayTimeout.remaining, 2);
  p.onSwitchQuarter(tap({ quarter: 'Q3' })); assert.strictEqual(p.data.awayTimeout.remaining, 2);
  assert.strictEqual(stats.computeMatchStats(p.data.match).totalEvents, 0); assert.strictEqual(stats.computeMatchStats(p.data.match).homeTeamStats.eff, 0);
});

v2Regression('V2 BAN in either theme: full roster add stays bench; correcting an old foul re-enables bench entry', () => {
  ['theme-v1', 'theme-v2'].forEach((theme) => {
    wx.setStorageSync('bball_theme_v1', theme);
    const p = livePage(liveFixture(Array.from({ length: 5 }, (_, i) => event('a7', 'pf', { id: 'a-foul-' + i }))));
    p.onSwitchSide(tap({ side: 'away' })); p.onOpenSubstitution();
    assert.ok(p.data.subBench.find((x) => x.id === 'a7').isFouledOut);
    p.onOpenAddModal(); p.onNewNumInput(input('99')); p.onNewNameInput(input('新替补')); p.onConfirmAddPlayer();
    assert.strictEqual(p.data.match.onCourt.away.length, 5); assert.ok(p.data.subBench.some((x) => x.number === '99'));
    p.onDeleteEvent(tap({ id: 'a-foul-0', kind: 'event' })); p.onPickSubOut(tap({ id: 'a1' })); p.onPickSubIn(tap({ id: 'a7' }));
    assert.strictEqual(p.data.subInId, 'a7'); p.onConfirmSubstitution(); p.onSelectPlayer(tap({ id: 'a7' })); p.onRecordEvent(tap({ type: 'ftm' }));
    assert.strictEqual(p.data.awayScore, 1); assert.strictEqual(p.data.theme, theme);
  });
});

v2Regression('V2 match staff storage: trim/deduplicate on reads and writes, reject overflow atomically', () => {
  const m = { ...liveFixture(), referees: [' A ', '', 'A'], scorers: [' B ', 'B'] };
  const saved = storage.upsertMatch(m);
  assert.deepStrictEqual(saved.referees, ['A']); assert.deepStrictEqual(storage.getMatchById(m.id).scorers, ['B']);
  const before = clone(storage.getMatches());
  assert.throws(() => storage.upsertMatch({ ...m, referees: ['1', '2', '3', '4'] }), /最多添加 3 名裁判/);
  assert.deepStrictEqual(storage.getMatches(), before);
  wx.setStorageSync('bball_matches_v1', [{ ...m, referees: [' C ', 'C'] }]);
  assert.deepStrictEqual(storage.getMatches()[0].referees, ['C']);
});

// Keep the original 88 groups, then execute the style:v2 cascade gate over every button.
const layoutAudit = require('./layout-support').staticGate(rootDir);
console.log(`✓ Layout A: high-specificity reset, ${layoutAudit.length} WXML buttons in both injection orders, and app-root containment`);
const v3StartGroups = regressionGroups;
regression('V3 structure: clock controls are the final board row immediately after team timeouts', () => {
  const { parseWxml, walk, cssRules, specificity, compare } = require('./layout-support');
  const tree = parseWxml(readSource('pages/match-live/match-live.wxml')), nodes = [];
  walk(tree, n => nodes.push(n));
  const has = (n, cls) => (n.attrs.class || '').split(/\s+/).includes(cls);
  const board = nodes.find(n => has(n, 'board')), rows = board.children.filter(n => n.tag);
  const controls = nodes.find(n => has(n, 'clock-controls'));
  assert.strictEqual(controls.parent, board);
  assert.strictEqual(rows.at(-1), controls);
  assert.ok(has(rows.at(-2), 'timeout-row'));
  assert.deepStrictEqual(controls.children.filter(n => n.tag).map(n => n.attrs.bindtap), ['onStartClock', 'onStopClock']);
  const rule = cssRules(readSource('pages/match-live/match-live.wxss')).find(r => r.selector === '.app-root .clock-controls button.clock-btn');
  assert.ok(rule && compare(specificity(rule.selector), [0, 2, 1]) >= 0);
  for (const [key, value] of Object.entries({ flex: '1 1 0', width: '0', 'min-width': '0', height: '76rpx', 'white-space': 'nowrap' })) assert.strictEqual(rule.props[key], value);
});
regression('V3 structure: right-side quarters and FIBA note share the clock row; undo belongs to event header', () => {
  const { parseWxml, walk } = require('./layout-support');
  const nodes = []; walk(parseWxml(readSource('pages/match-live/match-live.wxml')), n => nodes.push(n));
  const has = (n, cls) => (n.attrs.class || '').split(/\s+/).includes(cls), find = cls => nodes.find(n => has(n, cls));
  assert.strictEqual(find('clock-col').parent, find('clock-row'));
  assert.strictEqual(find('clock-side').parent, find('clock-row'));
  assert.strictEqual(find('clock').parent, find('clock-col'));
  assert.strictEqual(find('clock-status').parent, find('clock-col'));
  assert.strictEqual(find('quarter-pills').parent, find('clock-side'));
  assert.strictEqual(find('q-note').parent, find('clock-side'));
  const undo = nodes.filter(n => n.attrs.bindtap === 'onUndoLast');
  assert.strictEqual(undo.length, 1); assert.strictEqual(undo[0].parent, find('events-head'));
  assert.ok(has(find('events-head').parent, 'action-panel'));
  assert.ok(!find('roster-head').children.some(n => n.attrs?.bindtap === 'onUndoLast'));
  assert.strictEqual(find('sub-btn').parent, find('roster-head'));
});
regression('V3 rendered states: idle, running, stopped, expired and dynamic overtime keep labels and bindings', () => {
  const { fixture, parseWxml, walk } = require('./layout-support'), root = path.join(__dirname, '..');
  for (const theme of ['theme-v1', 'theme-v2']) for (const [variant, label, startDisabled, stopDisabled] of [
    ['idle', '开球', false, true], ['manual', '继续', false, true], ['running', '计时中', true, false], ['expired', '继续', true, true]
  ]) {
    const f = fixture(root, 'match-live', variant, theme), buttons = []; walk(parseWxml(f.html), n => { if (n.tag === 'button' && n.attrs.class.includes('clock-btn')) buttons.push(n); });
    assert.strictEqual(buttons.length, 2);
    assert.ok(buttons[0].children.some(n => n.text?.includes('▶ ' + label)));
    assert.ok(buttons[1].children.some(n => n.text?.includes('⏸ 停表')));
    assert.strictEqual('disabled' in buttons[0].attrs, startDisabled); assert.strictEqual('disabled' in buttons[1].attrs, stopDisabled);
  }
  for (const [variant, quarter] of [['overtime', 'OT2'], ['overtime-long', 'OT12']]) {
    const f = fixture(root, 'match-live', variant, 'theme-v1');
    assert.strictEqual(f.data.match.currentQuarter, quarter); assert.strictEqual(f.data.quarters.at(-1), quarter);
    assert.strictEqual(f.data.quarters.length, 5); assert.ok(f.html.includes('data-quarter="' + quarter + '"'));
  }
});
const countdownStartGroups = regressionGroups;
v2Regression('Timeout pure functions: 60/10 constants, four states, ceil deadline, formatting and immutable inputs', ({ now }) => {
  assert.strictEqual(stats.FIBA_TIMEOUT_SECONDS, 60); assert.strictEqual(stats.FIBA_TIMEOUT_WARN_SECONDS, 10);
  assert.strictEqual(stats.advanceTimeoutCountdown(null).state, 'idle');
  assert.strictEqual(stats.createTimeoutCountdown('invalid', now()).state, 'idle');
  assert.strictEqual(stats.advanceTimeoutCountdown({ side: 'home', endsAt: NaN }).state, 'idle');
  const c = stats.createTimeoutCountdown('home', now(), 'record'), before = clone(c);
  assert.strictEqual(c.text, '01:00');
  for (const [ms, seconds, state] of [[0,60,'counting'],[1,60,'counting'],[49000,11,'counting'],[50000,10,'warning'],[59000,1,'warning'],[60000,0,'expired'],[999999,0,'expired']]) {
    const n = stats.advanceTimeoutCountdown(c, now() + ms);
    assert.strictEqual(n.remainingSec, seconds); assert.strictEqual(n.state, state);
    assert.strictEqual(n.text, stats.formatSeconds(seconds)); assert.strictEqual(n.endsAt, c.endsAt);
  }
  assert.deepStrictEqual(c, before); assert.strictEqual(stats.formatSeconds(-1), '00:00');
});
v2Regression('Timeout page: repeat same/opposite clicks reset deadline, spend quota, and never stack intervals or stale callbacks', ({ advance, timers }) => {
  const p = livePage(); p.onStartClock(); advance(1200); p.onTimeout(tap({ side: 'home' }));
  assert.strictEqual(p.data.match.clock.running, false); assert.strictEqual(p._clockTimer, null); assert.strictEqual(timers.size, 1);
  const stale = [...timers.values()][0].fn, end = p.data.timeoutCountdown.endsAt;
  advance(12000); assert.strictEqual(p.data.timeoutCountdown.text, '00:48');
  p.onTimeout(tap({ side: 'home' })); assert.strictEqual(p.data.timeoutCountdown.text, '01:00'); assert.ok(p.data.timeoutCountdown.endsAt > end);
  assert.strictEqual(p.data.homeTimeout.remaining, 0); assert.strictEqual(timers.size, 1);
  const before = clone(p.data.timeoutCountdown); p.onTimeout(tap({ side: 'home' })); assert.deepStrictEqual(p.data.timeoutCountdown, before);
  p.onTimeout(tap({ side: 'away' })); const current = clone(p.data); stale(); assert.deepStrictEqual(p.data, current);
  assert.strictEqual(p.data.timeoutCountdown.side, 'away'); assert.strictEqual(timers.size, 1);
  assert.strictEqual(p.data.match.timeouts.length, 3); assert.strictEqual(p.data.match.events.length, 0);
  p.onDismissTimeout(); assert.strictEqual(timers.size, 0); assert.strictEqual(p.data.timeoutCountdown.state, 'idle');
  assert.strictEqual(p.data.awayTimeout.remaining, 1); assert.strictEqual(p.data.match.clock.running, false); p.onUnload();
});
v2Regression('Timeout page: warning/expired stop interval and leave main clock stopped until explicit continue', ({ advance, timers }) => {
  const p = livePage(); p.onTimeout(tap({ side: 'home' })); advance(50000);
  assert.strictEqual(p.data.timeoutCountdown.state, 'warning'); assert.strictEqual(p.data.timeoutCountdown.remainingSec, 10);
  advance(10000); assert.strictEqual(p.data.timeoutCountdown.state, 'expired'); assert.strictEqual(p.data.timeoutCountdown.text, '00:00');
  assert.strictEqual(timers.size, 0); assert.strictEqual(p.data.match.clock.running, false);
  p.onStartClock(); assert.strictEqual(p.data.timeoutCountdown.state, 'idle'); assert.strictEqual(p.data.match.clock.running, true); assert.strictEqual(timers.size, 1); p.onUnload();
});
v2Regression('Timeout lifecycle: hide/show deadline compensation, repeated show, relaunch, background expiry and unloaded callbacks', ({ advance, timers }) => {
  const p = livePage(); p.onTimeout(tap({ side: 'home' })); advance(12500); p.onHide(); assert.strictEqual(timers.size, 0);
  advance(15000); p.onShow(); assert.strictEqual(p.data.timeoutCountdown.remainingSec, 33); assert.strictEqual(timers.size, 1);
  p.onShow(); assert.strictEqual(timers.size, 1); p.onUnload(); assert.strictEqual(timers.size, 0);
  advance(2500); const restored = createTestPage('../pages/match-live/match-live'); restored.onLoad({ id: p.data.matchId }); restored.onShow();
  assert.strictEqual(restored.data.timeoutCountdown.remainingSec, 30); assert.strictEqual(restored.data.match.clock.running, false);
  restored.onHide(); advance(40000); restored.onShow(); assert.strictEqual(restored.data.timeoutCountdown.state, 'expired'); assert.strictEqual(timers.size, 0);
  restored.onUnload(); const before = clone(memoryStore); restored.onTimeout(tap({ side: 'away' })); restored.onDismissTimeout(); assert.deepStrictEqual(memoryStore, before);
});
v2Regression('Timeout cleanup: continue, quarter change, finish and latest timeout undo; unrelated records keep active timer', ({ timers }) => {
  for (const action of ['continue', 'quarter', 'finish', 'undo', 'delete']) {
    const p = livePage(); p.onTimeout(tap({ side: 'home' }));
    if (action === 'continue') p.onStartClock();
    if (action === 'quarter') p.onSwitchQuarter(tap({ quarter: 'Q2' }));
    if (action === 'finish') p.onFinishMatch();
    if (action === 'undo') p.onUndoLast();
    if (action === 'delete') p.onDeleteEvent(tap({ id: p.data.match.timeouts[0].id, kind: 'timeout' }));
    assert.strictEqual(p.data.timeoutCountdown.state, 'idle', action); assert.strictEqual(p._timeoutTimer, null);
    assert.strictEqual(timers.size, action === 'continue' ? 1 : 0); p.onUnload();
  }
  const p = livePage(); p.onTimeout(tap({ side: 'home' })); const older = p.data.match.timeouts[0];
  p.onTimeout(tap({ side: 'away' })); const c = clone(p.data.timeoutCountdown);
  p.onRecordEvent(tap({ type: '2pm' })); p.onUndoLast(); assert.deepStrictEqual(p.data.timeoutCountdown, c);
  p.onDeleteEvent(tap({ id: older.id, kind: 'timeout' })); assert.deepStrictEqual(p.data.timeoutCountdown, c); assert.strictEqual(timers.size, 1); p.onUnload();
});
v2Regression('Timeout guards: finished/no allowance/expired quarter/viewer cannot spend or start timers', ({ timers }) => {
  const p = livePage(); p.data.match.status = 'finished'; storage.upsertMatch(p.data.match);
  p.onTimeout(tap({ side: 'home' })); p.onStartClock(); assert.strictEqual(p.data.match.timeouts.length, 0); assert.strictEqual(timers.size, 0);
  p.data.match.status = 'live'; p.data.match.clock.expired = true; p.data.match.clock.remainingSeconds = 0; p.onTimeout(tap({ side: 'home' })); assert.strictEqual(timers.size, 0);
  p.onSwitchQuarter(tap({ quarter: 'Q2' })); auth.switchToViewer(); const before = clone(memoryStore);
  p.onTimeout(tap({ side: 'home' })); p.onDismissTimeout(); assert.deepStrictEqual(memoryStore, before); assert.strictEqual(timers.size, 0); p.onUnload();
});
regression('Timeout static structure: real tap, semantic tokens, animated red state and UA button specificity', () => {
  const { parseWxml, walk, cssRules, specificity, compare } = require('./layout-support');
  const wxml = readSource('pages/match-live/match-live.wxml'), css = readSource('pages/match-live/match-live.wxss'), app = readSource('app.wxss');
  const nodes = []; walk(parseWxml(wxml), n => nodes.push(n));
  const capsule = nodes.find(n => (n.attrs.class || '').includes('timeout-timer'));
  assert.strictEqual(capsule.attrs.bindtap, 'onDismissTimeout'); assert.strictEqual(capsule.attrs['aria-role'], 'button');
  assert.ok(capsule.attrs['wx:if'].includes("!== 'idle'")); assert.ok(wxml.includes('timeoutCountdown.hint'));
  assert.ok(css.includes('@keyframes timeout-flash') && css.includes('state-warning') && css.includes('ease-in-out infinite'));
  assert.ok(!/#([\da-f]{3,8})\b|rgba?\(|hsla?\(|:\s*(?:red|white|black|transparent)\b/i.test(css.replace(/\/\*[\s\S]*?\*\//g, '')));
  const tokens = cls => [...app.match(new RegExp('\\.' + cls + '\\s*\\{([^}]+)'))[1].matchAll(/(--timeout-[\w-]+):/g)].map(m => m[1]).sort();
  assert.ok(tokens('theme-v1').length >= 12); assert.deepStrictEqual(tokens('theme-v1'), tokens('theme-v2'));
  for (const m of css.matchAll(/var\((--timeout-[\w-]+)\)/g)) assert.ok(tokens('theme-v1').includes(m[1]));
  const rule = cssRules(css).find(r => r.selector === '.app-root .clock-controls button.clock-btn');
  assert.ok(compare(specificity(rule.selector), [0,2,1]) >= 0);
});
console.log(`--- ALL TESTS PASSED (${8 + regressionGroups} total groups; ${regressionGroups - countdownStartGroups} timeout countdown groups) ---`);
