// Main application controller for the zero-build Google Calendar-backed Travel Scheduler.

import { APP_CONFIG } from '../config.js';
import { loadDemoEvents, saveDemoEvents } from './demo.js';
import {
  canEditCalendar,
  createEvent,
  deleteEvent,
  listCalendars,
  listEvents,
  pickPreferredCalendar,
  restoreSession,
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
  renderTopbar,
  renderWeekView,
} from './views.js';

const STORAGE_VIEWING_TZ = 'travelCalViewingTz_v1';
const STORAGE_CUSTOM_ZONES = 'travelCalCustomZones_v1';
const STORAGE_CLIENT_ID = 'travelCalGoogleClientId_v1';
const STORAGE_SELECTED_CAL = 'travelCalSelectedCalId_v1';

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
  canEdit: true,
  calMenuOpen: false,

  events: loadDemoEvents(),
  zones: initialZones,
  viewingTz: savedTz,
  view: 'month',
  anchorKey: formatDateKey(new Date(), savedTz),
  maxChipsPerCell: 3,

  eventForm: null,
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

function render() {
  const root = document.getElementById('root');
  if (!root) return;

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
    </div>
  `;

  attachMonthObservers();
  scrollActiveTimeOptions();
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
    state.anchorKey = addMonths(state.anchorKey, e.deltaY > 0 ? 1 : -1);
    render();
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
      state.anchorKey = addMonths(state.anchorKey, dx < 0 ? 1 : -1);
      render();
    }
  }, { passive: true });
}

async function loadGoogleCalendarsAndEvents() {
  state.loading = true;
  state.errorBanner = '';
  state.authExpired = false;
  render();
  try {
    const calendars = await listCalendars();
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
  state.loading = true;
  state.errorBanner = '';
  if (persist) {
    try {
      localStorage.setItem(STORAGE_SELECTED_CAL, cal.id);
    } catch {
      // ignore
    }
  }
  render();
  try {
    const events = await listEvents(cal.id, cal.timeZone);
    state.events = events;
    absorbEventZones(events);
  } catch (err) {
    state.errorBanner = err.message || 'Failed to fetch events.';
    state.authExpired = err.code === 'auth_expired';
  } finally {
    state.loading = false;
    render();
  }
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
    const calTz = state.selectedCalendar.timeZone;
    const saved = existingId
      ? await updateEvent(state.selectedCalendar.id, existingId, payload, calTz)
      : await createEvent(state.selectedCalendar.id, payload, calTz);
    if (existingId) {
      state.events = state.events.map((e) => (e.id === existingId ? saved : e));
    } else {
      state.events = [...state.events, saved];
    }
    return;
  }

  // Demo mode persistence
  if (existingId) {
    state.events = state.events.map((e) => (e.id === existingId ? { ...e, ...payload, id: existingId } : e));
  } else {
    state.events = [...state.events, { ...payload, id: `demo-${Date.now()}` }];
  }
  saveDemoEvents(state.events);
}

async function handleDeleteEvent(eventId) {
  if (!state.canEdit) return;
  if (state.mode === 'google' && state.selectedCalendar) {
    try {
      await deleteEvent(state.selectedCalendar.id, eventId);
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

  const deltaDays = diffDays(origDateKey, targetDateKey);
  let payload;
  if (ev.allDay) {
    const startKey = ev.startDate || formatDateKey(new Date(ev.start), tz);
    const endKey = ev.endDate || startKey;
    const span = diffDays(startKey, endKey);
    const nextStart = addDays(startKey, deltaDays);
    const nextEnd = addDays(nextStart, span);
    payload = {
      ...ev,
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
      ...ev,
      startDate: nextNativeDate,
      endDate: formatDateKey(nextEndDt, tz),
      start: nextStartDt.toISOString(),
      end: nextEndDt.toISOString(),
    };
  }

  try {
    await handleSaveEvent(payload, ev.id);
  } catch (err) {
    state.errorBanner = err.message || 'Could not move event.';
    state.authExpired = err.code === 'auth_expired';
  }
  render();
}

function openEventEditor(ev, defaults = null) {
  state.eventForm = initEventFormState(ev, defaults, state.viewingTz);
  render();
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

// Delegated click & input handlers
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

  const actionEl = e.target.closest('[data-action]');
  if (actionEl) {
    const action = actionEl.dataset.action;

    // Prevent overlay close if click came from inside modal content
    if ((action === 'close-modal' || action === 'close-add-zone' || action === 'close-share')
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
          await selectGoogleCalendar(state.selectedCalendar, false);
        }
        return;

      case 'export-json':
        exportBackupJson();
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

      case 'nav-prev':
        state.anchorKey = state.view === 'month'
          ? addMonths(state.anchorKey, -1)
          : addDays(state.anchorKey, state.view === 'day' ? -1 : -7);
        render();
        return;

      case 'nav-next':
        state.anchorKey = state.view === 'month'
          ? addMonths(state.anchorKey, 1)
          : addDays(state.anchorKey, state.view === 'day' ? 1 : 7);
        render();
        return;

      case 'nav-today':
        state.anchorKey = formatDateKey(new Date(), state.viewingTz);
        render();
        return;

      case 'set-view':
        state.view = actionEl.dataset.view;
        render();
        return;

      case 'open-day':
        e.stopPropagation();
        state.anchorKey = actionEl.dataset.date;
        state.view = 'day';
        render();
        return;

      case 'add-event': {
        const todayInView = formatDateKey(new Date(), state.viewingTz);
        const defaultDate = state.view === 'month' && state.anchorKey.slice(0, 7) === todayInView.slice(0, 7)
          ? todayInView
          : state.anchorKey;
        openEventEditor(null, { date: defaultDate });
        return;
      }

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

      case 'delete-event':
        e.stopPropagation();
        await handleDeleteEvent(actionEl.dataset.eventId);
        return;

      case 'close-modal':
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
          await handleDeleteEvent(state.eventForm.id);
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

  // Click on an event card / block / bar / week ev (non-dragged)
  const evEl = e.target.closest('[data-event-id]');
  if (evEl && !evEl.classList.contains('mchip')) {
    const ev = state.events.find((x) => x.id === evEl.dataset.eventId);
    if (ev) openEventEditor(ev);
    return;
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
  }
});

document.addEventListener('change', (e) => {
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
  }
});

// Keyboard shortcuts: Esc closes modals; 1/2/3 switches YVR / SFO / Tokyo instantly
document.addEventListener('keydown', (e) => {
  const tag = document.activeElement?.tagName;
  const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';

  if (e.key === 'Escape') {
    if (state.addZoneOpen) {
      state.addZoneOpen = false;
      render();
    } else if (state.eventForm) {
      state.eventForm = null;
      render();
    } else if (state.shareOpen) {
      state.shareOpen = false;
      render();
    } else if (state.calMenuOpen) {
      state.calMenuOpen = false;
      render();
    }
    return;
  }

  if (typing || state.eventForm || state.addZoneOpen || state.shareOpen) return;
  if (e.key === '1') setViewingTz(VANCOUVER_TZ);
  if (e.key === '2') setViewingTz(SFO_TZ);
  if (e.key === '3') setViewingTz(TOKYO_TZ);
});

// Keep live clock chip fresh every 30s (only when no modal is open so focus isn't disturbed)
setInterval(() => {
  if (!state.eventForm && !state.addZoneOpen && !state.shareOpen && !state.calMenuOpen) {
    render();
  }
}, 30000);

// Boot: restore Google session if token is still valid in sessionStorage
(async function boot() {
  render();
  const cid = state.clientIdInput;
  if (cid && restoreSession(cid)) {
    await loadGoogleCalendarsAndEvents();
  }
})();
