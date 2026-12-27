/* =========================================================
   CF MAP VETO · online room client
   ========================================================= */

import { MAPS } from './maps.js';
import {
  PHASES,
  STAGE_ORDER,
  TEAM_IDS,
  actorForPhase,
  countPhaseActions,
  otherTeam,
} from './game-rules.mjs';

/* =========================================================
   Constants
   ========================================================= */

const SESSION_PREFIX = 'cf-map-veto-online:session:';
const LAST_ROOM_KEY = 'cf-map-veto-online:last-room';
const ROOM_CODE_PATTERN = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6}$/;
const ROOM_PARAM = 'room';
const REQUEST_TIMEOUT_MS = 15000;
const FRESH_MAP_MS = 780;

const ICONS = {
  arrow: '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  target: '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="7" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="12" r="2.2" stroke="currentColor" stroke-width="1.8"/><path d="M12 2.5v4M12 17.5v4M2.5 12h4M17.5 12h4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  reset: '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.4-5.7L4 8.7" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M4 4v4.7h4.7" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  plus: '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
  info: '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="1.8"/><path d="M12 11v5M12 8h.01" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M5 12.5l4.2 4.2L19 7" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  close: '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  lock: '<svg class="rps-lock-icon" viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="5" y="10.5" width="14" height="10" rx="2.5" stroke="currentColor" stroke-width="1.8"/><path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><circle cx="12" cy="15.5" r="1.2" fill="currentColor"/></svg>',
  copy: '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="8" y="8" width="11" height="12" rx="2" stroke="currentColor" stroke-width="1.8"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  link: '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M10 13.5a5 5 0 0 0 7.1.4l2.3-2.3a5 5 0 0 0-7.1-7.1l-1.3 1.3" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M14 10.5a5 5 0 0 0-7.1-.4l-2.3 2.3a5 5 0 0 0 7.1 7.1l1.3-1.3" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
};

const RPS_UI = {
  rock: {
    name: '石头',
    beats: '剪刀',
    icon: '<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="currentColor"><rect x="4.9" y="8.5" width="3.4" height="6" rx="1.7"/><rect x="8.8" y="6.6" width="3.4" height="7.9" rx="1.7"/><rect x="12.7" y="6.3" width="3.4" height="8.2" rx="1.7"/><rect x="16.6" y="7.7" width="3.1" height="6.8" rx="1.55"/><rect x="4.4" y="11.4" width="15.3" height="9.5" rx="4.4"/><rect x="6" y="13.4" width="9.4" height="4.4" rx="2.2"/></g><path d="M9.2 15.6h4.8" fill="none" stroke="rgba(9,13,18,.62)" stroke-width="1.3" stroke-linecap="round"/></svg>',
  },
  scissors: {
    name: '剪刀',
    beats: '布',
    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="6" cy="6" r="3"/><path d="M8.12 8.12 12 12"/><path d="M20 4 8.12 15.88"/><circle cx="6" cy="18" r="3"/><path d="M14.8 14.8 20 20"/></svg>',
  },
  paper: {
    name: '布',
    beats: '石头',
    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 11V6a2 2 0 0 0-4 0v5"/><path d="M14 10V4a2 2 0 0 0-4 0v2"/><path d="M10 10.5V6a2 2 0 0 0-4 0v8"/><path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15"/></svg>',
  },
};

const TEAMS = {
  red: {
    id: 'red',
    name: '红方',
    initial: 'R',
    light: '#ff999b',
    color: '#ff6266',
    vars: {
      '--actor-color': '#ff6266',
      '--actor-glow': 'rgba(255, 98, 102, 0.4)',
      '--actor-soft': 'rgba(255, 98, 102, 0.1)',
      '--actor-line': 'rgba(255, 98, 102, 0.36)',
      '--actor-ink': '#ffa0a2',
    },
  },
  blue: {
    id: 'blue',
    name: '蓝方',
    initial: 'B',
    light: '#8dc6ff',
    color: '#4da6ff',
    vars: {
      '--actor-color': '#4da6ff',
      '--actor-glow': 'rgba(77, 166, 255, 0.4)',
      '--actor-soft': 'rgba(77, 166, 255, 0.1)',
      '--actor-line': 'rgba(77, 166, 255, 0.36)',
      '--actor-ink': '#93ccff',
    },
  },
};

const ACCENT_THEME = {
  '--actor-color': '#ff7226',
  '--actor-glow': 'rgba(255, 114, 38, 0.4)',
  '--actor-soft': 'rgba(255, 114, 38, 0.1)',
  '--actor-line': 'rgba(255, 114, 38, 0.34)',
  '--actor-ink': '#ffb079',
};

const STATE_STYLES = {
  red: {
    ink: '#ffa0a2',
    line: 'rgba(255, 98, 102, 0.5)',
    bg: 'rgba(61, 18, 21, 0.74)',
    glow: 'rgba(255, 98, 102, 0.5)',
  },
  blue: {
    ink: '#93ccff',
    line: 'rgba(77, 166, 255, 0.5)',
    bg: 'rgba(12, 38, 64, 0.74)',
    glow: 'rgba(77, 166, 255, 0.5)',
  },
  final: {
    ink: '#ffc47a',
    line: 'rgba(255, 180, 94, 0.55)',
    bg: 'rgba(54, 33, 12, 0.74)',
    glow: 'rgba(255, 160, 64, 0.5)',
  },
};

const STAGES = [
  { label: '猜拳定序', caption: '双方各自出拳，同时揭晓' },
  { label: '首轮禁图', caption: '胜方 2 · 败方 2' },
  { label: '选图一二', caption: '胜方图一 · 败方图二' },
  { label: '再次猜拳', caption: '胜方禁 1 图' },
  { label: '终局禁图', caption: '余下图即图三' },
  { label: '锁定赛果', caption: 'BO3 对阵出炉' },
];

const MAP_BY_ID = new Map(MAPS.map((map) => [map.id, map]));

/* =========================================================
   DOM + runtime state
   ========================================================= */

const dom = {
  body: document.body,
  landingView: document.getElementById('landingView'),
  roomView: document.getElementById('roomView'),
  headerMeta: document.getElementById('headerMeta'),
  headerCreateButton: document.getElementById('headerCreateButton'),
  leaveRoomButton: document.getElementById('leaveRoomButton'),
  createRoomButton: document.getElementById('createRoomButton'),
  joinForm: document.getElementById('joinForm'),
  roomCodeInput: document.getElementById('roomCodeInput'),
  joinRoomButton: document.getElementById('joinRoomButton'),
  joinError: document.getElementById('joinError'),
  recentRoom: document.getElementById('recentRoom'),
  lobby: document.getElementById('lobby'),
  lobbyMapStrip: document.getElementById('lobbyMapStrip'),
  roomBar: document.getElementById('roomBar'),
  waitingView: document.getElementById('waitingView'),
  gameView: document.getElementById('gameView'),
  phaseRail: document.getElementById('phaseRail'),
  arena: document.getElementById('arena'),
  controlPanel: document.getElementById('controlPanel'),
  mapGrid: document.getElementById('mapGrid'),
  poolStats: document.getElementById('poolStats'),
  poolFootText: document.getElementById('poolFootText'),
  resultView: document.getElementById('resultView'),
  rpsDialog: document.getElementById('rpsDialog'),
  confirmDialog: document.getElementById('confirmDialog'),
  toastRegion: document.getElementById('toastRegion'),
};

let currentView = 'lobby';
let connection = 'offline';
let session = null;
let serverState = null;
let eventSource = null;
let probeTimer = null;
let actionLock = false;
let navBusy = false;
let joinBusy = false;
let freshIds = new Set();
let freshTimer = null;
let toastTimer = null;
let toastCleanupTimer = null;
let copiedTimer = null;
let rpsAutoOpenedFor = null;
let renderedRpsKey = '';
let opponentSeenOnline = false;

/* =========================================================
   Tiny helpers
   ========================================================= */

function pad2(value) {
  return String(value).padStart(2, '0');
}

function pickLabel(index) {
  return { 1: '一', 2: '二', 3: '三' }[index] || '';
}

function teamName(teamId) {
  return TEAMS[teamId]?.name || '';
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function sleep(ms) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function normalizeCodeInput(value) {
  const raw = String(value || '').trim();
  const linkMatch = raw.match(/[?&]room=([A-Za-z0-9]{6})/);
  const source = linkMatch ? linkMatch[1] : raw;
  return source.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
}

function readStoredSession(code) {
  try {
    const raw = localStorage.getItem(SESSION_PREFIX + code);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      parsed.code === code &&
      typeof parsed.token === 'string' &&
      parsed.token.length >= 16 &&
      TEAM_IDS.includes(parsed.seat)
    ) {
      return parsed;
    }
  } catch {
    // ignore corrupted or unavailable storage
  }
  return null;
}

function storeSession(nextSession) {
  session = nextSession;
  try {
    localStorage.setItem(SESSION_PREFIX + nextSession.code, JSON.stringify(nextSession));
    localStorage.setItem(LAST_ROOM_KEY, nextSession.code);
  } catch {
    // Private mode / blocked storage: the live session still works in memory.
  }
}

function clearStoredSession(code) {
  try {
    localStorage.removeItem(SESSION_PREFIX + code);
    if (localStorage.getItem(LAST_ROOM_KEY) === code) {
      localStorage.removeItem(LAST_ROOM_KEY);
    }
  } catch {
    // ignore
  }
}

function getLastRoomSession() {
  try {
    const code = localStorage.getItem(LAST_ROOM_KEY);
    if (!code || !ROOM_CODE_PATTERN.test(code)) return null;
    const stored = readStoredSession(code);
    return stored ? stored.code : null;
  } catch {
    return null;
  }
}

function inviteUrl(code) {
  const url = new URL(window.location.href);
  url.search = '';
  url.hash = '';
  url.searchParams.set(ROOM_PARAM, code);
  return url.toString();
}

function setRoomUrl(code) {
  try {
    const url = new URL(window.location.href);
    url.searchParams.set(ROOM_PARAM, code);
    window.history.replaceState(null, '', url.toString());
  } catch {
    // ignore
  }
}

function clearRoomUrl() {
  try {
    const url = new URL(window.location.href);
    url.searchParams.delete(ROOM_PARAM);
    window.history.replaceState(null, '', url.toString());
  } catch {
    // ignore
  }
}

/* =========================================================
   Network
   ========================================================= */

class ApiError extends Error {
  constructor(message, status = 0, code = 'NETWORK_ERROR') {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

async function api(path, { method = 'GET', body } = {}) {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(path, {
      method,
      cache: 'no-store',
      credentials: 'same-origin',
      headers: body === undefined
        ? { Accept: 'application/json' }
        : { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
    });

    let payload = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }

    if (!response.ok) {
      if (payload?.error?.message) {
        throw new ApiError(payload.error.message, response.status, payload.error.code);
      }
      throw new ApiError(
        response.status >= 500 ? '服务器暂时出了点问题，请稍后再试' : '请求失败，请稍后重试',
        response.status,
        'HTTP_ERROR',
      );
    }

    return payload;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (error?.name === 'AbortError') {
      throw new ApiError('请求超时，请检查网络后重试', 0, 'TIMEOUT');
    }
    throw new ApiError('无法连接服务器，请检查网络后重试', 0, 'NETWORK_ERROR');
  } finally {
    window.clearTimeout(timeout);
  }
}

/* =========================================================
   Views, header, landing
   ========================================================= */

function applyView(view, { scroll = true } = {}) {
  currentView = view;
  dom.body.dataset.view = view;
  dom.landingView.hidden = view !== 'lobby';
  dom.roomView.hidden = view !== 'room';
  dom.headerCreateButton.hidden = view === 'room';
  dom.leaveRoomButton.hidden = view !== 'room';
  renderHeader();

  if (scroll) window.scrollTo(0, 0);
}

function renderHeader() {
  if (currentView === 'room' && session && serverState) {
    dom.headerMeta.innerHTML = `
      <span class="header-meta__live"><i></i>房间对战</span>
      <span>房间 ${escapeHtml(serverState.code)}</span>
      <span>你是${teamName(serverState.you)}</span>
    `;
  } else if (currentView === 'room' && session) {
    dom.headerMeta.innerHTML = `
      <span class="header-meta__live"><i></i>线上联机</span>
      <span>房间 ${escapeHtml(session.code)}</span>
    `;
  } else {
    dom.headerMeta.innerHTML = `
      <span class="header-meta__live"><i></i>线上联机</span>
      <span>房间制</span>
      <span>BO3</span>
      <span>五禁三选</span>
    `;
  }
}

function renderLandingMapStrip() {
  dom.lobbyMapStrip.innerHTML = MAPS.map((map) => `
    <span class="pool-chip theme-${map.theme}" data-map-id="${map.id}">
      <img class="pool-chip__img" src="${map.image}" alt="${map.imageAlt}" width="260" height="95" draggable="false" decoding="async">
      <span class="pool-chip__caption">
        <span class="pool-chip__name"><i>${pad2(map.index)}</i><b>${map.name}</b></span>
        ${map.tag ? `<small>${map.tag}</small>` : ''}
      </span>
    </span>
  `).join('');
}

function renderRecentRoom() {
  if (currentView !== 'lobby') {
    dom.recentRoom.hidden = true;
    return;
  }
  const code = getLastRoomSession();
  if (!code) {
    dom.recentRoom.hidden = true;
    dom.recentRoom.innerHTML = '';
    return;
  }
  dom.recentRoom.hidden = false;
  dom.recentRoom.innerHTML = `
    <span>上次未离开的房间</span>
    <button type="button" class="recent-room__button" data-action="resume-room" data-code="${escapeHtml(code)}">
      <strong>${escapeHtml(code)}</strong><span>返回对局${ICONS.arrow}</span>
    </button>
  `;
}

function renderLanding() {
  renderLandingMapStrip();
  renderRecentRoom();
}

function showJoinError(message, { focus = true, fromLink = false } = {}) {
  dom.joinError.textContent = message;
  dom.joinError.hidden = false;
  if (focus) {
    dom.roomCodeInput.focus({ preventScroll: true });
    dom.roomCodeInput.select();
  }
  if (fromLink) {
    dom.lobby.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

function clearJoinError() {
  dom.joinError.hidden = true;
  dom.joinError.textContent = '';
}

function setJoinBusy(value) {
  joinBusy = value;
  dom.roomCodeInput.disabled = value;
  dom.joinRoomButton.disabled = value;
  const label = dom.joinRoomButton.querySelector('span');
  if (label) label.textContent = value ? '正在加入…' : '加入房间';
}

function setNavBusy(value) {
  navBusy = value;
  for (const button of [dom.headerCreateButton, dom.createRoomButton]) {
    if (!button) continue;
    button.disabled = value;
    const label = button.querySelector('span');
    if (label) label.textContent = value ? '正在创建…' : '创建房间';
  }
}

/* =========================================================
   Session lifecycle + SSE
   ========================================================= */

function closeEvents() {
  if (probeTimer !== null) {
    window.clearTimeout(probeTimer);
    probeTimer = null;
  }
  if (eventSource) {
    eventSource.onopen = null;
    eventSource.onerror = null;
    eventSource.close();
    eventSource = null;
  }
}

function setConnection(next) {
  if (connection === next) return;
  connection = next;
  updateConnectionPill();
}

function connectionCopy() {
  switch (connection) {
    case 'online':
      return { label: '实时同步', cls: 'is-online' };
    case 'connecting':
      return { label: '连接中…', cls: 'is-connecting' };
    case 'reconnecting':
      return { label: '重连中…', cls: 'is-reconnecting' };
    default:
      return { label: '未连接', cls: 'is-offline' };
  }
}

function updateConnectionPill() {
  const pill = document.getElementById('connectionPill');
  if (!pill) return;
  const copy = connectionCopy();
  pill.className = `connection-pill ${copy.cls}`;
  pill.innerHTML = `<i></i>${copy.label}`;
}

function connectStream() {
  if (!session) return;
  closeEvents();
  setConnection('connecting');

  const url = `/api/rooms/${encodeURIComponent(session.code)}/events?token=${encodeURIComponent(session.token)}`;
  const source = new EventSource(url);
  eventSource = source;

  source.onopen = () => {
    if (eventSource !== source || !session) return;
    setConnection('online');
  };

  source.addEventListener('state', (event) => {
    if (eventSource !== source || !session) return;
    try {
      const next = JSON.parse(event.data);
      setConnection('online');
      applyState(next);
    } catch {
      // Ignore malformed frames; the next authoritative snapshot will replace state.
    }
  });

  source.onerror = () => {
    if (eventSource !== source || !session) return;
    if (connection !== 'reconnecting') setConnection('reconnecting');
    scheduleProbe();
  };
}

function scheduleProbe(delay = 1800) {
  if (probeTimer !== null || !session) return;
  const current = session;
  probeTimer = window.setTimeout(() => {
    probeTimer = null;
    void probeSession(current);
  }, delay);
}

async function probeSession(expectedSession) {
  if (!session || session !== expectedSession) return;
  try {
    const data = await api(
      `/api/rooms/${encodeURIComponent(expectedSession.code)}/state?token=${encodeURIComponent(expectedSession.token)}`,
    );
    if (!session || session !== expectedSession) return;
    applyState(data.state);
    setConnection('online');
    if (!eventSource || eventSource.readyState === EventSource.CLOSED) {
      connectStream();
    }
  } catch (error) {
    if (!session || session !== expectedSession) return;
    if (error instanceof ApiError && (error.status === 401 || error.status === 404)) {
      handleSessionLost(error.message);
      return;
    }
    if (connection === 'reconnecting') scheduleProbe(2600);
  }
}

function enterRoom(payload) {
  if (!payload || !payload.code || !payload.token || !payload.state) {
    throw new ApiError('服务器返回了无法识别的房间数据', 500, 'BAD_RESPONSE');
  }

  closeEvents();
  freshIds.clear();
  rpsAutoOpenedFor = null;
  renderedRpsKey = '';
  opponentSeenOnline = false;
  serverState = null;
  connection = 'offline';
  storeSession({
    code: payload.code,
    token: payload.token,
    seat: payload.seat || payload.state.you,
  });
  setRoomUrl(payload.code);
  applyView('room', { scroll: true });
  applyState(payload.state, { force: true });
  connectStream();
}

async function createRoom() {
  if (navBusy) return;
  setNavBusy(true);
  clearJoinError();
  try {
    const payload = await api('/api/rooms', { method: 'POST', body: {} });
    if (session) closeEvents();
    enterRoom(payload);
  } catch (error) {
    showToast(error.message || '创建房间失败，请稍后重试', 'error');
  } finally {
    setNavBusy(false);
  }
}

async function joinRoomByCode(rawCode, { fromLink = false } = {}) {
  if (joinBusy || navBusy) return;
  const code = normalizeCodeInput(rawCode);
  if (!ROOM_CODE_PATTERN.test(code)) {
    showJoinError('请输入 6 位房间码，或粘贴完整的邀请链接', { fromLink });
    return;
  }

  dom.roomCodeInput.value = code;
  clearJoinError();
  setJoinBusy(true);

  try {
    const stored = readStoredSession(code);
    const payload = await api(`/api/rooms/${encodeURIComponent(code)}/join`, {
      method: 'POST',
      body: stored ? { token: stored.token } : {},
    });
    const previousSession = session;
    if (previousSession && previousSession.code !== payload.code) closeEvents();
    enterRoom(payload);
  } catch (error) {
    const message = error.message || '加入房间失败，请稍后重试';
    if (error instanceof ApiError && error.code === 'INVALID_SEAT') {
      clearStoredSession(code);
    }
    showJoinError(message, { fromLink });
  } finally {
    setJoinBusy(false);
  }
}

function handleSessionLost(message) {
  const code = session?.code || '';
  closeEvents();
  if (code) clearStoredSession(code);
  session = null;
  serverState = null;
  connection = 'offline';
  actionLock = false;
  freshIds.clear();
  rpsAutoOpenedFor = null;
  renderedRpsKey = '';
  opponentSeenOnline = false;
  if (dom.rpsDialog.open) dom.rpsDialog.close();
  if (dom.confirmDialog.open) dom.confirmDialog.close();
  clearRoomUrl();
  applyView('lobby');
  renderRecentRoom();
  showJoinError(message || '房间已失效，请重新创建或加入房间');
  showToast(message || '房间已失效，请重新创建或加入房间', 'error');
}

function openLeaveConfirm() {
  if (!session || dom.confirmDialog.open) return;
  dom.confirmDialog.innerHTML = `
    <div class="confirm">
      <div class="confirm__icon" aria-hidden="true">?</div>
      <h2 id="confirmTitle">离开房间？</h2>
      <p id="confirmDesc">离开后你的座位仍会保留一小段时间。你可以重新打开邀请链接返回对局，对手会看到你暂时掉线。</p>
      <div class="confirm__actions">
        <button class="ghost-button" type="button" data-action="cancel-leave">继续对局</button>
        <button class="button button--danger" type="button" data-action="confirm-leave">确认离开</button>
      </div>
    </div>
  `;
  dom.confirmDialog.showModal();
  window.requestAnimationFrame(() => {
    dom.confirmDialog.querySelector('[data-action="cancel-leave"]')?.focus({ preventScroll: true });
  });
}

function leaveRoomNow() {
  if (dom.confirmDialog.open) dom.confirmDialog.close();
  closeEvents();
  if (dom.rpsDialog.open) dom.rpsDialog.close();
  session = null;
  serverState = null;
  connection = 'offline';
  actionLock = false;
  freshIds.clear();
  rpsAutoOpenedFor = null;
  renderedRpsKey = '';
  opponentSeenOnline = false;
  clearRoomUrl();
  applyView('lobby');
  renderRecentRoom();
  showToast('已离开房间，可从“上次未离开的房间”或原邀请链接返回', 'info');
}

/* =========================================================
   State application
   ========================================================= */

function applyState(next, { force = false } = {}) {
  if (!session || !next || next.code !== session.code) return;
  if (!force && serverState) {
    if (next.revision < serverState.revision) return;
    if (next.revision === serverState.revision) return;
  }

  const previous = serverState;
  const previousPhase = previous?.phase || null;

  trackFreshMaps(previous, next);
  serverState = next;

  renderAll();

  if (previous) {
    announceTransition(previous, next);
  } else if (next.players?.[otherTeam(session.seat)]?.connected) {
    opponentSeenOnline = true;
  }

  if (next.phase === 'done' && previousPhase !== 'done') {
    window.requestAnimationFrame(() => {
      document.getElementById('resultTitle')?.focus({ preventScroll: true });
    });
  }
}

function trackFreshMaps(previous, next) {
  if (
    previous &&
    previous.code === next.code &&
    next.history.length > previous.history.length &&
    next.phase !== 'rps1'
  ) {
    for (const entry of next.history.slice(previous.history.length)) {
      if (entry.action === 'ban' || entry.action === 'pick' || entry.action === 'remain') {
        freshIds.add(entry.mapId);
      }
    }
  } else if (!previous || next.history.length < previous.history.length || next.history.length === 0) {
    freshIds.clear();
  }

  if (freshTimer !== null) {
    window.clearTimeout(freshTimer);
    freshTimer = null;
  }

  if (freshIds.size > 0) {
    freshTimer = window.setTimeout(() => {
      freshTimer = null;
      freshIds.clear();
      if (serverState && serverState.phase !== 'done') {
        renderControl();
        renderPool();
      }
    }, FRESH_MAP_MS);
  }
}

function announceTransition(previous, next) {
  const prevPhase = previous.phase;
  const isNewRound = next.phase === 'rps1' && next.history.length === 0;

  if (prevPhase === 'lobby' && next.phase === 'rps1') {
    showToast('对手已加入，第一次猜拳开始', 'success');
  } else if (prevPhase !== 'done' && next.phase === 'done') {
    showToast('三图已落定，赛果已生成', 'success');
  } else if (prevPhase === 'done' && isNewRound) {
    showToast('双方同意，新对局开始', 'success');
  }

  const opponent = otherTeam(session.seat);
  const wasConnected = Boolean(previous.players?.[opponent]?.connected);
  const isConnectedNow = Boolean(next.players?.[opponent]?.connected);
  const hadBeenOnlineBefore = opponentSeenOnline;
  if (isConnectedNow) opponentSeenOnline = true;

  if (wasConnected && !isConnectedNow) {
    showToast(`${teamName(opponent)}暂时掉线，等待重连…`, 'info');
  } else if (
    !wasConnected &&
    isConnectedNow &&
    hadBeenOnlineBefore &&
    previous.phase !== 'lobby' &&
    previous.players?.[opponent]?.joined
  ) {
    showToast(`${teamName(opponent)}已重新连接`, 'success');
  }
}

async function sendAction(payload) {
  if (actionLock || !session) return false;
  const activeSession = session;
  actionLock = true;

  try {
    const data = await api(`/api/rooms/${encodeURIComponent(activeSession.code)}/action`, {
      method: 'POST',
      body: { ...payload, token: activeSession.token },
    });
    if (session !== activeSession) return false;
    applyState(data.state);
    return true;
  } catch (error) {
    if (session !== activeSession) return false;
    if (error instanceof ApiError && (error.status === 401 || error.status === 404)) {
      handleSessionLost(error.message);
      return false;
    }
    showToast(error.message || '操作失败，请重试', 'error');
    await refreshStateQuietly(activeSession);
    return false;
  } finally {
    if (session === activeSession) actionLock = false;
  }
}

async function refreshStateQuietly(activeSession) {
  if (!activeSession || session !== activeSession) return;
  try {
    const data = await api(
      `/api/rooms/${encodeURIComponent(activeSession.code)}/state?token=${encodeURIComponent(activeSession.token)}`,
    );
    if (session !== activeSession) return;
    // Force apply even if another update with the same revision already arrived.
    if (!serverState || data.state.revision > serverState.revision) {
      applyState(data.state);
    }
  } catch (error) {
    if (error instanceof ApiError && (error.status === 401 || error.status === 404)) {
      handleSessionLost(error.message);
    }
  }
}

/* =========================================================
   Clipboard + toasts
   ========================================================= */

function fallbackCopy(text) {
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '-1000px';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand('copy');
    textarea.remove();
    return ok;
  } catch {
    return false;
  }
}

async function copyText(text) {
  try {
    if (window.isSecureContext && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to the legacy path below.
  }
  return fallbackCopy(text);
}

async function copyInviteLink() {
  if (!session) return;
  const ok = await copyText(inviteUrl(session.code));
  showToast(ok ? '邀请链接已复制，发给好友即可加入' : '复制失败，请手动复制地址栏中的邀请链接', ok ? 'success' : 'error');
}

async function copyRoomCode() {
  if (!session) return;
  const ok = await copyText(session.code);
  showToast(ok ? `房间码 ${session.code} 已复制` : '复制失败，请手动记下房间码', ok ? 'success' : 'error');
}

function flashCopyButton() {
  window.clearTimeout(copiedTimer);
  const button = dom.resultView.querySelector('[data-action="copy-result"]');
  if (!button) return;
  button.innerHTML = `${ICONS.check}<span>已复制赛果</span>`;
  copiedTimer = window.setTimeout(() => {
    const current = dom.resultView.querySelector('[data-action="copy-result"]');
    if (current === button) {
      current.innerHTML = `${ICONS.copy}<span>复制赛果</span>`;
    }
  }, 1900);
}

async function copyResult() {
  if (!serverState || serverState.phase !== 'done') return;
  const ok = await copyText(buildResultText());
  if (ok) {
    flashCopyButton();
    showToast('完整赛果已复制到剪贴板', 'success');
  } else {
    showToast('复制失败，请检查浏览器的剪贴板权限', 'error');
  }
}

function toastIcon(type) {
  if (type === 'success') return ICONS.check;
  return ICONS.info;
}

function showToast(message, type = 'info') {
  let toast = dom.toastRegion.querySelector('.toast');
  if (!toast) {
    toast = document.createElement('div');
    dom.toastRegion.appendChild(toast);
  }

  window.clearTimeout(toastTimer);
  window.clearTimeout(toastCleanupTimer);

  toast.className = `toast toast--${type}`;
  toast.innerHTML = `${toastIcon(type)}<span>${escapeHtml(message)}</span>`;
  void toast.offsetWidth;
  toast.classList.add('is-visible');

  toastTimer = window.setTimeout(() => {
    toast.classList.remove('is-visible');
    toastCleanupTimer = window.setTimeout(() => {
      if (toast.parentNode) toast.parentNode.removeChild(toast);
    }, 280);
  }, 2800);
}

/* =========================================================
   Global room rendering
   ========================================================= */

function renderAll() {
  if (!session || !serverState) return;

  renderHeader();
  renderRoomBar();

  const phase = serverState.phase;
  const waiting = phase === 'lobby';
  dom.waitingView.hidden = !waiting;
  dom.gameView.hidden = waiting;

  if (waiting) {
    if (dom.rpsDialog.open) dom.rpsDialog.close();
    renderWaitingView();
    return;
  }

  renderRail();
  if (phase === 'done') {
    dom.arena.hidden = true;
    dom.resultView.hidden = false;
    renderResult();
  } else {
    dom.arena.hidden = false;
    dom.resultView.hidden = true;
    renderControl();
    renderPool();
  }

  syncRpsDialog();
}

function renderRoomBar() {
  if (!session || !serverState) return;
  const state = serverState;
  const you = state.you;

  const playerChip = (seat) => {
    const info = state.players[seat];
    const joined = Boolean(info?.joined);
    const online = Boolean(info?.connected);
    const status = !joined ? '空位' : online ? '在线' : '掉线';
    const badge = seat === you ? '<em>你</em>' : '';
    return `
      <span class="room-player room-player--${seat} ${online ? 'is-online' : 'is-offline'} ${joined ? '' : 'is-empty'}">
        <i class="team-dot team-dot--${seat}"></i>
        <b>${teamName(seat)}</b>${badge}
        <small>${status}</small>
      </span>
    `;
  };

  const conn = connectionCopy();
  dom.roomBar.innerHTML = `
    <div class="room-bar">
      <div class="room-bar__code">
        <span class="room-bar__label">ROOM CODE</span>
        <strong id="roomCodeValue">${escapeHtml(state.code)}</strong>
        <button class="room-bar__copy" type="button" data-action="copy-invite">
          ${ICONS.link}<span>复制邀请链接</span>
        </button>
      </div>
      <div class="room-bar__players">
        ${playerChip('red')}
        ${playerChip('blue')}
        <span class="connection-pill ${conn.cls}" id="connectionPill" role="status"><i></i>${conn.label}</span>
      </div>
    </div>
  `;
}

function renderWaitingView() {
  const code = serverState.code;
  const url = inviteUrl(code);
  dom.waitingView.innerHTML = `
    <div class="waiting-card">
      <div class="waiting-radar" aria-hidden="true"><span></span><span></span><i></i></div>
      <p class="panel-kicker">ROOM READY · WAITING FOR BLUE</p>
      <h2 id="waitingTitle">房间已创建，等待蓝方加入</h2>
      <p class="waiting-desc">把房间码或邀请链接发给你的对手。对方打开链接后会自动落座蓝方，双方立即进入第一次猜拳。</p>

      <div class="waiting-code">
        <div>
          <span>房间码</span>
          <strong>${escapeHtml(code)}</strong>
        </div>
        <button class="icon-button" type="button" data-action="copy-code" aria-label="复制房间码">${ICONS.copy}</button>
      </div>

      <button class="button button--primary waiting-invite" type="button" data-action="copy-invite">
        ${ICONS.link}<span>复制邀请链接</span>
      </button>

      <div class="waiting-seats" aria-label="玩家座位">
        <span class="waiting-seat waiting-seat--red is-ready"><i class="team-dot team-dot--red"></i><b>红方 · 你</b><small>已就位</small></span>
        <span class="waiting-seat waiting-seat--blue"><i class="team-dot team-dot--blue"></i><b>蓝方 · 对手</b><small>等待加入…</small></span>
      </div>

      <p class="waiting-link" title="${escapeHtml(url)}">${escapeHtml(url)}</p>
      <p class="waiting-note">${ICONS.info}<span>保持此页面打开即可。若意外关闭，重新打开邀请链接或在大厅点击“返回对局”都能回到这里。</span></p>
    </div>
  `;
}

/* =========================================================
   Phase rail
   ========================================================= */

function renderRail() {
  const currentStep = PHASES[serverState.phase].step;
  const complete = serverState.phase === 'done';

  dom.phaseRail.innerHTML = STAGES.map((stage, index) => {
    const isDone = index < currentStep || complete;
    const isActive = index === currentStep && !complete;
    const classes = ['phase-step', isDone ? 'is-done' : '', isActive ? 'is-active' : ''].filter(Boolean).join(' ');
    const mark = isDone ? ICONS.check : pad2(index + 1);
    return `
      <li class="${classes}"${isActive ? ' aria-current="step"' : ''}>
        <span class="phase-step__mark" aria-hidden="true">${mark}</span>
        <span class="phase-step__label">${stage.label}</span>
        <span class="phase-step__caption">${stage.caption}</span>
      </li>
    `;
  }).join('');
}

/* =========================================================
   Control panel
   ========================================================= */

function applyControlTheme(teamId) {
  const theme = teamId ? TEAMS[teamId].vars : ACCENT_THEME;
  for (const [key, value] of Object.entries(theme)) {
    dom.controlPanel.style.setProperty(key, value);
  }
}

function getMyMapCopy(phase, done) {
  const actorName = teamName(actorForPhase(phase, serverState));
  const firstWinner = serverState.firstWinnerId;
  const firstLoser = otherTeam(firstWinner);

  switch (phase) {
    case 'ban1a':
      return {
        title: done === 0 ? '先禁用 2 张地图' : '再禁用 1 张地图',
        desc: done === 0
          ? `你先从 8 张地图中禁用 2 张，之后由${teamName(firstLoser)}从剩余 6 张中继续禁用。`
          : `已禁用 1 张，再禁用 1 张后，将由${teamName(firstLoser)}继续禁用。`,
      };
    case 'ban1b':
      return {
        title: done === 0 ? '禁用 2 张地图' : '再禁用 1 张地图',
        desc: done === 0
          ? '从首轮胜方禁用后剩下的 6 张地图中，再禁用 2 张。'
          : '已禁用 1 张，再禁用 1 张后，进入选图环节。',
      };
    case 'pick1':
      return {
        title: '选择第一图',
        desc: '从剩下的 4 张地图中选出图一。',
      };
    case 'pick2':
      return {
        title: '选择第二图',
        desc: '从剩下的 3 张地图中选出图二。',
      };
    case 'ban2':
      return {
        title: done === 0 ? '禁用 1 张，锁定图三' : '正在锁定第三图…',
        desc: done === 0
          ? '从最后 2 张地图中禁用 1 张，另一张自动成为图三。'
          : '终局禁图已完成，正在生成赛果。',
      };
    default:
      return { title: actorName, desc: '' };
  }
}

function getWaitingMapCopy(phase, done, actorName) {
  const titles = {
    ban1a: done === 0 ? `等待${actorName}禁用 2 张` : `等待${actorName}再禁 1 张`,
    ban1b: done === 0 ? `等待${actorName}禁用 2 张` : `等待${actorName}再禁 1 张`,
    pick1: `等待${actorName}选择图一`,
    pick2: `等待${actorName}选择图二`,
    ban2: `等待${actorName}终局禁图`,
  };
  const descs = {
    ban1a: `${actorName}正在从 8 张地图中禁用 2 张，随后由${teamName(otherTeam(serverState.firstWinnerId))}从剩余 6 张中再禁 2 张。`,
    ban1b: `${actorName}正在从剩余 6 张地图中禁用 2 张，完成后进入选图。`,
    pick1: `${actorName}正在从剩余 4 张地图中选出图一。`,
    pick2: `${actorName}正在从剩余 3 张地图中选出图二。`,
    ban2: `${actorName}正在从最后 2 张地图中禁用 1 张，留下的一张成为图三。`,
  };
  return { title: titles[phase], desc: descs[phase] };
}

function peerOfflineMarkup() {
  if (!serverState || !session) return '';
  const opponent = otherTeam(session.seat);
  const info = serverState.players[opponent];
  if (!info?.joined || info.connected) return '';
  return `<p class="peer-offline">${ICONS.info}<span>${teamName(opponent)}暂时掉线，恢复连接后对局会继续。</span></p>`;
}

function renderRpsControl(phase) {
  const rpsPhase = serverState.phase;
  const isSecond = PHASES[rpsPhase].stage === 2;
  const rps = serverState.rps;
  const you = serverState.you;
  const youTeam = TEAMS[you];
  const opponent = otherTeam(you);
  const def = PHASES[rpsPhase];
  applyControlTheme(null);

  let title;
  let desc;
  let buttonLabel;

  if (!rps) {
    title = '准备猜拳';
    desc = '等待服务器同步猜拳状态。';
    buttonLabel = '打开猜拳窗口';
  } else if (rps.revealed) {
    if (rps.agreement.you) {
      title = '等待对方确认';
      desc = rps.winnerId
        ? '你已确认本轮结果，对方确认后自动进入下一步。'
        : '你已确认平局结果，对方确认后将重新出拳。';
    } else {
      title = rps.winnerId ? '本轮结果已揭晓' : '本轮平局已揭晓';
      desc = rps.winnerId
        ? '查看本轮猜拳结果并确认，双方都确认后进入下一步。'
        : '双方出拳相同，确认后重新进行一轮猜拳。';
    }
    buttonLabel = rps.agreement.you ? '已确认 · 查看结果' : '查看结果并确认';
  } else if (rps.yourPick) {
    title = '已出拳，等待对手';
    desc = `你已锁定「${RPS_UI[rps.yourPick].name}」。对手看不到你的选择，对方出拳后自动揭晓。`;
    buttonLabel = '查看我的出拳';
  } else {
    title = isSecond ? '再次猜拳' : '轮到你出拳';
    desc = `你是${youTeam.name}。选择石头、剪刀或布，对手看不到你的选择；双方都锁定后统一揭晓。`;
    buttonLabel = '打开猜拳窗口';
  }

  const stepMarkup = `<span class="control-panel__step">STEP ${pad2(def.step + 1)} / 06</span>`;
  const chip = (seat, team) => `
    <span class="duel-chip duel-chip--${seat} ${you === seat ? 'is-you' : ''}">
      ${team.name}${you === seat ? '<em>你</em>' : ''}
    </span>
  `;

  dom.controlPanel.innerHTML = `
    <div class="control-panel__meta">
      <span class="control-panel__kicker">CURRENT TURN</span>
      ${stepMarkup}
    </div>
    <div class="control-panel__context">
      <div class="duel-head" aria-hidden="true">
        ${chip('red', TEAMS.red)}
        <span class="duel-head__vs">VS</span>
        ${chip('blue', TEAMS.blue)}
        <span class="duel-head__note">双方各自在设备上出拳 · 同时揭晓</span>
      </div>
    </div>
    <div class="control-panel__body">
      <p class="control-panel__phase">${isSecond ? 'STAGE 02 · 再次猜拳' : 'STAGE 01 · 猜拳定序'}</p>
      <h2 class="control-panel__title">${title}</h2>
      <p class="control-panel__desc">${desc}</p>
      <div class="rps-privacy">${ICONS.lock}<span>未揭晓前，双方都看不到对方的选择；平局自动重猜。</span></div>
    </div>
    ${peerOfflineMarkup()}
    <div class="control-panel__action">
      <button class="button button--primary button--block" type="button" data-action="open-rps">
        <span>${buttonLabel}</span>${ICONS.target}
      </button>
    </div>
  `;
}

function renderMapControl(phase) {
  const def = PHASES[phase];
  const actor = actorForPhase(phase, serverState);
  const actorTeam = TEAMS[actor];
  const isMyTurn = actor === serverState.you;
  const done = countPhaseActions(serverState.history, phase);
  const need = def.need;
  const copy = isMyTurn ? getMyMapCopy(phase, done) : getWaitingMapCopy(phase, done, actorTeam.name);

  applyControlTheme(actor);

  const pips = Array.from({ length: need }, (_, index) => (
    `<span class="${index < done ? 'is-filled' : ''}"></span>`
  )).join('');

  const hint = isMyTurn
    ? `还需选择 ${Math.max(0, need - done)} 张`
    : done === 0
      ? `等待${actorTeam.name}开始行动`
      : `${actorTeam.name}已完成 ${done} / ${need}，继续等待…`;

  const stepMarkup = `<span class="control-panel__step">STEP ${pad2(def.step + 1)} / 06</span>`;

  dom.controlPanel.innerHTML = `
    <div class="control-panel__meta">
      <span class="control-panel__kicker">${isMyTurn ? 'YOUR TURN' : 'WAITING FOR OPPONENT'}</span>
      ${stepMarkup}
    </div>
    <div class="control-panel__context">
      <div class="actor-head">
        <span class="team-mark" aria-hidden="true">${actorTeam.initial}</span>
        <div class="actor-head__copy">
          <span class="actor-head__role">${isMyTurn ? `轮到你 · ${def.role}` : `等待对手 · ${def.role}`}</span>
          <span class="actor-head__name">${actorTeam.name}</span>
        </div>
      </div>
    </div>
    <div class="control-panel__body">
      <p class="control-panel__phase">${def.phaseLabel}</p>
      <h2 class="control-panel__title">${copy.title}</h2>
      <p class="control-panel__desc">${copy.desc}</p>
      <div class="quota" role="group" aria-label="本轮进度 ${done} / ${need}">
        <div class="quota__head">
          <span>本轮进度</span>
          <strong>${done} / ${need}</strong>
        </div>
        <div class="quota__pips" aria-hidden="true">${pips}</div>
        <p class="quota__hint">${hint}</p>
      </div>
    </div>
    ${peerOfflineMarkup()}
    <div class="control-panel__action">
      <p class="control-panel__tip">
        ${ICONS.info}<span>${isMyTurn
          ? '现在轮到你：点击地图卡片即锁定，当前步骤无法更改。'
          : '对手行动完成后，结果会实时同步到你的页面。'}</span>
      </p>
    </div>
  `;
}

function renderControl() {
  if (!serverState) return;
  const def = PHASES[serverState.phase];
  if (def.kind === 'rps') {
    renderRpsControl(serverState.phase);
  } else if (def.kind === 'ban' || def.kind === 'pick') {
    renderMapControl(serverState.phase);
  }
}

/* =========================================================
   Map pool
   ========================================================= */

function banRoleLabel(phase) {
  if (phase === 'ban1a') return '先手禁用';
  if (phase === 'ban1b') return '后手禁用';
  if (phase === 'ban2') return '终局禁用';
  return '禁用';
}

function ownerChipText(map) {
  if (map.status === 'banned') {
    return `${teamName(map.ownerId)}禁用`;
  }
  if (map.status === 'picked') {
    return map.pickIndex === 3 ? '终局留下' : `${teamName(map.ownerId)}选择`;
  }
  return '';
}

function mapAriaLabel(map, def, canPick) {
  const fullName = MAP_BY_ID.get(map.id)?.fullName || map.id;

  if (map.status === 'pool') {
    if (!canPick) return `${fullName}，待选`;
    if (def.kind === 'ban') return `${fullName}，待选，点击禁用`;
    return `${fullName}，待选，点击选为图${pickLabel(def.pickIndex)}`;
  }

  if (map.status === 'banned') {
    return `${fullName}，已禁用，${teamName(map.ownerId)}${banRoleLabel(map.sourcePhase)}`;
  }

  if (map.pickIndex === 3) {
    return `${fullName}，图三，终局禁图后留下`;
  }

  return `${fullName}，图${pickLabel(map.pickIndex)}，由${teamName(map.ownerId)}选择`;
}

function renderMapCard(map, def, canPick) {
  const data = MAP_BY_ID.get(map.id);
  if (!data) return '';

  const classes = ['map-card', `theme-${data.theme}`, `is-${map.status}`];
  if (canPick) classes.push('is-live');
  if (freshIds.has(map.id)) classes.push('is-fresh');

  let stamp = '';
  let owner = '';
  let hint = '';
  let stateStyle = '';

  if (map.status === 'pool') {
    if (canPick) {
      const hintText = def.kind === 'pick' ? `选为图${pickLabel(def.pickIndex)}` : '点击禁用';
      hint = `<span class="map-card__hint">${ICONS.plus}${hintText}</span>`;
    }
  } else {
    const stateKey = map.status === 'picked' && map.pickIndex === 3 ? 'final' : map.ownerId;
    const state = STATE_STYLES[stateKey] || STATE_STYLES.final;
    stateStyle = ` style="--state-ink:${state.ink};--state-line:${state.line};--state-bg:${state.bg};--state-glow:${state.glow}"`;
    stamp = map.status === 'banned' ? '禁用' : `图${pickLabel(map.pickIndex)}`;
    owner = `<span class="map-card__owner">${ownerChipText(map)}</span>`;
  }

  const label = mapAriaLabel(map, def, canPick);
  const disabled = canPick ? '' : ' disabled';

  return `
    <button
      class="${classes.join(' ')}"
      type="button"
      data-map-id="${map.id}"
      aria-label="${label}"${disabled}${stateStyle}
    >
      <span class="map-card__art" aria-hidden="true">
        <img class="map-card__img" src="${data.image}" alt="" width="260" height="95" draggable="false" decoding="async">
        ${stamp ? `<span class="map-card__stamp">${stamp}</span>` : ''}
      </span>
      <span class="map-card__caption">
        <span class="map-card__identity">
          <span class="map-card__number">${pad2(data.index)}</span>
          <strong class="map-card__label">${data.name}</strong>
          ${data.tag ? `<span class="map-card__kind">${data.tag}</span>` : ''}
        </span>
        ${hint}${owner}
      </span>
    </button>
  `;
}

function getPoolFootText(def) {
  const phase = serverState.phase;
  if (def.kind === 'rps') {
    return '双方各自出拳并同时揭晓；未揭晓前，对方的选择对你不可见。';
  }

  const actor = actorForPhase(phase, serverState);
  if (actor === serverState.you) {
    return {
      ban1a: '轮到你了：从 8 张中先禁用 2 张，点击地图卡片即锁定。',
      ban1b: '轮到你了：从剩余 6 张中再禁用 2 张。',
      pick1: '轮到你了：从剩余 4 张中选出图一。',
      pick2: '轮到你了：从剩余 3 张中选出图二。',
      ban2: '轮到你了：从最后 2 张中禁用 1 张，另一张成为图三。',
    }[phase] || '';
  }

  return `等待${teamName(actor)}行动，结果会实时同步到你的页面。`;
}

function renderPool() {
  const def = PHASES[serverState.phase];
  const pool = serverState.maps.filter((map) => map.status === 'pool').length;
  const banned = serverState.maps.filter((map) => map.status === 'banned').length;
  const picked = serverState.maps.filter((map) => map.status === 'picked').length;

  dom.poolStats.innerHTML = `
    <span class="stat-pill stat-pill--pool ${pool === 0 ? 'is-zero' : ''}"><i></i><b>${pool}</b> 待选</span>
    <span class="stat-pill stat-pill--ban ${banned === 0 ? 'is-zero' : ''}"><i></i><b>${banned}</b> 已禁</span>
    <span class="stat-pill stat-pill--pick ${picked === 0 ? 'is-zero' : ''}"><i></i><b>${picked}</b> 已选</span>
  `;

  const isActionPhase = def.kind === 'ban' || def.kind === 'pick';
  const actor = isActionPhase ? actorForPhase(serverState.phase, serverState) : null;
  // Do not gate on actionLock here: a fast SSE frame can arrive before the POST
  // response. sendAction() itself serialises clicks, so cards stay clickable
  // when it is genuinely our turn.
  const canPick = isActionPhase && actor === serverState.you;

  dom.mapGrid.innerHTML = serverState.maps
    .map((map) => renderMapCard(map, def, canPick && map.status === 'pool'))
    .join('');

  dom.poolFootText.innerHTML = `${ICONS.info}<span>${getPoolFootText(def)}</span>`;
}

function chooseMap(mapId) {
  if (actionLock || !serverState || !session) return;
  const def = PHASES[serverState.phase];
  if (def.kind !== 'ban' && def.kind !== 'pick') return;
  if (actorForPhase(serverState.phase, serverState) !== session.seat) return;
  const map = serverState.maps.find((item) => item.id === mapId);
  if (!map || map.status !== 'pool') return;

  void sendAction({ type: 'map-choose', mapId }).then((ok) => {
    if (!ok || !session || !serverState) return;
    window.requestAnimationFrame(() => focusNextLiveMap(mapId));
  });
}

function focusNextLiveMap(afterMapId) {
  const cards = Array.from(dom.mapGrid.querySelectorAll('.map-card.is-live:not(:disabled)'));
  if (cards.length === 0) return;

  let target = cards[0];
  if (afterMapId) {
    const afterIndex = MAPS.findIndex((map) => map.id === afterMapId);
    target = cards.find((card) => {
      const index = MAPS.findIndex((map) => map.id === card.dataset.mapId);
      return index > afterIndex;
    }) || cards[0];
  }
  target.focus({ preventScroll: true });
}

/* =========================================================
   RPS dialog
   ========================================================= */

function rpsContextKey() {
  if (!serverState?.rps) return '';
  return `${serverState.phase}:${serverState.rps.round}`;
}

function rpsStateKey() {
  if (!serverState?.rps) return '';
  return JSON.stringify({
    phase: serverState.phase,
    you: serverState.you,
    rps: serverState.rps,
  });
}

function rpsHandMarkup(choice) {
  if (!choice) return '<span class="rps-question" aria-hidden="true">?</span>';
  return `<span class="rps-choice-icon">${RPS_UI[choice].icon}</span>`;
}

function rpsChoicesMarkup() {
  return `
    <div class="rps__choices" role="group" aria-label="选择你的出拳">
      ${Object.entries(RPS_UI).map(([key, move]) => `
        <button class="rps-choice" type="button" data-action="rps-pick" data-choice="${key}">
          ${move.icon}
          <strong>${move.name}</strong>
          <small>克制${move.beats}</small>
        </button>
      `).join('')}
    </div>
  `;
}

function revealDescription(stage, winnerId, you) {
  const winnerName = teamName(winnerId);
  const youName = teamName(you);

  if (stage === 1) {
    if (winnerId === you) {
      return `你为${youName}赢下先手：先禁用 2 张地图，随后${teamName(otherTeam(winnerId))}从剩余 6 张中再禁 2 张。`;
    }
    return `${winnerName}获得先手禁图权：先禁 2 张，随后轮到你（${youName}）从剩余 6 张中禁 2 张。`;
  }

  if (winnerId === you) {
    return `你为${youName}赢下终局禁图权：从最后 2 张中禁 1 张，留下的地图成为图三。`;
  }
  return `${winnerName}获得终局禁图权：从最后 2 张中禁 1 张，留下的地图成为图三。`;
}

function buildRpsMarkup() {
  const state = serverState;
  const rps = state.rps;
  const you = state.you;
  const stage = rps.stage;
  const isSecond = stage === 2;
  const revealed = rps.revealed;

  let redChoice = null;
  let blueChoice = null;

  if (revealed) {
    redChoice = rps.picks.red;
    blueChoice = rps.picks.blue;
  } else if (you === 'red') {
    redChoice = rps.yourPick || null;
  }

  let redState;
  let blueState;
  let redStatus;
  let blueStatus;

  if (revealed) {
    redState = rps.winnerId === 'red' ? 'winner' : 'revealed';
    blueState = rps.winnerId === 'blue' ? 'winner' : 'revealed';
    redStatus = RPS_UI[redChoice].name;
    blueStatus = RPS_UI[blueChoice].name;
  } else {
    if (you === 'red') {
      redState = redChoice ? 'locked' : 'active';
      redStatus = redChoice ? '已锁定' : '请出拳';
      blueState = 'waiting';
      blueStatus = rps.opponentPicked ? '已出拳' : '思考中';
    } else {
      redState = 'waiting';
      redStatus = rps.opponentPicked ? '已出拳' : '思考中';
      blueState = rps.yourPick ? 'locked' : 'active';
      blueStatus = rps.yourPick ? '已锁定' : '请出拳';
    }
  }

  const sideLabel = (seat) => `${teamName(seat)}${you === seat ? '<em class="rps-you">你</em>' : ''}`;

  let title;
  let titleClass = '';
  let desc;
  let controls;

  if (!revealed) {
    if (rps.yourPick) {
      const move = RPS_UI[rps.yourPick];
      title = '已出拳，等待对手';
      titleClass = you === 'red' ? ' is-red' : ' is-blue';
      desc = `你已锁定「${move.name}」，对手看不到你的选择。${teamName(otherTeam(you))}出拳后自动揭晓。`;
      controls = `
        <div class="rps-handoff">
          <span class="rps-handoff__note">${ICONS.lock}已锁定「${move.name}」 · 等待${teamName(otherTeam(you))}出拳</span>
          <div class="rps-wait-line" aria-hidden="true"><span class="waiting-dots"><i></i><i></i><i></i></span>回合进行中</div>
        </div>
      `;
    } else {
      title = rps.opponentPicked ? '对手已出拳，轮到你了' : '你来出拳';
      titleClass = you === 'red' ? ' is-red' : ' is-blue';
      desc = rps.opponentPicked
        ? `${teamName(otherTeam(you))}已经锁定出拳，但你现在看不到。选择石头、剪刀或布，双方锁定后立即揭晓。`
        : `你是${teamName(you)}。选择石头、剪刀或布，对手看不到你的选择；双方都锁定后统一揭晓。`;
      controls = rpsChoicesMarkup();
    }
  } else if (rps.winnerId === null) {
    const move = RPS_UI[rps.picks.red];
    title = '平局，再猜一轮';
    desc = `双方都出了「${move.name}」，本轮不计胜负。双方确认后重新出拳。`;
    controls = outcomeControls(true);
  } else {
    title = `${teamName(rps.winnerId)}胜出`;
    titleClass = rps.winnerId === 'red' ? ' is-red' : ' is-blue';
    desc = revealDescription(stage, rps.winnerId, you);
    controls = outcomeControls(false);
  }

  function outcomeControls(isTie) {
    const agreed = rps.agreement.you;
    const opponentAgreed = rps.agreement.opponent;
    const label = agreed
      ? '已确认，等待对方…'
      : isTie
        ? '平局，再来一轮'
        : isSecond
          ? '进入终局禁图'
          : '进入首轮禁图';
    const badge = isTie ? 'TIE · 再次出拳' : 'ROUND WON · 出拳结果';
    const note = opponentAgreed && !agreed ? '对方已确认，等你确认' : agreed ? `等待${teamName(otherTeam(you))}确认` : '';

    return `
      <div class="rps-outcome">
        <span class="rps-outcome__badge"><i></i>${badge}</span>
        ${note ? `<span class="rps-outcome__hint">${note}</span>` : ''}
        <button class="button button--primary" type="button" data-action="rps-agree" ${agreed ? 'disabled' : ''}>
          ${label}${agreed ? '' : ICONS.arrow}
        </button>
      </div>
    `;
  }

  return `
    <div class="rps" role="document">
      <header class="rps__head">
        <div class="rps__head-left">
          <span class="rps__kicker">${isSecond ? 'STAGE 02 · 再次猜拳' : 'STAGE 01 · 猜拳定序'}</span>
          <span class="rps__round">第 ${rps.round} 轮</span>
        </div>
        <button class="icon-button" type="button" data-action="close-rps" aria-label="关闭猜拳窗口">
          ${ICONS.close}
        </button>
      </header>

      <div class="rps__stage" aria-hidden="true">
        <div class="rps-side rps-side--red is-${redState}" data-state="${redState}">
          <span class="rps-side__label">${sideLabel('red')}</span>
          <div class="rps-side__hand">${rpsHandMarkup(redChoice)}</div>
          <span class="rps-side__status">${redStatus}</span>
        </div>
        <div class="rps__vs"><span>VS</span></div>
        <div class="rps-side rps-side--blue is-${blueState}" data-state="${blueState}">
          <span class="rps-side__label">${sideLabel('blue')}</span>
          <div class="rps-side__hand">${rpsHandMarkup(blueChoice)}</div>
          <span class="rps-side__status">${blueStatus}</span>
        </div>
      </div>

      <div class="rps__content">
        <h2 id="rpsTitle" class="${titleClass.trim()}">${title}</h2>
        <p class="rps__desc">${desc}</p>
        ${controls}
      </div>

      <p class="rps__foot">${ICONS.lock}双方各自出拳 · 都锁定后同时揭晓 · 平局重猜</p>
    </div>
  `;
}

function focusRpsPrimary() {
  if (!dom.rpsDialog.open) return;

  const choice = dom.rpsDialog.querySelector('.rps-choice:not(:disabled)');
  if (choice) {
    choice.focus({ preventScroll: true });
    return;
  }

  const agree = dom.rpsDialog.querySelector('[data-action="rps-agree"]:not(:disabled)');
  if (agree) {
    agree.focus({ preventScroll: true });
    return;
  }

  dom.rpsDialog.querySelector('[data-action="close-rps"]')?.focus({ preventScroll: true });
}

function renderRpsBody({ focus = true } = {}) {
  dom.rpsDialog.innerHTML = buildRpsMarkup();
  renderedRpsKey = rpsStateKey();
  if (focus) window.requestAnimationFrame(focusRpsPrimary);
}

function syncRpsDialog() {
  if (!serverState || !session || currentView !== 'room') {
    if (dom.rpsDialog.open) dom.rpsDialog.close();
    return;
  }

  const phase = serverState.phase;
  const isRps = (phase === 'rps1' || phase === 'rps2') && Boolean(serverState.rps);
  if (!isRps) {
    rpsAutoOpenedFor = null;
    renderedRpsKey = '';
    if (dom.rpsDialog.open) dom.rpsDialog.close();
    return;
  }

  const context = rpsContextKey();
  const key = rpsStateKey();

  if (rpsAutoOpenedFor !== context) {
    rpsAutoOpenedFor = context;
    dom.rpsDialog.innerHTML = buildRpsMarkup();
    renderedRpsKey = key;
    if (!dom.rpsDialog.open) dom.rpsDialog.showModal();
    window.requestAnimationFrame(focusRpsPrimary);
    return;
  }

  if (dom.rpsDialog.open && renderedRpsKey !== key) {
    renderRpsBody({ focus: true });
  }
}

function openRpsDialogManually() {
  if (!serverState?.rps || !session) return;
  const key = rpsStateKey();
  if (dom.rpsDialog.open) {
    if (renderedRpsKey !== key) renderRpsBody({ focus: true });
    return;
  }
  dom.rpsDialog.innerHTML = buildRpsMarkup();
  renderedRpsKey = key;
  rpsAutoOpenedFor = rpsContextKey();
  dom.rpsDialog.showModal();
  window.requestAnimationFrame(focusRpsPrimary);
}

function closeRpsDialog() {
  if (dom.rpsDialog.open) dom.rpsDialog.close();
}

function pickRps(choice) {
  if (actionLock || !serverState?.rps || serverState.rps.revealed || serverState.rps.yourPick) return;
  if (!RPS_UI[choice]) return;

  const dialog = dom.rpsDialog;
  if (dialog.open) {
    // Lock the buttons immediately while the server decides the reveal.
    dialog.querySelectorAll('.rps-choice').forEach((button) => {
      button.disabled = true;
    });
  }

  void sendAction({ type: 'rps-pick', choice }).then((ok) => {
    if (!ok && dialog.open && serverState?.rps && !serverState.rps.revealed && !serverState.rps.yourPick) {
      dialog.querySelectorAll('.rps-choice').forEach((button) => {
        button.disabled = false;
      });
    }
  });
}

function agreeRps() {
  if (actionLock || !serverState?.rps?.revealed || serverState.rps.agreement.you) return;
  void sendAction({ type: 'rps-agree' });
}

/* =========================================================
   Result view
   ========================================================= */

function collectBans(phase) {
  return serverState.history
    .filter((entry) => entry.phase === phase && entry.action === 'ban')
    .map((entry) => MAP_BY_ID.get(entry.mapId))
    .filter(Boolean);
}

function buildResultText() {
  const state = serverState;
  const picked = state.maps
    .filter((map) => map.status === 'picked')
    .sort((a, b) => a.pickIndex - b.pickIndex);
  const firstWinner = state.firstWinnerId;
  const firstLoser = otherTeam(firstWinner);
  const secondWinner = state.secondWinnerId;
  const banNames = (phase) => collectBans(phase).map((map) => map.fullName).join('、');

  return [
    '穿越火线 · BO3 禁图选图结果（线上对局）',
    `房间码：${state.code}`,
    '========================',
    `图一：${MAP_BY_ID.get(picked[0].id).fullName}（${teamName(picked[0].ownerId)}选择）`,
    `图二：${MAP_BY_ID.get(picked[1].id).fullName}（${teamName(picked[1].ownerId)}选择）`,
    `图三：${MAP_BY_ID.get(picked[2].id).fullName}（终局禁图后留下）`,
    '------------------------',
    '禁用记录',
    `首轮先手 · ${teamName(firstWinner)}：${banNames('ban1a')}`,
    `首轮后手 · ${teamName(firstLoser)}：${banNames('ban1b')}`,
    `终局禁用 · ${teamName(secondWinner)}：${banNames('ban2')}`,
    '------------------------',
    `首轮猜拳胜方：${teamName(firstWinner)}`,
    `第二次猜拳胜方：${teamName(secondWinner)}`,
    '========================',
    '由 CF MAP VETO ONLINE 生成',
  ].join('\n');
}

function renderResult() {
  const state = serverState;
  const picked = state.maps
    .filter((map) => map.status === 'picked')
    .sort((a, b) => a.pickIndex - b.pickIndex);
  const firstWinner = state.firstWinnerId;
  const firstLoser = otherTeam(firstWinner);
  const secondWinner = state.secondWinnerId;

  const mapCards = picked.map((map) => {
    const data = MAP_BY_ID.get(map.id);
    const index = map.pickIndex;
    const variant = index === 3 ? 'final' : map.ownerId;
    const owner = index === 3 ? '终局留下' : `${teamName(map.ownerId)}选择`;
    let how;
    if (index === 1) how = `${teamName(firstWinner)} · 首轮胜方选择`;
    else if (index === 2) how = `${teamName(firstLoser)} · 首轮败方选择`;
    else how = `${teamName(secondWinner)} · 终局禁图后留下`;

    return `
      <article class="result-map theme-${data.theme} result-map--${variant}" aria-label="图${pickLabel(index)}：${data.fullName}，${how}">
        <div class="result-map__art" aria-hidden="true">
          <img class="result-map__img" src="${data.image}" alt="" width="260" height="95" draggable="false" decoding="async">
        </div>
        <div class="result-map__caption">
          <div class="result-map__caption-head">
            <span class="result-map__num"><i></i>图${pickLabel(index)}</span>
            <span class="result-map__owner">${owner}</span>
          </div>
          <h3 class="result-map__name">${data.name}${data.tag ? `<small>${data.tag}</small>` : ''}</h3>
          <p class="result-map__how">${how}</p>
        </div>
      </article>
    `;
  }).join('');

  const groups = [
    { actor: firstWinner, label: '首轮先手禁用', phase: 'ban1a' },
    { actor: firstLoser, label: '首轮后手禁用', phase: 'ban1b' },
    { actor: secondWinner, label: '终局禁用', phase: 'ban2' },
  ];

  const groupsMarkup = groups.map((group) => {
    const maps = collectBans(group.phase);
    const chips = maps.map((map) => `<span class="ban-chip"><i>${pad2(map.index)}</i>${map.fullName}</span>`).join('');
    return `
      <div class="ban-group" style="--who-color:${TEAMS[group.actor].light}">
        <div class="ban-group__who">
          <i class="team-dot team-dot--${group.actor}"></i>
          <strong>${teamName(group.actor)}</strong>
          <span>${group.label}</span>
          <em>${maps.length} 张</em>
        </div>
        <div class="ban-group__maps">${chips}</div>
      </div>
    `;
  }).join('');

  const ordersMarkup = [
    { order: '01', round: '首轮猜拳', winner: firstWinner, note: '获得先手禁图权' },
    { order: '02', round: '第二次猜拳', winner: secondWinner, note: '获得终局禁图权' },
  ].map((item) => `
    <div class="order-item order-item--${item.winner}">
      <span class="order-item__seq">${item.order}</span>
      <div class="order-item__copy">
        <span>${item.round}</span>
        <strong>${teamName(item.winner)}胜出</strong>
        <small>${item.note}</small>
      </div>
    </div>
  `).join('');

  const you = state.you;
  const opponent = otherTeam(you);
  const ownVote = Boolean(state.rematchVotes?.[you]);
  const opponentVote = Boolean(state.rematchVotes?.[opponent]);
  const rematchLabel = ownVote
    ? '取消再来一局'
    : opponentVote
      ? '同意，再来一局'
      : '再来一局';
  const rematchStatus = ownVote
    ? `已同意，等待${teamName(opponent)}确认`
    : opponentVote
      ? `${teamName(opponent)}想再来一局，等你确认`
      : '双方都同意后重新开始';

  dom.resultView.innerHTML = `
    <header class="result__header">
      <div>
        <p class="eyebrow"><span>FINAL RESULT</span>房间 ${escapeHtml(state.code)} · BO3 地图裁决</p>
        <h2 id="resultTitle" tabindex="-1">三图<span>落定</span></h2>
        <p class="result__desc">首轮由${teamName(firstWinner)}猜拳胜出，次轮由${teamName(secondWinner)}猜拳胜出。三张比赛地图与五张禁用地图均已记录。</p>
      </div>
      <div class="result__seal" aria-hidden="true"><strong>FINAL</strong><small>LOCKED · BO3</small></div>
    </header>
    <div class="result__maps">${mapCards}</div>
    <div class="result-records">
      <section class="record-card" aria-labelledby="banRecordTitle">
        <header class="record-card__head">
          <h3 class="record-card__title" id="banRecordTitle">禁用记录</h3>
          <span class="record-card__kicker">BAN RECORD · 5 MAPS</span>
        </header>
        <div class="ban-groups">${groupsMarkup}</div>
      </section>
      <section class="record-card" aria-labelledby="orderTitle">
        <header class="record-card__head">
          <h3 class="record-card__title" id="orderTitle">定序结果</h3>
          <span class="record-card__kicker">RPS ORDER</span>
        </header>
        <div class="order-list">${ordersMarkup}</div>
      </section>
    </div>
    <div class="result__actions">
      <div class="rematch-control">
        <span class="rematch-status ${opponentVote && !ownVote ? 'is-nudged' : ''}">${rematchStatus}</span>
        <button class="ghost-button ${opponentVote && !ownVote ? 'is-nudged' : ''}" type="button" data-action="rematch">
          ${ICONS.reset}<span>${rematchLabel}</span>
        </button>
      </div>
      <button class="button button--primary" type="button" data-action="copy-result">
        ${ICONS.copy}<span>复制赛果</span>
      </button>
    </div>
  `;
}

function rematchToggle() {
  if (actionLock || !serverState || serverState.phase !== 'done') return;
  void sendAction({ type: 'rematch' });
}

/* =========================================================
   Events
   ========================================================= */

async function handleDocumentClick(event) {
  const mapCard = event.target.closest('.map-card[data-map-id]');
  if (mapCard && !mapCard.disabled) {
    chooseMap(mapCard.dataset.mapId);
    return;
  }

  const target = event.target.closest('[data-action]');
  if (!target || target.disabled) return;

  const action = target.dataset.action;
  switch (action) {
    case 'create-room':
      await createRoom();
      break;
    case 'resume-room':
      await joinRoomByCode(target.dataset.code || '');
      break;
    case 'copy-invite':
      await copyInviteLink();
      break;
    case 'copy-code':
      await copyRoomCode();
      break;
    case 'leave-room':
      openLeaveConfirm();
      break;
    case 'cancel-leave':
      if (dom.confirmDialog.open) dom.confirmDialog.close();
      break;
    case 'confirm-leave':
      leaveRoomNow();
      break;
    case 'open-rps':
      openRpsDialogManually();
      break;
    case 'close-rps':
      closeRpsDialog();
      break;
    case 'rps-pick':
      pickRps(target.dataset.choice || '');
      break;
    case 'rps-agree':
      agreeRps();
      break;
    case 'rematch':
      rematchToggle();
      break;
    case 'copy-result':
      await copyResult();
      break;
    default:
      break;
  }
}

function bindEvents() {
  document.addEventListener('click', (event) => {
    void handleDocumentClick(event);
  });

  dom.joinForm.addEventListener('submit', (event) => {
    event.preventDefault();
    clearJoinError();
    void joinRoomByCode(dom.roomCodeInput.value);
  });

  dom.roomCodeInput.addEventListener('input', () => {
    const raw = dom.roomCodeInput.value;
    // Allow pasting a full invite link: extract the room parameter on paste.
    const linkMatch = raw.match(/[?&]room=([A-Za-z0-9]{6})/);
    const next = linkMatch ? linkMatch[1].toUpperCase() : normalizeCodeInput(raw);
    if (dom.roomCodeInput.value !== next) dom.roomCodeInput.value = next;
    if (!dom.joinError.hidden) clearJoinError();
  });

  dom.roomCodeInput.addEventListener('paste', (event) => {
    const text = event.clipboardData?.getData('text') || '';
    const match = text.match(/[?&]room=([A-Za-z0-9]{6})/);
    if (match) {
      event.preventDefault();
      dom.roomCodeInput.value = match[1].toUpperCase();
      clearJoinError();
    }
  });

  dom.rpsDialog.addEventListener('click', (event) => {
    if (event.target === dom.rpsDialog) closeRpsDialog();
  });

  dom.confirmDialog.addEventListener('click', (event) => {
    if (event.target === dom.confirmDialog) dom.confirmDialog.close();
  });

  dom.rpsDialog.addEventListener('cancel', () => {
    // Native Esc close is allowed; the control panel keeps a reopen button.
  });

  window.addEventListener('online', () => {
    if (session && (!eventSource || eventSource.readyState !== EventSource.OPEN)) {
      scheduleProbe(300);
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && session && connection === 'reconnecting') {
      scheduleProbe(300);
    }
  });

  window.addEventListener('beforeunload', () => {
    closeEvents();
  });
}

/* =========================================================
   Init
   ========================================================= */

function init() {
  bindEvents();
  renderLanding();
  applyView('lobby', { scroll: false });

  const params = new URLSearchParams(window.location.search);
  const rawRoom = params.get(ROOM_PARAM);

  if (rawRoom !== null) {
    const code = rawRoom.trim().toUpperCase();
    dom.roomCodeInput.value = code.slice(0, 6);
    if (!ROOM_CODE_PATTERN.test(code)) {
      showJoinError('邀请链接无效，请确认房间码为 6 位字母数字', { fromLink: true });
      return;
    }
    void joinRoomByCode(code, { fromLink: true });
  } else {
    renderRecentRoom();
  }
}

init();

// Keep a small hook for the bundled browser smoke tests without exposing secrets.
window.__cfVeto = {
  get view() {
    return currentView;
  },
  get connection() {
    return connection;
  },
  get session() {
    return session ? { code: session.code, seat: session.seat } : null;
  },
  get state() {
    return serverState;
  },
};
