const QUARTERS = ['Q1', 'Q2', 'Q3', 'Q4', 'OT'];
const FOUL_OUT_LIMIT = 5;
const FOUL_OUT_MESSAGE = '该球员已 5 犯离场，请点击换人';
const LAST_TWO_TIMEOUT_MESSAGE = 'FIBA 规则：第 4 节最后 2 分钟最多使用 2 次暂停';
const FIBA_TIMEOUT_SECONDS = 60;
const FIBA_TIMEOUT_WARN_SECONDS = 10;

function formatSeconds(seconds) {
  const s = Math.max(0, Math.floor(Number(seconds) || 0));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}
// The deadline is authoritative, including after a delayed callback or backgrounding.
function advanceTimeoutCountdown(countdown, now = Date.now()) {
  if (!countdown || !['home', 'away'].includes(countdown.side) || !Number.isFinite(countdown.endsAt)) {
    return { side: '', remainingSec: 0, endsAt: 0, recordId: '', state: 'idle', text: '00:00', hint: '' };
  }
  const remainingSec = Math.max(0, Math.min(FIBA_TIMEOUT_SECONDS, Math.ceil((countdown.endsAt - now) / 1000)));
  const state = remainingSec === 0 ? 'expired' : remainingSec <= FIBA_TIMEOUT_WARN_SECONDS ? 'warning' : 'counting';
  return { side: countdown.side, endsAt: countdown.endsAt, recordId: countdown.recordId || '', remainingSec, state,
    text: formatSeconds(remainingSec), hint: state === 'expired' ? '暂停结束 · 点继续开球' : state === 'warning' ? '剩 10 秒 · 准备开球' : '暂停计时 · 轻触胶囊结束' };
}
function createTimeoutCountdown(side, now = Date.now(), recordId = '') {
  return advanceTimeoutCountdown({ side, endsAt: now + FIBA_TIMEOUT_SECONDS * 1000, recordId }, now);
}

function isQuarter(q) {
  return typeof q === 'string' && (/^Q[1-4]$/.test(q) || /^OT(?:[2-9]|[1-9]\d+)?$/.test(q));
}
function quarterOrder(q) {
  return q.startsWith('Q') ? Number(q.slice(1)) : 4 + (Number(q.slice(2)) || 1);
}
function quarterDuration(q) { return /^OT/.test(q) ? 300 : 600; }
function nextQuarter(q) {
  if (!isQuarter(q)) return 'Q1';
  const order = quarterOrder(q) + 1;
  return order <= 4 ? `Q${order}` : order === 5 ? 'OT' : `OT${order - 4}`;
}
function isFouledOut(player) { return !!player && Number(player.pf) >= FOUL_OUT_LIMIT; }
function createClock(quarter = 'Q1', now = Date.now()) {
  return { quarter, remainingSeconds: quarterDuration(quarter), running: false, pauseReason: 'idle', expired: false, updatedAt: now };
}
// updatedAt is a millisecond anchor. Only whole elapsed seconds advance it;
// delayed callbacks and lifecycle saves therefore never lose fractional time.
function advanceClock(clock, now) {
  const next = { ...clock };
  if (!next.running) return next;
  if (now < next.updatedAt) { next.updatedAt = now; return next; }
  const elapsed = Math.max(0, Math.floor((now - next.updatedAt) / 1000));
  next.remainingSeconds = Math.max(0, next.remainingSeconds - elapsed);
  next.updatedAt += elapsed * 1000;
  if (next.remainingSeconds === 0) {
    next.running = false; next.expired = true; next.pauseReason = 'expired';
  }
  return next;
}
function normalizeOnCourt(match, source) {
  const result = {};
  ['home', 'away'].forEach((side) => {
    const players = (side === 'home' ? match.homeTeam : match.awayTeam).players || [];
    const valid = new Set(players.map((p) => p.id));
    const ids = source && Array.isArray(source[side]) ? source[side] : players.slice(0, 5).map((p) => p.id);
    result[side] = [...new Set(ids.filter((id) => typeof id === 'string' && valid.has(id)))].slice(0, 5);
  });
  return result;
}
function normalizeLiveMatch(match, now = Date.now()) {
  const quarter = isQuarter(match.currentQuarter) ? match.currentQuarter : 'Q1';
  const raw = match.clock;
  let clock = createClock(quarter, now);
  if (raw && raw.quarter === quarter && Number.isFinite(raw.remainingSeconds)) {
    const remainingSeconds = Math.max(0, Math.min(quarterDuration(quarter), Math.floor(raw.remainingSeconds)));
    const expired = remainingSeconds === 0;
    clock = { ...clock, remainingSeconds, expired,
      running: raw.running === true && !expired && Number.isFinite(raw.updatedAt) && match.status !== 'finished',
      pauseReason: expired ? 'expired' : (raw.pauseReason || 'idle'),
      updatedAt: Number.isFinite(raw.updatedAt) ? raw.updatedAt : now };
  }
  const onCourt = normalizeOnCourt(match, match.onCourt);
  return { ...match, currentQuarter: quarter, clock, onCourt,
    timeoutCountdown: advanceTimeoutCountdown(match.status === 'finished' ? null : match.timeoutCountdown, now),
    initialOnCourt: normalizeOnCourt(match, match.initialOnCourt || onCourt),
    timeouts: Array.isArray(match.timeouts) ? match.timeouts : [],
    substitutions: Array.isArray(match.substitutions) ? match.substitutions : [] };
}
function timeoutStage(q) { return q === 'Q1' || q === 'Q2' ? 'half1' : q === 'Q3' || q === 'Q4' ? 'half2' : q; }
// FIBA OBR 18.2.5: 2 / 3 / 1, no carry-over; unused third is unavailable
// at Q4 <=120s, even if no previous timeout was taken in the second half.
function getTimeoutState(match, side, quarter = match.currentQuarter || 'Q1', seconds) {
  const clockSeconds = Number.isFinite(seconds) ? seconds : match.clock ? match.clock.remainingSeconds : quarterDuration(quarter);
  const stage = timeoutStage(quarter), quota = stage === 'half1' ? 2 : stage === 'half2' ? 3 : 1;
  const all = (Array.isArray(match.timeouts) ? match.timeouts : []).filter((t) => t && t.teamSide === side && isQuarter(t.quarter));
  const used = all.filter((t) => timeoutStage(t.quarter) === stage).length;
  const lateUsed = all.filter((t) => t.quarter === 'Q4' && Number.isFinite(t.clockSeconds) && t.clockSeconds <= 120).length;
  const inLastTwo = quarter === 'Q4' && clockSeconds <= 120;
  const remaining = Math.max(0, Math.min(quota - used, inLastTwo ? 2 - lateUsed : quota));
  return { quota, used, totalUsed: all.length, remaining, lateUsed, inLastTwo,
    message: inLastTwo && lateUsed >= 2 ? LAST_TWO_TIMEOUT_MESSAGE : remaining === 0 ? 'FIBA 规则：本阶段暂停次数已用完' : '' };
}
function canRecordPlayerEvent(match, playerId, type) {
  const player = computeMatchStats(match).playerMap[playerId];
  if (!player) return { ok: false, message: '球员不在当前阵容，请重新选择' };
  if (isFouledOut(player)) return { ok: false, message: FOUL_OUT_MESSAGE };
  if (!normalizeOnCourt(match, match.onCourt)[player.teamSide].includes(playerId)) return { ok: false, message: '该球员不在场上，请先换人' };
  if (typeof type !== 'string' || !EVENT_MAP[type]) return { ok: false, message: '' };
  if (match.clock && match.clock.expired) return { ok: false, message: '本节时间到，请切换至下一节' };
  return { ok: true, player };
}
function timeline(match) {
  const records = [];
  [['event', match.events], ['timeout', match.timeouts], ['substitution', match.substitutions]].forEach(([kind, list]) => {
    (Array.isArray(list) ? list : []).forEach((record, index) => records.push({ ...(record || {}), kind, index }));
  });
  return records.sort((a, b) => (Number(a.timestamp) || 0) - (Number(b.timestamp) || 0) || (Number(a.sequence) || 0) - (Number(b.sequence) || 0) || a.index - b.index);
}
function nextSequence(match) { return Math.max(0, ...timeline(match).map((r) => Number(r.sequence) || 0)) + 1; }
function substitute(match, side, outId, inId, record) {
  const normalized = normalizeLiveMatch(match, record.timestamp);
  if (!['home', 'away'].includes(side)) throw new Error('请选择有效球队');
  const players = computeMatchStats(normalized).playerMap;
  const incoming = players[inId], outgoing = players[outId], lineup = normalized.onCourt[side];
  if (!outgoing || outgoing.teamSide !== side || !lineup.includes(outId) || !incoming || incoming.teamSide !== side || lineup.includes(inId)) throw new Error('请重新选择换下与换上球员');
  if (isFouledOut(incoming)) throw new Error('该球员已 5 犯（BAN），不可换上场');
  return { ...normalized, onCourt: { ...normalized.onCourt, [side]: lineup.map((id) => id === outId ? inId : id) },
    substitutions: [...normalized.substitutions, { ...record, teamSide: side, outPlayerId: outId, inPlayerId: inId }] };
}
function removeTimelineRecord(match, record) {
  const key = { event: 'events', timeout: 'timeouts', substitution: 'substitutions' }[record.kind];
  if (!key) return match;
  const list = Array.isArray(match[key]) ? match[key] : [];
  const next = { ...match, [key]: list.filter((_, i) => i !== record.index) };
  if (record.kind === 'substitution') {
    const onCourt = normalizeOnCourt(match, match.initialOnCourt);
    timeline(next).filter((r) => r.kind === 'substitution').forEach((r) => {
      const ids = onCourt[r.teamSide];
      if (!ids || !ids.includes(r.outPlayerId) || ids.includes(r.inPlayerId)) throw new Error('后续换人依赖该记录，请先撤销后续换人');
      onCourt[r.teamSide] = ids.map((id) => id === r.outPlayerId ? r.inPlayerId : id);
    });
    next.onCourt = onCourt;
  }
  return next;
}

const EVENT_TYPES = [
  { key: '2pm', label: '2分中', short: '+2', group: 'shot', tone: 'make', points: 2 },
  { key: '2pa_miss', label: '2分不中', short: '2失', group: 'shot', tone: 'miss', points: 0 },
  { key: '3pm', label: '3分中', short: '+3', group: 'shot', tone: 'make', points: 3 },
  { key: '3pa_miss', label: '3分不中', short: '3失', group: 'shot', tone: 'miss', points: 0 },
  { key: 'ftm', label: '罚球中', short: '+1', group: 'shot', tone: 'make', points: 1 },
  { key: 'fta_miss', label: '罚球不中', short: '罚失', group: 'shot', tone: 'miss', points: 0 },
  { key: 'oreb', label: '前场板', short: '前板', group: 'other', tone: 'pos', points: 0 },
  { key: 'dreb', label: '后场板', short: '后板', group: 'other', tone: 'pos', points: 0 },
  { key: 'ast', label: '助攻', short: '助攻', group: 'other', tone: 'pos', points: 0 },
  { key: 'stl', label: '抢断', short: '抢断', group: 'other', tone: 'pos', points: 0 },
  { key: 'blk', label: '盖帽', short: '盖帽', group: 'other', tone: 'pos', points: 0 },
  { key: 'tov', label: '失误', short: '失误', group: 'other', tone: 'neg', points: 0 },
  { key: 'pf', label: '犯规', short: '犯规', group: 'other', tone: 'neg', points: 0 }
];

const EVENT_MAP = EVENT_TYPES.reduce((acc, item) => {
  acc[item.key] = item;
  return acc;
}, Object.create(null));

function createEmptyStatLine() {
  return {
    pts: 0,
    twoPm: 0,
    twoPa: 0,
    tpm: 0,
    tpa: 0,
    fgm: 0,
    fga: 0,
    ftm: 0,
    fta: 0,
    oreb: 0,
    dreb: 0,
    reb: 0,
    ast: 0,
    stl: 0,
    blk: 0,
    tov: 0,
    pf: 0,
    eff: 0,
    fgPct: 0,
    tpPct: 0,
    ftPct: 0,
    fgPctText: '-',
    tpPctText: '-',
    ftPctText: '-'
  };
}

function formatPct(made, attempts) {
  if (!attempts || attempts <= 0) {
    return { value: 0, text: '-' };
  }
  const pct = Number(((made / attempts) * 100).toFixed(1));
  return { value: pct, text: `${pct}%` };
}

function finalizeStatLine(s) {
  s.fgm = s.twoPm + s.tpm;
  s.fga = s.twoPa + s.tpa;
  s.pts = s.twoPm * 2 + s.tpm * 3 + s.ftm;
  s.reb = s.oreb + s.dreb;

  const fgMiss = s.fga - s.fgm;
  const ftMiss = s.fta - s.ftm;
  // NBA/FIBA standard Efficiency (EFF)
  s.eff = s.pts + s.reb + s.ast + s.stl + s.blk - fgMiss - ftMiss - s.tov;

  const fg = formatPct(s.fgm, s.fga);
  const tp = formatPct(s.tpm, s.tpa);
  const ft = formatPct(s.ftm, s.fta);

  s.fgPct = fg.value;
  s.fgPctText = fg.text;
  s.tpPct = tp.value;
  s.tpPctText = tp.text;
  s.ftPct = ft.value;
  s.ftPctText = ft.text;
  return s;
}

function applyEventToStatLine(stat, type) {
  switch (type) {
    case '2pm':
      stat.twoPm += 1;
      stat.twoPa += 1;
      break;
    case '2pa_miss':
      stat.twoPa += 1;
      break;
    case '3pm':
      stat.tpm += 1;
      stat.tpa += 1;
      break;
    case '3pa_miss':
      stat.tpa += 1;
      break;
    case 'ftm':
      stat.ftm += 1;
      stat.fta += 1;
      break;
    case 'fta_miss':
      stat.fta += 1;
      break;
    case 'oreb':
      stat.oreb += 1;
      break;
    case 'dreb':
      stat.dreb += 1;
      break;
    case 'ast':
      stat.ast += 1;
      break;
    case 'stl':
      stat.stl += 1;
      break;
    case 'blk':
      stat.blk += 1;
      break;
    case 'tov':
      stat.tov += 1;
      break;
    case 'pf':
      stat.pf += 1;
      break;
    default:
      break;
  }
}

function pickTopMvp(candidates) {
  if (!candidates || candidates.length === 0) return null;
  const sorted = [...candidates].sort((a, b) => {
    if (b.eff !== a.eff) return b.eff - a.eff;
    if (b.pts !== a.pts) return b.pts - a.pts;
    if (b.reb !== a.reb) return b.reb - a.reb;
    if (b.ast !== a.ast) return b.ast - a.ast;
    return 0;
  });
  return sorted[0];
}

function formatClockTime(timestamp) {
  if (!timestamp) return '';
  const d = new Date(timestamp);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

function computeMatchStats(match) {
  const homeTeamStats = createEmptyStatLine();
  const awayTeamStats = createEmptyStatLine();

  const quarterScores = {};
  const quarterFouls = {};
  QUARTERS.forEach((q) => {
    quarterScores[q] = { home: 0, away: 0 };
    quarterFouls[q] = { home: 0, away: 0 };
  });

  const playerMap = Object.create(null);
  const homePlayers = (match.homeTeam.players || []).map((p) => {
    const obj = {
      ...p,
      teamSide: 'home',
      teamName: match.homeTeam.name,
      ...createEmptyStatLine()
    };
    playerMap[p.id] = obj;
    return obj;
  });

  const awayPlayers = (match.awayTeam.players || []).map((p) => {
    const obj = {
      ...p,
      teamSide: 'away',
      teamName: match.awayTeam.name,
      ...createEmptyStatLine()
    };
    playerMap[p.id] = obj;
    return obj;
  });

  const events = Array.isArray(match.events) ? match.events : [];
  let hasOt = match.currentQuarter === 'OT';

  const enrichedEvents = [];
  const activePlayerIds = new Set();

  events.forEach((ev) => {
    if (!ev || typeof ev !== 'object') return;
    if (typeof ev.type !== 'string' || typeof ev.playerId !== 'string' || !ev.playerId) return;
    const meta = EVENT_MAP[ev.type];
    if (!meta) return;

    const pStat = playerMap[ev.playerId];
    // Only roster-backed events count; the player's team is authoritative.
    if (!pStat) return;
    const teamSide = pStat.teamSide;
    activePlayerIds.add(pStat.id);

    const q = isQuarter(ev.quarter) ? ev.quarter : 'Q1';
    if (!quarterScores[q]) { quarterScores[q] = { home: 0, away: 0 }; quarterFouls[q] = { home: 0, away: 0 }; }
    if (q.startsWith('OT')) hasOt = true;

    const teamStat = teamSide === 'home' ? homeTeamStats : awayTeamStats;

    applyEventToStatLine(pStat, ev.type);
    applyEventToStatLine(teamStat, ev.type);

    if (meta.points > 0) {
      quarterScores[q][teamSide] += meta.points;
    }
    if (ev.type === 'pf') {
      quarterFouls[q][teamSide] += 1;
    }

    enrichedEvents.push({
      ...ev,
      quarter: q,
      teamSide,
      teamName: teamSide === 'home' ? match.homeTeam.name : match.awayTeam.name,
      playerName: pStat.name,
      playerNumber: pStat.number,
      label: meta.label,
      short: meta.short,
      tone: meta.tone,
      points: meta.points,
      timeText: formatClockTime(ev.timestamp)
    });
  });

  homePlayers.forEach((p) => { finalizeStatLine(p); p.isFouledOut = isFouledOut(p); });
  awayPlayers.forEach((p) => { finalizeStatLine(p); p.isFouledOut = isFouledOut(p); });
  finalizeStatLine(homeTeamStats);
  finalizeStatLine(awayTeamStats);

  const sortPlayers = (arr) =>
    [...arr].sort((a, b) => {
      if (b.pts !== a.pts) return b.pts - a.pts;
      if (b.eff !== a.eff) return b.eff - a.eff;
      return Number(a.number || 999) - Number(b.number || 999);
    });

  const sortedHomePlayers = sortPlayers(homePlayers);
  const sortedAwayPlayers = sortPlayers(awayPlayers);
  const allPlayers = [...sortedHomePlayers, ...sortedAwayPlayers];

  const winnerSide =
    homeTeamStats.pts > awayTeamStats.pts
      ? 'home'
      : awayTeamStats.pts > homeTeamStats.pts
        ? 'away'
        : 'tie';

  const mvpCandidates =
    winnerSide === 'home'
      ? sortedHomePlayers
      : winnerSide === 'away'
        ? sortedAwayPlayers
        : allPlayers;

  const winnerMvp = pickTopMvp(mvpCandidates.filter((p) => activePlayerIds.has(p.id)));
  const overallMvp = pickTopMvp(allPlayers.filter((p) => activePlayerIds.has(p.id)));

  const extraQuarters = Object.keys(quarterScores).filter((q) => /^OT\d/.test(q));
  if (isQuarter(match.currentQuarter) && /^OT\d/.test(match.currentQuarter) && !extraQuarters.includes(match.currentQuarter)) extraQuarters.push(match.currentQuarter);
  extraQuarters.forEach((q) => { if (!quarterScores[q]) { quarterScores[q] = { home: 0, away: 0 }; quarterFouls[q] = { home: 0, away: 0 }; } });
  const activeQuarters = [...(hasOt || extraQuarters.length ? QUARTERS : QUARTERS.slice(0, 4)), ...extraQuarters.sort((a, b) => quarterOrder(a) - quarterOrder(b))];
  const quarterList = activeQuarters.map((q) => ({
    quarter: q,
    home: quarterScores[q].home,
    away: quarterScores[q].away
  }));

  return {
    homeScore: homeTeamStats.pts,
    awayScore: awayTeamStats.pts,
    winnerSide,
    homeTeamStats,
    awayTeamStats,
    homePlayers: sortedHomePlayers,
    awayPlayers: sortedAwayPlayers,
    allPlayers,
    playerMap,
    quarterScores,
    quarterFouls,
    quarterList,
    mvp: winnerMvp,
    overallMvp,
    recentEvents: enrichedEvents.reverse(),
    totalEvents: events.length
  };
}

const LEADERBOARD_METRICS = [
  { key: 'pts', label: '得分', unit: '分', isPct: false },
  { key: 'eff', label: '效率(EFF)', unit: '', isPct: false },
  { key: 'reb', label: '篮板', unit: '板', isPct: false },
  { key: 'ast', label: '助攻', unit: '助', isPct: false },
  { key: 'fgPct', label: '投篮%', unit: '%', isPct: true, minAttemptsKey: 'fga', minAttempts: 5, attemptName: '投篮出手' },
  { key: 'tpPct', label: '三分%', unit: '%', isPct: true, minAttemptsKey: 'tpa', minAttempts: 3, attemptName: '三分出手' },
  { key: 'ftPct', label: '罚球%', unit: '%', isPct: true, minAttemptsKey: 'fta', minAttempts: 3, attemptName: '罚球出手' },
  { key: 'stl', label: '抢断', unit: '断', isPct: false },
  { key: 'blk', label: '盖帽', unit: '帽', isPct: false }
];

function computeLeaderboard(matches, options = {}) {
  const metricKey = options.metric || 'pts';
  const mode = options.mode || 'avg'; // 'avg' | 'total'
  const metricMeta = LEADERBOARD_METRICS.find((m) => m.key === metricKey) || LEADERBOARD_METRICS[0];

  const aggMap = {};

  (matches || []).forEach((match) => {
    const computed = computeMatchStats(match);
    computed.allPlayers.forEach((p) => {
      const key = p.rosterPlayerId
        ? `roster::${p.rosterPlayerId}`
        : `adhoc::${(p.teamName || '').trim()}::${(p.name || '').trim()}`;

      if (!aggMap[key]) {
        aggMap[key] = {
          key,
          name: p.name,
          number: p.number,
          teamName: p.teamName,
          gp: 0,
          ...createEmptyStatLine(),
          gameLogs: []
        };
      }

      const rec = aggMap[key];
      rec.gp += 1;
      rec.name = p.name;
      rec.number = p.number;
      rec.teamName = p.teamName;

      rec.twoPm += p.twoPm;
      rec.twoPa += p.twoPa;
      rec.tpm += p.tpm;
      rec.tpa += p.tpa;
      rec.ftm += p.ftm;
      rec.fta += p.fta;
      rec.oreb += p.oreb;
      rec.dreb += p.dreb;
      rec.ast += p.ast;
      rec.stl += p.stl;
      rec.blk += p.blk;
      rec.tov += p.tov;
      rec.pf += p.pf;

      rec.gameLogs.push({
        matchId: match.id,
        date: match.date,
        opponent: p.teamSide === 'home' ? match.awayTeam.name : match.homeTeam.name,
        scoreText: `${computed.homeScore}:${computed.awayScore}`,
        pts: p.pts,
        reb: p.reb,
        oreb: p.oreb,
        dreb: p.dreb,
        ast: p.ast,
        stl: p.stl,
        blk: p.blk,
        tov: p.tov,
        pf: p.pf,
        eff: p.eff,
        fgText: `${p.fgm}/${p.fga}`,
        tpText: `${p.tpm}/${p.tpa}`,
        ftText: `${p.ftm}/${p.fta}`
      });
    });
  });

  const allPlayers = Object.values(aggMap).map((rec) => {
    finalizeStatLine(rec);
    const gp = rec.gp || 1;
    rec.avgPts = Number((rec.pts / gp).toFixed(1));
    rec.avgReb = Number((rec.reb / gp).toFixed(1));
    rec.avgOreb = Number((rec.oreb / gp).toFixed(1));
    rec.avgDreb = Number((rec.dreb / gp).toFixed(1));
    rec.avgAst = Number((rec.ast / gp).toFixed(1));
    rec.avgStl = Number((rec.stl / gp).toFixed(1));
    rec.avgBlk = Number((rec.blk / gp).toFixed(1));
    rec.avgTov = Number((rec.tov / gp).toFixed(1));
    rec.avgPf = Number((rec.pf / gp).toFixed(1));
    rec.avgEff = Number((rec.eff / gp).toFixed(1));
    return rec;
  });

  const getSortValue = (rec) => {
    if (metricMeta.isPct) {
      return rec[metricKey];
    }
    if (mode === 'total') {
      return rec[metricKey];
    }
    const avgKeyMap = {
      pts: 'avgPts',
      eff: 'avgEff',
      reb: 'avgReb',
      ast: 'avgAst',
      stl: 'avgStl',
      blk: 'avgBlk'
    };
    return rec[avgKeyMap[metricKey] || 'avgPts'];
  };

  let filtered = allPlayers;
  let thresholdNote = '';

  if (metricMeta.isPct) {
    filtered = allPlayers.filter((rec) => rec[metricMeta.minAttemptsKey] >= metricMeta.minAttempts);
    thresholdNote = `上榜门槛：累计${metricMeta.attemptName} ≥ ${metricMeta.minAttempts} 次`;
  }

  const ranked = filtered
    .sort((a, b) => {
      const diff = getSortValue(b) - getSortValue(a);
      if (diff !== 0) return diff;
      if (b.eff !== a.eff) return b.eff - a.eff;
      return b.pts - a.pts;
    })
    .map((rec, idx) => {
      const val = getSortValue(rec);
      const displayValue = metricMeta.isPct ? `${val.toFixed(1)}%` : mode === 'total' ? `${val}` : val.toFixed(1);
      let subStat = '';
      if (metricMeta.key === 'fgPct') {
        subStat = `${rec.fgm}/${rec.fga} · 场均${rec.avgPts}分`;
      } else if (metricMeta.key === 'tpPct') {
        subStat = `${rec.tpm}/${rec.tpa} · 场均${rec.avgPts}分`;
      } else if (metricMeta.key === 'ftPct') {
        subStat = `${rec.ftm}/${rec.fta} · 场均${rec.avgPts}分`;
      } else if (mode === 'total') {
        subStat = `${rec.pts}分 ${rec.reb}板 ${rec.ast}助 · EFF ${rec.eff}`;
      } else {
        subStat = `场均 ${rec.avgPts}分 ${rec.avgReb}板 ${rec.avgAst}助 · EFF ${rec.avgEff}`;
      }
      return {
        ...rec,
        rank: idx + 1,
        displayValue,
        subStat
      };
    });

  return {
    list: ranked,
    metricMeta,
    thresholdNote,
    totalPlayers: allPlayers.length
  };
}

function formatTextReport(match, computed) {
  const lines = ['🏀 CUIT 篮球数据记录 · 本场战报'];
  lines.push(`🏀 【${match.homeTeam.name} ${computed.homeScore} : ${computed.awayScore} ${match.awayTeam.name}】`);
  lines.push(`📅 日期：${match.date}${match.title ? ` · ${match.title}` : ''}`);

  const qLine = computed.quarterList.map((q) => `${q.quarter} ${q.home}-${q.away}`).join(' | ');
  lines.push(`⏱ 节次：${qLine}`);

  if (computed.mvp) {
    const m = computed.mvp;
    lines.push(
      `🏆 本场MVP：${m.teamName} #${m.number} ${m.name}（${m.pts}分 ${m.reb}板 ${m.ast}助，投篮${m.fgm}/${m.fga}，EFF ${m.eff}）`
    );
  } else {
    lines.push('🏆 本场MVP：暂无有效球员统计，暂不评选');
  }

  const formatTeamBlock = (name, stats, players) => {
    lines.push('');
    lines.push(`【${name}】${stats.pts}分 | 投篮${stats.fgPctText} | 三分${stats.tpPctText} | 篮板${stats.reb}(前${stats.oreb}/后${stats.dreb}) | 助攻${stats.ast}`);
    players.slice(0, 6).forEach((p) => {
      lines.push(
        `  #${p.number} ${p.name}：${p.pts}分 ${p.reb}板(${p.oreb}前/${p.dreb}后) ${p.ast}助 ${p.stl}断 ${p.blk}帽 | ${p.fgm}/${p.fga} | EFF ${p.eff}`
      );
    });
  };

  formatTeamBlock(match.homeTeam.name, computed.homeTeamStats, computed.homePlayers);
  formatTeamBlock(match.awayTeam.name, computed.awayTeamStats, computed.awayPlayers);

  return lines.join('\n');
}

function computePlayerProfileStats(matches, query = {}) {
  const { rosterPlayerId, playerName, teamName } = query;
  const agg = {
    gp: 0,
    wins: 0,
    losses: 0,
    ties: 0,
    mvpCount: 0,
    ...createEmptyStatLine(),
    careerHighs: {
      pts: 0,
      reb: 0,
      ast: 0,
      eff: 0,
      tpm: 0
    },
    gameLogs: []
  };

  (matches || []).forEach((match) => {
    const computed = computeMatchStats(match);
    const matched = computed.allPlayers.find((p) => {
      if (rosterPlayerId && p.rosterPlayerId === rosterPlayerId) return true;
      if (
        !rosterPlayerId &&
        playerName &&
        p.name === playerName &&
        (!teamName || p.teamName === teamName)
      ) {
        return true;
      }
      return false;
    });

    if (!matched) return;

    agg.gp += 1;
    agg.twoPm += matched.twoPm;
    agg.twoPa += matched.twoPa;
    agg.tpm += matched.tpm;
    agg.tpa += matched.tpa;
    agg.ftm += matched.ftm;
    agg.fta += matched.fta;
    agg.oreb += matched.oreb;
    agg.dreb += matched.dreb;
    agg.ast += matched.ast;
    agg.stl += matched.stl;
    agg.blk += matched.blk;
    agg.tov += matched.tov;
    agg.pf += matched.pf;

    if (matched.pts > agg.careerHighs.pts) agg.careerHighs.pts = matched.pts;
    if (matched.reb > agg.careerHighs.reb) agg.careerHighs.reb = matched.reb;
    if (matched.ast > agg.careerHighs.ast) agg.careerHighs.ast = matched.ast;
    if (matched.eff > agg.careerHighs.eff) agg.careerHighs.eff = matched.eff;
    if (matched.tpm > agg.careerHighs.tpm) agg.careerHighs.tpm = matched.tpm;

    let result = '平';
    if (computed.winnerSide === matched.teamSide) {
      result = '胜';
      agg.wins += 1;
    } else if (computed.winnerSide === 'tie') {
      result = '平';
      agg.ties += 1;
    } else {
      result = '负';
      agg.losses += 1;
    }

    const isMvp = Boolean(computed.mvp && computed.mvp.id === matched.id);
    if (isMvp) agg.mvpCount += 1;

    agg.gameLogs.push({
      matchId: match.id,
      title: match.title || `${match.homeTeam.name} vs ${match.awayTeam.name}`,
      date: match.date,
      opponent: matched.teamSide === 'home' ? match.awayTeam.name : match.homeTeam.name,
      scoreText: `${computed.homeScore}:${computed.awayScore}`,
      result,
      isMvp,
      pts: matched.pts,
      reb: matched.reb,
      oreb: matched.oreb,
      dreb: matched.dreb,
      ast: matched.ast,
      stl: matched.stl,
      blk: matched.blk,
      tov: matched.tov,
      pf: matched.pf,
      eff: matched.eff,
      fgText: `${matched.fgm}/${matched.fga}`,
      tpText: `${matched.tpm}/${matched.tpa}`,
      ftText: `${matched.ftm}/${matched.fta}`
    });
  });

  finalizeStatLine(agg);

  const gp = agg.gp || 0;
  agg.avgPts = gp ? Number((agg.pts / gp).toFixed(1)) : 0;
  agg.avgReb = gp ? Number((agg.reb / gp).toFixed(1)) : 0;
  agg.avgOreb = gp ? Number((agg.oreb / gp).toFixed(1)) : 0;
  agg.avgDreb = gp ? Number((agg.dreb / gp).toFixed(1)) : 0;
  agg.avgAst = gp ? Number((agg.ast / gp).toFixed(1)) : 0;
  agg.avgStl = gp ? Number((agg.stl / gp).toFixed(1)) : 0;
  agg.avgBlk = gp ? Number((agg.blk / gp).toFixed(1)) : 0;
  agg.avgTov = gp ? Number((agg.tov / gp).toFixed(1)) : 0;
  agg.avgEff = gp ? Number((agg.eff / gp).toFixed(1)) : 0;
  agg.winRateText = gp ? `${Math.round((agg.wins / gp) * 100)}%` : '-';

  return agg;
}

function parseScheduleTimestamp(dateStr, timeStr) {
  if (!/^\d{4}-\d{1,2}-\d{1,2}$/.test(String(dateStr || ''))) return 0;
  const time = String(timeStr || '19:30');
  if (!/^\d{1,2}:\d{2}$/.test(time)) return 0;
  const [year, month, day] = String(dateStr).split('-').map(Number);
  const [hh, mm] = time.split(':').map(Number);
  const date = new Date(year, month - 1, day, hh, mm, 0, 0);
  // Reject invalid dates/times instead of allowing Date to roll them forward.
  if (
    !Number.isFinite(date.getTime()) ||
    date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day ||
    date.getHours() !== hh || date.getMinutes() !== mm
  ) return 0;
  return date.getTime();
}

function formatScheduleCountdown(dateStr, timeStr, nowMs = Date.now()) {
  const ts = parseScheduleTimestamp(dateStr, timeStr);
  if (!ts) {
    return {
      timestamp: 0,
      isPast: false,
      badgeType: 'pending',
      countdownText: '待定时间'
    };
  }

  const diff = ts - nowMs;
  if (diff > 0) {
    const dayMs = 24 * 60 * 60 * 1000;
    const hourMs = 60 * 60 * 1000;
    const minMs = 60 * 1000;

    const days = Math.floor(diff / dayMs);
    const hours = Math.floor((diff % dayMs) / hourMs);
    const mins = Math.floor((diff % hourMs) / minMs);

    if (days >= 1) {
      return {
        timestamp: ts,
        isPast: false,
        badgeType: days <= 1 ? 'soon' : 'upcoming',
        countdownText: hours > 0 ? `距离开打还有 ${days}天 ${hours}小时` : `距离开打还有 ${days}天`
      };
    }
    if (hours >= 1) {
      return {
        timestamp: ts,
        isPast: false,
        badgeType: 'soon',
        countdownText: mins > 0 ? `还有 ${hours}小时 ${mins}分钟开打` : `还有 ${hours}小时开打`
      };
    }
    return {
      timestamp: ts,
      isPast: false,
      badgeType: 'urgent',
      countdownText: `即将开打（还有 ${Math.max(1, mins)} 分钟）`
    };
  }

  const overdueMs = -diff;
  if (overdueMs <= 2 * 60 * 60 * 1000) {
    return {
      timestamp: ts,
      isPast: true,
      badgeType: 'ready',
      countdownText: '已到开赛时间，可随时开打'
    };
  }
  return {
    timestamp: ts,
    isPast: true,
    badgeType: 'expired',
    countdownText: '已过预定开赛时间'
  };
}

module.exports = {
  FIBA_TIMEOUT_SECONDS, FIBA_TIMEOUT_WARN_SECONDS, formatSeconds, createTimeoutCountdown, advanceTimeoutCountdown,
  FOUL_OUT_LIMIT, FOUL_OUT_MESSAGE, LAST_TWO_TIMEOUT_MESSAGE, isQuarter, quarterOrder,
  quarterDuration, nextQuarter, isFouledOut, createClock, advanceClock, normalizeOnCourt,
  normalizeLiveMatch, getTimeoutState, canRecordPlayerEvent, timeline, nextSequence,
  substitute, removeTimelineRecord,
  QUARTERS,
  EVENT_TYPES,
  EVENT_MAP,
  LEADERBOARD_METRICS,
  computeMatchStats,
  computeLeaderboard,
  computePlayerProfileStats,
  parseScheduleTimestamp,
  formatScheduleCountdown,
  formatTextReport
};
