// Main application controller for the zero-build Google Calendar-backed Travel Scheduler.

import { APP_CONFIG } from '../config.js';
import { loadDemoEvents, saveDemoEvents } from './demo.js';
import {
  canEditCalendar,
  createCalendar,
  createEvent,
  deleteEvent,
  importEventsBatch,
  isSignedIn,
  listCalendars,
  listEvents,
  parseImportedCalendarJson,
  pickPreferredCalendar,
  restoreSession,
  runWithAuthRetry,
  signInWithGoogle,
  signOutGoogle,
  updateEvent,
} from './gcal.js';
import {
  applyTimePick,
  buildEventPayloadFromForm,
  initEventFormState,
  renderAddZoneModal,
  renderEventModal,
  renderImportModal,
  renderShareModal,
} from './modals.js';
import {
  DEFAULT_ZONES,
  EXTRA_COLORS,
  SFO_TZ,
  TOKYO_TZ,
  VANCOUVER_TZ,
  ZONE_CATALOG,
  addDays,
  addMonths,
  diffDays,
  ensureZoneInMap,
  formatDateKey,
  formatShortTzLabel,
  formatTime12,
  formatTime24,
  pad2,
  startOfWeekKey,
  zonedDateTimeToDate,
} from './timezones.js';
import {
  renderDayView,
  renderListView,
  renderMonthView,
  renderStatusBanner,
  renderSubbar,
  renderToast,
  renderTopbar,
  renderWeekView,
} from './views.js';

const STORAGE_VIEWING_TZ = 'travelCalViewingTz_v1';
const STORAGE_CUSTOM_ZONES = 'travelCalCustomZones_v1';
const STORAGE_CLIENT_ID = 'travelCalGoogleClientId_v1';
const STORAGE_SELECTED_CAL = 'travelCalSelectedCalId_v1';
const AUTO_REFRESH_INTERVAL_MS = 120000;
const FETCH_HALF_WINDOW_DAYS = 365;
const FETCH_EDGE_BUFFER_DAYS = 45;
const WEEK_HOUR_PX = 44;

function loadSavedZones() {
  const map = { ...DEFAULT_ZONES };
  try {
    const raw = localStorage.getItem(STORAGE_CUSTOM_ZONES);
    if (raw) {
      const list = JSON.parse(raw);
      if (Array.isArray(list)) {
        for (const z of list) {
          if (z?.tz && !map[z.tz]) map[z.tz] = z;
        }
      }
    }
  } catch {
    // ignore
  }
  return map;
}

function saveCustomZones(zonesMap) {
  const custom = Object.values(zonesMap).filter((z) => !DEFAULT_ZONES[z.tz]);
  try {
    localStorage.setItem(STORAGE_CUSTOM_ZONES, JSON.stringify(custom));
  } catch {
    // ignore
  }
}

function getInitialClientId() {
  if (APP_CONFIG.googleClientId) return APP_CONFIG.googleClientId.trim();
  try {
    return (localStorage.getItem(STORAGE_CLIENT_ID) || '').trim();
  } catch {
    return '';
  }
}

function getRequestedCalId() {
  const fromUrl = new URLSearchParams(window.location.search).get('calId');
  if (fromUrl) return fromUrl;
  if (APP_CONFIG.defaultCalendarId) return APP_CONFIG.defaultCalendarId;
  try {
    return localStorage.getItem(STORAGE_SELECTED_CAL) || '';
  } catch {
    return '';
  }
}

const initialZones = loadSavedZones();
const savedTz = (() => {
  try {
    const v = localStorage.getItem(STORAGE_VIEWING_TZ);
    return v && initialZones[v] ? v : VANCOUVER_TZ;
  } catch {
    return VANCOUVER_TZ;
  }
})();

const state = {
  mode: 'demo', // 'demo' | 'google'
  loading: false,
  authBusy: false,
  authExpired: false,
  errorBanner: '',
  dismissedDemoBanner: false,

  clientIdInput: getInitialClientId(),
  hasHardcodedClientId: Boolean((APP_CONFIG.googleClientId || '').trim()),
  calendars: [],
  selectedCalendar: null,
  fetchedWindow: null, // { calendarId, minKey, maxKey }
  canEdit: true,
  calMenuOpen: false,

  events: loadDemoEvents(),
  zones: initialZones,
  viewingTz: savedTz,
  view: 'month',
  anchorKey: formatDateKey(new Date(), savedTz),
  maxChipsPerCell: 3,

  eventForm: null,
  confirmDeleteId: null,
  toast: null, // { message, onUndo }
  importState: null,
  addZoneOpen: false,
  addZoneTarget: 'viewing', // 'viewing' | 'form'
  zoneSearch: '',
  shareOpen: false,
  shareMsg: null,
  copiedShare: false,
};

let monthResizeObserver = null;
let wheelLocked = false;
let touchStart = null;
let dragGhostEl = null;
let confirmDeleteTimer = null;
let toastTimer = null;
let lastRefreshAt = 0;
let pendingScrollToMorning = false;

function computeFetchWindow(centerKey) {
  const minKey = addDays(centerKey, -FETCH_HALF_WINDOW_DAYS);
  const maxKey = addDays(centerKey, FETCH_HALF_WINDOW_DAYS);
  return {
    minKey,
    maxKey,
    timeMin: `${minKey}T00:00:00Z`,
    timeMax: `${maxKey}T23:59:59Z`,
  };
}

function absorbEventZones(events) {
  let updated = state.zones;
  for (const ev of events) {
    if (ev.timezone && !updated[ev.timezone]) {
      updated = ensureZoneInMap(ev.timezone, updated);
    }
  }
  if (updated !== state.zones) {
    state.zones = updated;
    saveCustomZones(state.zones);
  }
}

function clearDeleteConfirm() {
  if (confirmDeleteTimer) {
    clearTimeout(confirmDeleteTimer);
    confirmDeleteTimer = null;
  }
  state.confirmDeleteId = null;
  if (state.eventForm) state.eventForm.confirmDelete = false;
}

function showToast(message, onUndo = null, durationMs = 5000) {
  if (toastTimer) clearTimeout(toastTimer);
  state.toast = { message, onUndo };
  render();
  toastTimer = setTimeout(() => {
    state.toast = null;
    toastTimer = null;
    render();
  }, durationMs);
}

function dismissToast() {
  if (toastTimer) {
    clearTimeout(toastTimer);
    toastTimer = null;
  }
  if (state.toast) {
    state.toast = null;
    render();
  }
}

function render() {
  const root = document.getElementById('root');
  if (!root) return;

  // Preserve scroll positions of scrollable views across in-view renders
  const prevWeekScroll = document.getElementById('weekGrid')?.scrollTop ?? null;
  const prevDayScroll = document.getElementById('dayHourly')?.scrollTop ?? null;

  const weekStartKey = startOfWeekKey(state.anchorKey);
  const weekEndKey = addDays(weekStartKey, 6);

  let bodyHtml = '';
  if (state.loading && state.events.length === 0) {
    bodyHtml = `<div class="empty-state" style="margin:40px">Loading your Google Calendar…</div>`;
  } else if (state.view === 'month') {
    bodyHtml = renderMonthView(state);
  } else if (state.view === 'week') {
    bodyHtml = renderWeekView(state, weekStartKey);
  } else if (state.view === 'day') {
    bodyHtml = renderDayView(state);
  } else {
    bodyHtml = renderListView(state, weekStartKey, weekEndKey);
  }

  root.innerHTML = `
    <div class="ts-app">
      <div class="screen${state.view === 'month' ? ' fill-height' : ''}">
        ${renderTopbar(state)}
        ${renderStatusBanner(state)}
        ${renderSubbar(state, weekStartKey, weekEndKey)}
        ${bodyHtml}
      </div>
      ${renderEventModal(state)}
      ${renderAddZoneModal(state)}
      ${renderShareModal(state)}
      ${renderImportModal(state)}
      ${renderToast(state)}
    </div>
  `;

  attachMonthObservers();
  scrollActiveTimeOptions();

  // Scroll Week/Day views to 7:00 AM on first switch, otherwise restore scrollTop
  if (state.view === 'week') {
    const wg = document.getElementById('weekGrid');
    if (wg) {
      if (pendingScrollToMorning) {
        wg.scrollTop = 7 * WEEK_HOUR_PX;
        pendingScrollToMorning = false;
      } else if (prevWeekScroll !== null) {
        wg.scrollTop = prevWeekScroll;
      }
    }
  } else if (state.view === 'day') {
    const dh = document.getElementById('dayHourly');
    if (dh) {
      if (pendingScrollToMorning) {
        const row7 = dh.querySelector('[data-hour-row="7"]');
        if (row7) dh.scrollTop = Math.max(0, row7.offsetTop - dh.offsetTop - 8);
        pendingScrollToMorning = false;
      } else if (prevDayScroll !== null) {
        dh.scrollTop = prevDayScroll;
      }
    }
  }
}

function updateLiveClockInPlace() {
  const el = document.getElementById('liveClockValue');
  if (!el) return;
  const now = new Date();
  el.textContent = `${formatTime12(now, state.viewingTz)} ${formatShortTzLabel(now, state.viewingTz)}`;
}

function scrollActiveTimeOptions() {
  document.querySelectorAll('.time-col .time-opt.active').forEach((el) => {
    el.scrollIntoView({ block: 'center' });
  });
}

function measureMonthChips() {
  const grid = document.getElementById('monthGrid');
  const probe = document.getElementById('chipProbe');
  if (!grid || !probe) return;
  const cell = grid.querySelector('.cell');
  if (!cell) return;
  const style = getComputedStyle(cell);
  const padY = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
  const dateNum = cell.querySelector('.datenum');
  const dateH = dateNum ? dateNum.getBoundingClientRect().height : 18;
  const avail = cell.clientHeight - padY - dateH - 2;
  const chipH = probe.getBoundingClientRect().height + parseFloat(getComputedStyle(probe).marginTop || '4');
  if (chipH <= 0 || avail <= 0) return;
  const nextMax = Math.max(1, Math.floor(avail / chipH));
  if (nextMax !== state.maxChipsPerCell) {
    state.maxChipsPerCell = nextMax;
    render();
  }
}

function attachMonthObservers() {
  if (monthResizeObserver) {
    monthResizeObserver.disconnect();
    monthResizeObserver = null;
  }
  if (state.view !== 'month') return;
  const grid = document.getElementById('monthGrid');
  if (!grid) return;

  requestAnimationFrame(measureMonthChips);
  if (typeof ResizeObserver !== 'undefined') {
    monthResizeObserver = new ResizeObserver(measureMonthChips);
    monthResizeObserver.observe(grid);
  }

  // Wheel month paging
  grid.addEventListener('wheel', (e) => {
    if (wheelLocked || Math.abs(e.deltaY) < 28) return;
    wheelLocked = true;
    navigateAnchor(addMonths(state.anchorKey, e.deltaY > 0 ? 1 : -1));
    setTimeout(() => {
      wheelLocked = false;
    }, 450);
  }, { passive: true });

  // Touch swipe month paging
  grid.addEventListener('touchstart', (e) => {
    if (e.target.closest('.mchip') || e.target.closest('.month-bar')) {
      touchStart = null;
      return;
    }
    const t = e.touches[0];
    touchStart = { x: t.clientX, y: t.clientY };
  }, { passive: true });

  grid.addEventListener('touchend', (e) => {
    const start = touchStart;
    touchStart = null;
    if (!start) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.abs(dx) > 55 && Math.abs(dx) > 1.5 * Math.abs(dy)) {
      navigateAnchor(addMonths(state.anchorKey, dx < 0 ? 1 : -1));
    }
  }, { passive: true });
}

function navigateAnchor(nextKey) {
  state.anchorKey = nextKey;
  render();
  maybeExtendFetchWindow();
}

function setViewMode(nextView) {
  if (state.view === nextView) return;
  state.view = nextView;
  if (nextView === 'week' || nextView === 'day') {
    pendingScrollToMorning = true;
  }
  render();
}

async function fetchEventsForCurrentWindow(cal, { silent = false, retryAuth = true } = {}) {
  const win = computeFetchWindow(state.anchorKey);
  if (!silent) {
    state.loading = true;
    state.errorBanner = '';
    render();
  }
  try {
    const doFetch = () => listEvents(cal.id, cal.timeZone, { timeMin: win.timeMin, timeMax: win.timeMax });
    const events = retryAuth
      ? await runWithAuthRetry(state.clientIdInput, doFetch)
      : await doFetch();
    state.events = events;
    state.fetchedWindow = { calendarId: cal.id, minKey: win.minKey, maxKey: win.maxKey };
    state.authExpired = false;
    lastRefreshAt = Date.now();
    absorbEventZones(events);
  } catch (err) {
    if (!silent) {
      state.errorBanner = err.message || 'Failed to fetch events.';
      state.authExpired = err.code === 'auth_expired';
    }
  } finally {
    if (!silent) state.loading = false;
    render();
  }
}

function maybeExtendFetchWindow() {
  if (state.mode !== 'google' || !state.selectedCalendar || state.loading) return;
  const fw = state.fetchedWindow;
  if (!fw || fw.calendarId !== state.selectedCalendar.id) {
    fetchEventsForCurrentWindow(state.selectedCalendar, { silent: true, retryAuth: false });
    return;
  }
  const nearStart = state.anchorKey < addDays(fw.minKey, FETCH_EDGE_BUFFER_DAYS);
  const nearEnd = state.anchorKey > addDays(fw.maxKey, -FETCH_EDGE_BUFFER_DAYS);
  if (nearStart || nearEnd) {
    fetchEventsForCurrentWindow(state.selectedCalendar, { silent: true, retryAuth: false });
  }
}

async function loadGoogleCalendarsAndEvents() {
  state.loading = true;
  state.errorBanner = '';
  state.authExpired = false;
  render();
  try {
    const calendars = await runWithAuthRetry(state.clientIdInput, () => listCalendars());
    state.calendars = calendars;
    const chosen = pickPreferredCalendar(calendars, {
      requestedId: getRequestedCalId(),
      preferredName: APP_CONFIG.defaultCalendarName,
    });
    if (!chosen) {
      throw new Error('No accessible Google Calendars found on this account.');
    }
    await selectGoogleCalendar(chosen, false);
  } catch (err) {
    state.loading = false;
    state.errorBanner = err.message || 'Could not load Google Calendar.';
    state.authExpired = err.code === 'auth_expired';
    render();
  }
}

async function selectGoogleCalendar(cal, persist = true) {
  state.selectedCalendar = cal;
  state.canEdit = canEditCalendar(cal);
  state.mode = 'google';
  state.calMenuOpen = false;
  if (persist) {
    try {
      localStorage.setItem(STORAGE_SELECTED_CAL, cal.id);
    } catch {
      // ignore
    }
  }
  await fetchEventsForCurrentWindow(cal, { silent: false, retryAuth: true });
}

async function handleGoogleSignIn(prompt = '') {
  const clientId = (state.clientIdInput || '').trim();
  if (!clientId) {
    state.shareMsg = { type: 'err', text: 'Paste your Google OAuth 2.0 Web Client ID first.' };
    render();
    return;
  }
  try {
    localStorage.setItem(STORAGE_CLIENT_ID, clientId);
  } catch {
    // ignore
  }
  state.authBusy = true;
  state.shareMsg = null;
  render();
  try {
    await signInWithGoogle(clientId, { prompt });
    state.shareMsg = { type: 'ok', text: 'Signed in to Google Calendar.' };
    state.shareOpen = false;
    await loadGoogleCalendarsAndEvents();
  } catch (err) {
    state.shareMsg = { type: 'err', text: err.message || 'Google sign-in failed.' };
  } finally {
    state.authBusy = false;
    render();
  }
}

async function handleSaveEvent(payload, existingId) {
  if (state.mode === 'google' && state.selectedCalendar) {
    const calId = state.selectedCalendar.id;
    const calTz = state.selectedCalendar.timeZone;
    const saved = await runWithAuthRetry(state.clientIdInput, () => (
      existingId
        ? updateEvent(calId, existingId, payload, calTz)
        : createEvent(calId, payload, calTz)
    ));
    if (existingId) {
      state.events = state.events.map((e) => (e.id === existingId ? saved : e));
    } else {
      state.events = [...state.events, saved];
    }
    return saved;
  }

  // Demo mode persistence
  if (existingId) {
    const updated = { ...payload, id: existingId };
    state.events = state.events.map((e) => (e.id === existingId ? { ...e, ...updated } : e));
    saveDemoEvents(state.events);
    return updated;
  }
  const created = { ...payload, id: `demo-${Date.now()}` };
  state.events = [...state.events, created];
  saveDemoEvents(state.events);
  return created;
}

async function handleDeleteEvent(eventId) {
  if (!state.canEdit) return;
  clearDeleteConfirm();
  if (state.mode === 'google' && state.selectedCalendar) {
    const calId = state.selectedCalendar.id;
    try {
      await runWithAuthRetry(state.clientIdInput, () => deleteEvent(calId, eventId));
      state.events = state.events.filter((e) => e.id !== eventId);
    } catch (err) {
      state.errorBanner = err.message || 'Could not delete event.';
      state.authExpired = err.code === 'auth_expired';
    }
  } else {
    state.events = state.events.filter((e) => e.id !== eventId);
    saveDemoEvents(state.events);
  }
  state.eventForm = null;
  render();
}

async function handleMoveEvent(ev, targetDateKey) {
  if (!state.canEdit) return;
  const tz = ev.timezone || VANCOUVER_TZ;
  const origDateKey = ev.allDay
    ? (ev.startDate || formatDateKey(new Date(ev.start), tz))
    : formatDateKey(new Date(ev.start), state.viewingTz);
  if (origDateKey === targetDateKey) return;

  const previousPayload = {
    title: ev.title,
    allDay: ev.allDay,
    startDate: ev.startDate,
    endDate: ev.endDate,
    start: ev.start,
    end: ev.end,
    timezone: ev.timezone,
    location: ev.location,
    memo: ev.memo,
    sharedProps: ev.sharedProps ? { ...ev.sharedProps } : {},
  };

  const deltaDays = diffDays(origDateKey, targetDateKey);
  let payload;
  if (ev.allDay) {
    const startKey = ev.startDate || formatDateKey(new Date(ev.start), tz);
    const endKey = ev.endDate || startKey;
    const span = diffDays(startKey, endKey);
    const nextStart = addDays(startKey, deltaDays);
    const nextEnd = addDays(nextStart, span);
    payload = {
      ...previousPayload,
      startDate: nextStart,
      endDate: nextEnd,
      start: zonedDateTimeToDate(nextStart, '00:00', tz).toISOString(),
      end: zonedDateTimeToDate(nextEnd, '23:59', tz).toISOString(),
    };
  } else {
    const origStartNativeDate = formatDateKey(new Date(ev.start), tz);
    const nextNativeDate = addDays(origStartNativeDate, deltaDays);
    const startHHMM = formatTime24(new Date(ev.start), tz);
    const nextStartDt = zonedDateTimeToDate(nextNativeDate, startHHMM, tz);
    const durMs = ev.end ? Math.max(900000, new Date(ev.end).getTime() - new Date(ev.start).getTime()) : 3600000;
    const nextEndDt = new Date(nextStartDt.getTime() + durMs);
    payload = {
      ...previousPayload,
      startDate: nextNativeDate,
      endDate: formatDateKey(nextEndDt, tz),
      start: nextStartDt.toISOString(),
      end: nextEndDt.toISOString(),
    };
  }

  try {
    await handleSaveEvent(payload, ev.id);
    showToast(`Moved “${ev.title}” to ${targetDateKey}`, async () => {
      try {
        await handleSaveEvent(previousPayload, ev.id);
      } catch (err) {
        state.errorBanner = err.message || 'Could not undo move.';
      }
      render();
    });
  } catch (err) {
    state.errorBanner = err.message || 'Could not move event.';
    state.authExpired = err.code === 'auth_expired';
    render();
  }
}

function openEventEditor(ev, defaults = null) {
  clearDeleteConfirm();
  state.eventForm = initEventFormState(ev, defaults, state.viewingTz);
  render();
}

function openNewEventForCurrentView() {
  if (!state.canEdit) return;
  const todayInView = formatDateKey(new Date(), state.viewingTz);
  const defaultDate = state.view === 'month' && state.anchorKey.slice(0, 7) === todayInView.slice(0, 7)
    ? todayInView
    : state.anchorKey;
  openEventEditor(null, { date: defaultDate });
}

function exportBackupJson() {
  const payload = {
    exportedAt: new Date().toISOString(),
    source: state.mode === 'google' ? state.selectedCalendar?.summary : 'demo',
    calendarId: state.selectedCalendar?.id || 'demo',
    events: state.events,
    zones: state.zones,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `travel-calendar-backup-${formatDateKey(new Date(), state.viewingTz)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

async function handleRunImport() {
  const imp = state.importState;
  if (!imp || imp.busy || state.mode !== 'google') return;

  let parsed;
  try {
    parsed = parseImportedCalendarJson(imp.rawJson, { skipDuplicates: imp.skipDuplicates });
  } catch (err) {
    imp.resultMsg = { type: 'err', text: err.message };
    render();
    return;
  }
  if (!parsed.events.length) {
    imp.resultMsg = { type: 'err', text: 'No events found to import.' };
    render();
    return;
  }

  imp.busy = true;
  imp.resultMsg = null;
  imp.progress = { done: 0, total: parsed.events.length, created: 0, failures: 0 };
  imp.statusText = imp.target === 'new'
    ? `Creating calendar “${imp.newCalName.trim()}”…`
    : `Importing 0 of ${parsed.events.length}…`;
  render();

  try {
    let targetCal = state.selectedCalendar;
    if (imp.target === 'new') {
      const name = imp.newCalName.trim();
      if (!name) throw new Error('Enter a name for the new Google Calendar.');
      targetCal = await runWithAuthRetry(state.clientIdInput, () => createCalendar(name, state.viewingTz));
      state.calendars = [...state.calendars, targetCal];
    } else if (!targetCal || !state.canEdit) {
      throw new Error('Select a writable Google Calendar first.');
    }

    imp.statusText = `Importing 0 of ${parsed.events.length}…`;
    render();

    const { created, failures } = await runWithAuthRetry(state.clientIdInput, () => importEventsBatch(
      targetCal.id,
      parsed.events,
      targetCal.timeZone,
      (prog) => {
        imp.progress = prog;
        imp.statusText = `Importing ${prog.done} of ${prog.total}…`;
        render();
      },
    ));

    // Switch directly to the target calendar and load all imported events
    await selectGoogleCalendar(targetCal, true);

    const failNote = failures.length ? ` (${failures.length} failed: ${failures[0].title})` : '';
    imp.resultMsg = {
      type: failures.length ? 'err' : 'ok',
      text: `${imp.target === 'new' ? `Created “${targetCal.summary}” and imported` : 'Imported'} ${created} event${created === 1 ? '' : 's'}${failNote}.`,
    };
    imp.statusText = 'Done!';
  } catch (err) {
    imp.resultMsg = { type: 'err', text: err.message || 'Import failed.' };
    if (err?.code === 'auth_expired') state.authExpired = true;
  } finally {
    imp.busy = false;
    render();
  }
}

function setViewingTz(tz) {
  if (!state.zones[tz]) return;
  const wasToday = state.anchorKey === formatDateKey(new Date(), state.viewingTz);
  state.viewingTz = tz;
  if (wasToday) {
    state.anchorKey = formatDateKey(new Date(), tz);
  }
  try {
    localStorage.setItem(STORAGE_VIEWING_TZ, tz);
  } catch {
    // ignore
  }
  render();
}

// Delegated click handler
document.addEventListener('click', async (e) => {
  const root = document.getElementById('root');
  if (!root || !root.contains(e.target)) return;

  // Close open calendar dropdown when clicking outside
  if (state.calMenuOpen && !e.target.closest('.cal-picker-wrap')) {
    state.calMenuOpen = false;
    render();
  }

  // Close open time picker popover when clicking outside
  if (state.eventForm?.openTimePicker && !e.target.closest('.time-field')) {
    state.eventForm.openTimePicker = null;
    render();
  }

  // Reset inline delete confirmation if clicking anything other than a delete button
  if ((state.confirmDeleteId || state.eventForm?.confirmDelete)
    && !e.target.closest('[data-action="delete-event"]')
    && !e.target.closest('[data-action="modal-delete"]')) {
    clearDeleteConfirm();
    render();
  }

  // Handle explicit delete button BEFORE checking card [data-event-id]
  const deleteBtn = e.target.closest('[data-action="delete-event"]');
  if (deleteBtn) {
    e.stopPropagation();
    const id = deleteBtn.dataset.eventId;
    if (state.confirmDeleteId === id) {
      await handleDeleteEvent(id);
    } else {
      clearDeleteConfirm();
      state.confirmDeleteId = id;
      render();
      confirmDeleteTimer = setTimeout(() => {
        state.confirmDeleteId = null;
        confirmDeleteTimer = null;
        render();
      }, 3000);
    }
    return;
  }

  // Check event clicks (Week .week-ev, Week all-day .ev, Day .ev-block, Month .month-bar, List .event-card)
  // BEFORE checking container slot-click so clicking an event in Week/Day always edits it!
  const evEl = e.target.closest('[data-event-id]');
  if (evEl && !evEl.classList.contains('mchip')) {
    const ev = state.events.find((x) => x.id === evEl.dataset.eventId);
    if (ev) {
      openEventEditor(ev);
      return;
    }
  }

  const actionEl = e.target.closest('[data-action]');
  if (actionEl) {
    const action = actionEl.dataset.action;

    // Prevent overlay close if click came from inside modal content
    if ((action === 'close-modal' || action === 'close-add-zone' || action === 'close-share' || action === 'close-import')
      && actionEl.classList.contains('modal-overlay')
      && e.target.closest('[data-stop-prop="1"]')) {
      return;
    }

    switch (action) {
      case 'select-tz':
        setViewingTz(actionEl.dataset.tz);
        return;

      case 'open-add-zone':
        state.addZoneOpen = true;
        state.addZoneTarget = 'viewing';
        state.zoneSearch = '';
        render();
        document.getElementById('zoneSearchInput')?.focus();
        return;

      case 'open-add-zone-from-form':
        state.addZoneOpen = true;
        state.addZoneTarget = 'form';
        state.zoneSearch = '';
        render();
        document.getElementById('zoneSearchInput')?.focus();
        return;

      case 'close-add-zone':
        state.addZoneOpen = false;
        render();
        return;

      case 'confirm-add-zone': {
        const tz = actionEl.dataset.tz;
        const entry = ZONE_CATALOG.find((z) => z.tz === tz);
        if (entry && !state.zones[tz]) {
          const color = EXTRA_COLORS[Object.keys(state.zones).length % EXTRA_COLORS.length];
          state.zones = { ...state.zones, [tz]: { ...entry, color } };
          saveCustomZones(state.zones);
        }
        state.addZoneOpen = false;
        if (state.addZoneTarget === 'form' && state.eventForm) {
          state.eventForm.timezone = tz;
        } else {
          setViewingTz(tz);
          return;
        }
        render();
        return;
      }

      case 'toggle-cal-menu':
        state.calMenuOpen = !state.calMenuOpen;
        render();
        return;

      case 'select-calendar': {
        const cal = state.calendars.find((c) => c.id === actionEl.dataset.calId);
        if (cal) await selectGoogleCalendar(cal, true);
        return;
      }

      case 'refresh':
        if (state.mode === 'google' && state.selectedCalendar) {
          await fetchEventsForCurrentWindow(state.selectedCalendar, { silent: false, retryAuth: true });
        }
        return;

      case 'export-json':
        exportBackupJson();
        return;

      case 'open-import':
        state.importState = {
          target: 'new',
          newCalName: 'Travel – Japan & Vancouver',
          rawJson: '',
          skipDuplicates: true,
          busy: false,
          progress: null,
          statusText: '',
          resultMsg: null,
        };
        render();
        return;

      case 'close-import':
        if (!state.importState?.busy) {
          state.importState = null;
          render();
        }
        return;

      case 'import-set-target':
        if (state.importState && !state.importState.busy) {
          state.importState.target = actionEl.dataset.target;
          state.importState.resultMsg = null;
          render();
        }
        return;

      case 'run-import':
        await handleRunImport();
        return;

      case 'open-share':
        state.shareOpen = true;
        state.shareMsg = null;
        render();
        return;

      case 'close-share':
        state.shareOpen = false;
        render();
        return;

      case 'copy-share-url': {
        const u = new URL(window.location.href);
        if (state.mode === 'google' && state.selectedCalendar?.id) {
          u.searchParams.set('calId', state.selectedCalendar.id);
        }
        try {
          await navigator.clipboard.writeText(u.toString());
          state.copiedShare = true;
          render();
          setTimeout(() => {
            state.copiedShare = false;
            render();
          }, 1800);
        } catch {
          state.shareMsg = { type: 'err', text: 'Could not copy automatically—select the link above.' };
          render();
        }
        return;
      }

      case 'google-signin':
        await handleGoogleSignIn(state.mode === 'google' ? 'select_account' : '');
        return;

      case 'quick-signin':
        await handleGoogleSignIn('');
        return;

      case 'google-signout':
        signOutGoogle();
        state.mode = 'demo';
        state.selectedCalendar = null;
        state.fetchedWindow = null;
        state.calendars = [];
        state.canEdit = true;
        state.events = loadDemoEvents();
        state.shareMsg = { type: 'ok', text: 'Signed out. Switched back to local demo preview.' };
        render();
        return;

      case 'dismiss-error':
        state.errorBanner = '';
        render();
        return;

      case 'dismiss-demo-banner':
        state.dismissedDemoBanner = true;
        render();
        return;

      case 'toast-undo': {
        const undoFn = state.toast?.onUndo;
        dismissToast();
        if (undoFn) await undoFn();
        return;
      }

      case 'dismiss-toast':
        dismissToast();
        return;

      case 'nav-prev':
        navigateAnchor(
          state.view === 'month'
            ? addMonths(state.anchorKey, -1)
            : addDays(state.anchorKey, state.view === 'day' ? -1 : -7),
        );
        return;

      case 'nav-next':
        navigateAnchor(
          state.view === 'month'
            ? addMonths(state.anchorKey, 1)
            : addDays(state.anchorKey, state.view === 'day' ? 1 : 7),
        );
        return;

      case 'nav-today':
        navigateAnchor(formatDateKey(new Date(), state.viewingTz));
        return;

      case 'set-view':
        setViewMode(actionEl.dataset.view);
        return;

      case 'open-day':
        e.stopPropagation();
        state.anchorKey = actionEl.dataset.date;
        setViewMode('day');
        return;

      case 'add-event':
        openNewEventForCurrentView();
        return;

      case 'slot-click': {
        if (!state.canEdit) return;
        const date = actionEl.dataset.date;
        const hour = Number(actionEl.dataset.hour || 9);
        const allDay = actionEl.dataset.allday === '1';
        openEventEditor(null, {
          date,
          startTime: `${pad2(hour)}:00`,
          allDay,
        });
        return;
      }

      case 'close-modal':
        clearDeleteConfirm();
        state.eventForm = null;
        render();
        return;

      case 'toggle-time-picker':
        if (state.eventForm) {
          const fk = actionEl.dataset.field;
          state.eventForm.openTimePicker = state.eventForm.openTimePicker === fk ? null : fk;
          render();
        }
        return;

      case 'pick-time':
        if (state.eventForm) {
          applyTimePick(state.eventForm, actionEl.dataset.field, actionEl.dataset.part, actionEl.dataset.val);
          render();
        }
        return;

      case 'form-select-tz':
        if (state.eventForm) {
          state.eventForm.timezone = actionEl.dataset.tz;
          render();
        }
        return;

      case 'modal-delete':
        if (state.eventForm?.id) {
          if (state.eventForm.confirmDelete) {
            await handleDeleteEvent(state.eventForm.id);
          } else {
            clearDeleteConfirm();
            state.eventForm.confirmDelete = true;
            render();
            confirmDeleteTimer = setTimeout(() => {
              if (state.eventForm) state.eventForm.confirmDelete = false;
              confirmDeleteTimer = null;
              render();
            }, 3000);
          }
        }
        return;

      case 'modal-save':
        if (state.eventForm && state.canEdit) {
          const res = buildEventPayloadFromForm(state.eventForm);
          if (res.error) {
            state.eventForm.error = res.error;
            render();
            return;
          }
          state.eventForm.error = '';
          state.eventForm.saving = true;
          render();
          try {
            await handleSaveEvent(res.payload, state.eventForm.id);
            clearDeleteConfirm();
            state.eventForm = null;
          } catch (err) {
            state.eventForm.saving = false;
            state.eventForm.error = err.message || 'Could not save event.';
            if (err.code === 'auth_expired') state.authExpired = true;
          }
          render();
        }
        return;
    }
  }

  // Click on empty month cell
  const cellEl = e.target.closest('.month-grid .cell');
  if (cellEl && state.canEdit) {
    openEventEditor(null, { date: cellEl.dataset.date });
  }
});

// Pointer drag-and-drop on month chips (and tap to edit)
document.addEventListener('pointerdown', (e) => {
  if (e.button !== undefined && e.button !== 0) return;
  const chip = e.target.closest('.month-grid .mchip[data-event-id]');
  if (!chip) return;
  const ev = state.events.find((x) => x.id === chip.dataset.eventId);
  if (!ev) return;

  e.stopPropagation();
  const rect = chip.getBoundingClientRect();
  const startX = e.clientX;
  const startY = e.clientY;
  let moved = false;
  let hoverDate = null;
  let prevTargetCell = null;

  const onMove = (me) => {
    const dist = Math.hypot(me.clientX - startX, me.clientY - startY);
    if (!moved && dist > 14 && state.canEdit) {
      moved = true;
      dragGhostEl = document.createElement('div');
      dragGhostEl.className = 'mchip drag-ghost';
      dragGhostEl.style.width = `${rect.width}px`;
      dragGhostEl.style.background = state.zones[ev.timezone]?.color || '#3D7EDB';
      dragGhostEl.textContent = ev.title;
      document.body.appendChild(dragGhostEl);
    }
    if (moved && dragGhostEl) {
      dragGhostEl.style.left = `${me.clientX - rect.width / 2}px`;
      dragGhostEl.style.top = `${me.clientY - 12}px`;
      const hit = document.elementFromPoint(me.clientX, me.clientY)?.closest('.month-grid .cell');
      if (prevTargetCell && prevTargetCell !== hit) {
        prevTargetCell.classList.remove('drop-target');
      }
      if (hit) {
        hit.classList.add('drop-target');
        hoverDate = hit.dataset.date;
      } else {
        hoverDate = null;
      }
      prevTargetCell = hit || null;
    }
  };

  const onUp = () => {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    if (prevTargetCell) prevTargetCell.classList.remove('drop-target');
    if (dragGhostEl) {
      dragGhostEl.remove();
      dragGhostEl = null;
    }
    if (moved) {
      if (hoverDate) handleMoveEvent(ev, hoverDate);
    } else {
      openEventEditor(ev);
    }
  };

  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
});

// Form inputs & search inputs
document.addEventListener('input', (e) => {
  const el = e.target;
  if (el.dataset.formField && state.eventForm) {
    const field = el.dataset.formField;
    if (field === 'allDay') return; // handled in change
    state.eventForm[field] = el.value;
    if (field === 'date' && !state.eventForm.endDateTouched) {
      state.eventForm.endDate = el.value;
    }
    if (field === 'endDate') {
      state.eventForm.endDateTouched = true;
    }
    return;
  }
  if (el.dataset.action === 'zone-search-input') {
    state.zoneSearch = el.value;
    const caret = el.selectionStart;
    render();
    const inp = document.getElementById('zoneSearchInput');
    if (inp) {
      inp.focus();
      if (typeof caret === 'number') inp.setSelectionRange(caret, caret);
    }
    return;
  }
  if (el.dataset.action === 'client-id-input') {
    state.clientIdInput = el.value;
    return;
  }
  if (el.dataset.action === 'import-cal-name' && state.importState) {
    state.importState.newCalName = el.value;
    return;
  }
  if (el.dataset.action === 'import-json-text' && state.importState) {
    state.importState.rawJson = el.value;
  }
});

document.addEventListener('paste', (e) => {
  const el = e.target;
  if (el?.dataset?.action === 'import-json-text' && state.importState) {
    setTimeout(() => {
      if (state.importState) {
        state.importState.rawJson = el.value;
        state.importState.resultMsg = null;
        render();
      }
    }, 0);
  }
});

document.addEventListener('change', async (e) => {
  const el = e.target;
  if (el.dataset.formField === 'allDay' && state.eventForm) {
    state.eventForm.allDay = el.checked;
    state.eventForm.openTimePicker = null;
    render();
  } else if ((el.dataset.formField === 'date' || el.dataset.formField === 'endDate') && state.eventForm) {
    const field = el.dataset.formField;
    state.eventForm[field] = el.value;
    if (field === 'date' && !state.eventForm.endDateTouched) {
      state.eventForm.endDate = el.value;
    }
    if (field === 'endDate') {
      state.eventForm.endDateTouched = true;
    }
    render();
  } else if (el.dataset.action === 'import-file' && state.importState) {
    const file = el.files?.[0];
    if (!file) return;
    try {
      state.importState.rawJson = await file.text();
      state.importState.resultMsg = null;
    } catch {
      state.importState.resultMsg = { type: 'err', text: 'Could not read that file.' };
    }
    render();
  } else if (el.dataset.action === 'import-json-text' && state.importState) {
    state.importState.rawJson = el.value;
    state.importState.resultMsg = null;
    render();
  } else if (el.dataset.action === 'import-cal-name' && state.importState) {
    state.importState.newCalName = el.value;
    render();
  } else if (el.dataset.action === 'import-skip-dupes' && state.importState) {
    state.importState.skipDuplicates = el.checked;
    render();
  }
});

// Keyboard shortcuts:
// Esc closes modals; 1/2/3 switches YVR/SFO/Tokyo; ArrowLeft/Right navigates;
// t = Today; n = New event; m/w/d/l = Month/Week/Day/List
document.addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const tag = document.activeElement?.tagName;
  const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

  if (e.key === 'Escape') {
    if (state.addZoneOpen) {
      state.addZoneOpen = false;
      render();
    } else if (state.eventForm) {
      clearDeleteConfirm();
      state.eventForm = null;
      render();
    } else if (state.shareOpen) {
      state.shareOpen = false;
      render();
    } else if (state.importState && !state.importState.busy) {
      state.importState = null;
      render();
    } else if (state.calMenuOpen) {
      state.calMenuOpen = false;
      render();
    } else if (state.toast) {
      dismissToast();
    }
    return;
  }

  if (typing || state.eventForm || state.addZoneOpen || state.shareOpen || state.importState) return;
  const k = e.key.toLowerCase();
  if (k === '1') setViewingTz(VANCOUVER_TZ);
  else if (k === '2') setViewingTz(SFO_TZ);
  else if (k === '3') setViewingTz(TOKYO_TZ);
  else if (e.key === 'ArrowLeft') {
    navigateAnchor(
      state.view === 'month'
        ? addMonths(state.anchorKey, -1)
        : addDays(state.anchorKey, state.view === 'day' ? -1 : -7),
    );
  } else if (e.key === 'ArrowRight') {
    navigateAnchor(
      state.view === 'month'
        ? addMonths(state.anchorKey, 1)
        : addDays(state.anchorKey, state.view === 'day' ? 1 : 7),
    );
  } else if (k === 't') navigateAnchor(formatDateKey(new Date(), state.viewingTz));
  else if (k === 'n') openNewEventForCurrentView();
  else if (k === 'm') setViewMode('month');
  else if (k === 'w') setViewMode('week');
  else if (k === 'd') setViewMode('day');
  else if (k === 'l') setViewMode('list');
});

// Auto-refresh from Google Calendar when returning to the tab (throttled to every 2 minutes)
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  if (state.mode !== 'google' || !state.selectedCalendar || state.loading) return;
  if (state.eventForm || state.shareOpen || state.addZoneOpen || state.importState) return;
  if (Date.now() - lastRefreshAt < AUTO_REFRESH_INTERVAL_MS) return;
  if (!isSignedIn()) return; // avoid unsolicited popups on focus; actions still auto-retry on click
  fetchEventsForCurrentWindow(state.selectedCalendar, { silent: true, retryAuth: false });
});

// Update ONLY the live clock text every 30s (no full DOM rebuild or scroll reset)
setInterval(updateLiveClockInPlace, 30000);

// Boot: restore Google session if token is still valid in sessionStorage
(async function boot() {
  render();
  const cid = state.clientIdInput;
  if (cid && restoreSession(cid)) {
    await loadGoogleCalendarsAndEvents();
  }
})();
