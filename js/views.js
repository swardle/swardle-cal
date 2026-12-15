// Renders Topbar (with 1-click YVR/SFO/Tokyo pills), Subbar, Month/Week/Day/List views, and Undo Toast.

import { ICONS, escapeHtml, renderFlagStamp } from './icons.js';
import {
  addDays,
  buildMonthCells,
  dayShiftMessage,
  formatDateKey,
  formatDayHeading,
  formatHourLabel,
  formatMonthHeading,
  formatOffsetLabel,
  formatShortTzLabel,
  formatTime12,
  formatTime24,
  formatWeekRangeHeading,
  formatWeekdayMonthDay,
  getHourInTz,
  parseDateKeyUTC,
} from './timezones.js';

const HOURS = Array.from({ length: 24 }, (_, i) => i);
const DOW_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const VIEWS = ['month', 'week', 'day', 'list'];
const WEEK_HOUR_PX = 44;

function getEventAllDaySpan(event) {
  const startKey = event.startDate || formatDateKey(new Date(event.start), event.timezone);
  const endKey = event.endDate || (event.end ? formatDateKey(new Date(event.end), event.timezone) : startKey);
  return { startKey, endKey: endKey >= startKey ? endKey : startKey };
}

function formatTimeRange12(ev, tz) {
  const start = new Date(ev.start);
  const startStr = formatTime12(start, tz);
  if (!ev.end) return startStr;
  const end = new Date(ev.end);
  if (Number.isNaN(end.getTime()) || end.getTime() <= start.getTime()) return startStr;
  return `${startStr} – ${formatTime12(end, tz)}`;
}

function getViewedReferenceDate(state) {
  const key = state.view === 'month' ? `${state.anchorKey.slice(0, 7)}-15` : state.anchorKey;
  const d = parseDateKeyUTC(key);
  d.setUTCHours(12, 0, 0, 0);
  return d;
}

export function renderTopbar(state) {
  const refDate = getViewedReferenceDate(state);
  const refMonthLabel = new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    month: 'short',
    year: 'numeric',
  }).format(refDate);
  const zoneKeys = Object.keys(state.zones);
  const activeCalName = state.mode === 'google'
    ? (state.selectedCalendar?.summary || 'Google Calendar')
    : 'Demo mode (local)';
  const readOnlyBadge = state.mode === 'google' && !state.canEdit
    ? `<span class="readonly-pill">View only</span>`
    : '';

  const tzPillsHtml = zoneKeys
    .map((tz) => {
      const z = state.zones[tz];
      const active = tz === state.viewingTz;
      const offset = formatOffsetLabel(refDate, tz);
      return `
        <button
          type="button"
          class="tz-tab${active ? ' active' : ''}"
          style="--zone-color:${escapeHtml(z.color)}"
          data-action="select-tz"
          data-tz="${escapeHtml(tz)}"
          title="View calendar in ${escapeHtml(z.fullName || z.name)} (${escapeHtml(offset)} in ${escapeHtml(refMonthLabel)})"
        >
          ${renderFlagStamp(z, true)}
          <span>${escapeHtml(z.name)}</span>
          <span class="tz-meta">${escapeHtml(offset)}</span>
        </button>
      `;
    })
    .join('');

  const calDropdownHtml = state.mode === 'google' && state.calendars.length > 0
    ? `
      <div class="cal-picker-wrap">
        <button type="button" class="btn ghost" data-action="toggle-cal-menu" title="Switch Google Calendar">
          ${ICONS.calendar}
          <span>${escapeHtml(activeCalName)}</span>
          ${ICONS.chevronDown}
        </button>
        ${state.calMenuOpen ? `
          <div class="cal-dropdown">
            ${state.calendars.map((c) => `
              <button
                type="button"
                class="opt${c.id === state.selectedCalendar?.id ? ' active' : ''}"
                data-action="select-calendar"
                data-cal-id="${escapeHtml(c.id)}"
              >
                <span class="cal-dot" style="background:${escapeHtml(c.backgroundColor)}"></span>
                <span>${escapeHtml(c.summary)}</span>
                <span class="opt-role">${c.accessRole === 'owner' || c.accessRole === 'writer' ? 'edit' : 'view'}</span>
              </button>
            `).join('')}
          </div>
        ` : ''}
      </div>
    `
    : '';

  const hasClientId = Boolean((state.clientIdInput || '').trim());
  const googleBtnHtml = state.mode === 'google'
    ? `
      <button type="button" class="btn ghost icon-only" data-action="refresh" title="Refresh from Google Calendar" ${state.loading ? 'disabled' : ''}>
        ${ICONS.refresh}
      </button>
    `
    : `
      <button type="button" class="btn google" data-action="${hasClientId ? 'quick-signin' : 'open-share'}" title="Sign in with Google Calendar" ${state.authBusy ? 'disabled' : ''}>
        ${ICONS.google}
        <span>${state.authBusy ? 'Signing in…' : (hasClientId ? 'Sign in with Google' : 'Connect Google')}</span>
      </button>
    `;

  const addBtnHtml = state.canEdit
    ? `
      <button type="button" class="btn primary" data-action="add-event">
        ${ICONS.plus}
        <span>Add event</span>
      </button>
    `
    : '';

  return `
    <div class="topbar">
      <div class="brand">
        <div class="mark">${ICONS.plane}</div>
        <div class="brand-text">
          <div class="name">Travel Scheduler</div>
          <div class="cal-subtitle">
            <span class="cal-dot ${state.mode === 'google' ? 'live' : 'demo'}"></span>
            <span>${escapeHtml(activeCalName)}</span>
            ${readOnlyBadge}
          </div>
        </div>
      </div>

      <div class="tz-switcher" role="tablist" aria-label="Viewing timezone">
        ${tzPillsHtml}
        <button type="button" class="tz-tab-add" data-action="open-add-zone" title="Add another city/timezone">
          ${ICONS.plus}
        </button>
      </div>

      <div class="topbar-actions">
        ${calDropdownHtml}
        ${googleBtnHtml}
        <button type="button" class="btn ghost" data-action="open-import" title="Import events from a Travel Scheduler JSON backup">
          ${ICONS.upload}
          <span>Import</span>
        </button>
        <button type="button" class="btn ghost" data-action="export-json" title="Download a JSON backup of events">
          ${ICONS.download}
          <span>Export</span>
        </button>
        <button type="button" class="btn ghost" data-action="open-share">
          ${ICONS.share}
          <span>Share</span>
        </button>
        ${addBtnHtml}
      </div>
    </div>
  `;
}

export function renderStatusBanner(state) {
  if (state.errorBanner) {
    return `
      <div class="status-banner error">
        <span>${escapeHtml(state.errorBanner)}</span>
        <div class="status-banner-actions">
          ${state.authExpired ? `<button type="button" class="banner-link" data-action="quick-signin">Sign in again</button>` : ''}
          <button type="button" class="banner-x" data-action="dismiss-error" aria-label="Dismiss">${ICONS.close}</button>
        </div>
      </div>
    `;
  }
  if (state.mode === 'demo' && !state.dismissedDemoBanner) {
    const hasClientId = Boolean((state.clientIdInput || '').trim());
    return `
      <div class="status-banner demo">
        <span>${hasClientId
          ? '<strong>Demo preview:</strong> Sign in with your Google account to view &amp; edit <strong>Travel – Japan</strong>.'
          : '<strong>Demo preview:</strong> Try switching between <strong>YVR (UTC−7)</strong>, <strong>SFO</strong>, and <strong>Tokyo</strong>—then connect your Google Calendar to sync <strong>Travel – Japan</strong> live with zero backend.'}</span>
        <div class="status-banner-actions">
          <button type="button" class="banner-link" data-action="${hasClientId ? 'quick-signin' : 'open-share'}">${hasClientId ? 'Sign in with Google' : 'Connect Google Calendar'}</button>
          <button type="button" class="banner-x" data-action="dismiss-demo-banner" aria-label="Dismiss">${ICONS.close}</button>
        </div>
      </div>
    `;
  }
  return '';
}

export function renderSubbar(state, weekStartKey, weekEndKey) {
  const now = new Date();
  const label = state.view === 'month'
    ? formatMonthHeading(state.anchorKey)
    : state.view === 'day'
      ? formatDayHeading(state.anchorKey)
      : formatWeekRangeHeading(weekStartKey, weekEndKey);

  const activeZone = state.zones[state.viewingTz];
  const nowStr = formatTime12(now, state.viewingTz);
  const tzAbbr = formatShortTzLabel(now, state.viewingTz);

  return `
    <div class="subbar">
      <div class="datenav">
        <button type="button" class="arrow" data-action="nav-prev" aria-label="Previous">${ICONS.chevronLeft}</button>
        <div class="label">${escapeHtml(label)}</div>
        <button type="button" class="arrow" data-action="nav-next" aria-label="Next">${ICONS.chevronRight}</button>
        <button type="button" class="today-btn" data-action="nav-today">Today</button>
      </div>
      <div class="subbar-right">
        <div class="tz-clock-chip" title="Current live time in selected timezone">
          ${ICONS.clock}
          <span>Now in ${escapeHtml(activeZone?.name || state.viewingTz)}:</span>
          <strong id="liveClockValue">${escapeHtml(nowStr)} ${escapeHtml(tzAbbr)}</strong>
        </div>
        <div class="viewswitch">
          ${VIEWS.map((v) => `
            <button type="button" class="v${state.view === v ? ' active' : ''}" data-action="set-view" data-view="${v}">
              ${v[0].toUpperCase() + v.slice(1)}
            </button>
          `).join('')}
        </div>
      </div>
    </div>
  `;
}

/**
 * Greedy lane packing for a week's spanning bars so non-overlapping stays share the same row.
 */
export function packWeekBarLanes(rawSegments) {
  const sorted = [...rawSegments].sort(
    (a, b) => a.startCol - b.startCol || (b.endCol - b.startCol) - (a.endCol - a.startCol),
  );
  const laneEndCols = [];
  return sorted.map((seg) => {
    let lane = laneEndCols.findIndex((lastEnd) => lastEnd < seg.startCol);
    if (lane === -1) {
      lane = laneEndCols.length;
      laneEndCols.push(seg.endCol);
    } else {
      laneEndCols[lane] = seg.endCol;
    }
    return { ...seg, lane };
  });
}

export function renderMonthView(state) {
  const todayKey = formatDateKey(new Date(), state.viewingTz);
  const cells = buildMonthCells(state.anchorKey);
  const numWeeks = cells.length / 7;
  const weeks = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));

  // Separate multi-day all-day bars from single-day chips
  const multiDayBars = [];
  const multiDayIds = new Set();
  for (const ev of state.events) {
    if (ev.allDay) {
      const { startKey, endKey } = getEventAllDaySpan(ev);
      if (endKey > startKey) {
        multiDayBars.push({ event: ev, startKey, endKey });
        multiDayIds.add(ev.id);
      }
    }
  }

  // Group single-day / timed events by viewing-timezone date
  const byDay = new Map();
  for (const ev of state.events) {
    if (multiDayIds.has(ev.id)) continue;
    const key = ev.allDay
      ? getEventAllDaySpan(ev).startKey
      : formatDateKey(new Date(ev.start), state.viewingTz);
    if (!byDay.has(key)) byDay.set(key, []);
    byDay.get(key).push(ev);
  }
  for (const list of byDay.values()) {
    list.sort((a, b) => new Date(a.start) - new Date(b.start));
  }

  // Compute spanning bar segments per week and pack non-overlapping bars into shared lanes
  const weekSegments = weeks.map((week) => {
    const wStart = week[0].key;
    const wEnd = week[6].key;
    const raw = [];
    for (const bar of multiDayBars) {
      if (bar.endKey < wStart || bar.startKey > wEnd) continue;
      const clampedStart = bar.startKey < wStart ? wStart : bar.startKey;
      const clampedEnd = bar.endKey > wEnd ? wEnd : bar.endKey;
      const startCol = week.findIndex((c) => c.key === clampedStart);
      const endCol = week.findIndex((c) => c.key === clampedEnd);
      if (startCol !== -1 && endCol !== -1) {
        raw.push({ event: bar.event, startCol, endCol });
      }
    }
    return packWeekBarLanes(raw);
  });

  const barCountByDay = {};
  weekSegments.forEach((segs, wIdx) => {
    segs.forEach((seg) => {
      for (let col = seg.startCol; col <= seg.endCol; col++) {
        const key = weeks[wIdx][col].key;
        barCountByDay[key] = Math.max(barCountByDay[key] || 0, seg.lane + 1);
      }
    });
  });

  const maxChips = state.maxChipsPerCell || 3;

  const cellsHtml = cells
    .map((cell, idx) => {
      const list = byDay.get(cell.key) || [];
      const isToday = cell.key === todayKey;
      const barLanes = barCountByDay[cell.key] || 0;
      const availableSlots = Math.max(1, maxChips - barLanes);
      const visible = list.length > availableSlots ? list.slice(0, Math.max(0, availableSlots - 1)) : list;
      const overflow = list.length - visible.length;
      const gridRow = Math.floor(idx / 7) + 2;
      const gridCol = (idx % 7) + 1;

      const chipsHtml = visible
        .map((ev) => {
          const z = state.zones[ev.timezone];
          const color = z?.color || '#3D7EDB';
          const timeHtml = !ev.allDay
            ? `<span class="time">${escapeHtml(formatTime12(new Date(ev.start), state.viewingTz))}</span>`
            : '';
          return `
            <div
              class="mchip"
              style="background:${escapeHtml(color)}22;color:${escapeHtml(color)}"
              data-event-id="${escapeHtml(ev.id)}"
              title="${escapeHtml(ev.title)}"
            >
              ${renderFlagStamp(z, true)}
              <span class="label">${escapeHtml(ev.title)}</span>
              ${timeHtml}
            </div>
          `;
        })
        .join('');

      const moreHtml = overflow > 0
        ? `<div class="mchip more" data-action="open-day" data-date="${cell.key}">+${overflow} more</div>`
        : '';

      return `
        <div
          class="cell${cell.inMonth ? '' : ' muted'}${isToday ? ' today' : ''}"
          data-date="${cell.key}"
          style="grid-row:${gridRow};grid-column:${gridCol}"
        >
          <div class="datenum"${barLanes > 0 ? ` style="margin-bottom:${20 * barLanes + 2}px"` : ''}>${cell.day}</div>
          ${chipsHtml}
          ${moreHtml}
        </div>
      `;
    })
    .join('');

  const barsHtml = weekSegments
    .flatMap((segs, wIdx) =>
      segs.map((seg) => {
        const z = state.zones[seg.event.timezone];
        const bg = z?.color || '#249A66';
        return `
          <div
            class="month-bar"
            data-event-id="${escapeHtml(seg.event.id)}"
            data-is-bar="1"
            style="grid-row:${wIdx + 2};grid-column:${seg.startCol + 1} / ${seg.endCol + 2};margin-top:${24 + 18 * seg.lane}px;background:${escapeHtml(bg)}"
            title="${escapeHtml(seg.event.title)}"
          >
            ${escapeHtml(seg.event.title)}
          </div>
        `;
      }),
    )
    .join('');

  return `
    <div class="month-grid" id="monthGrid" style="grid-template-rows:auto repeat(${numWeeks}, 1fr)">
      <div class="mchip" id="chipProbe" style="position:absolute;visibility:hidden;pointer-events:none" aria-hidden="true">
        <span class="flag-stamp flag-stamp-sm"></span><span class="label">Probe</span>
      </div>
      ${DOW_SHORT.map((d) => `<div class="dow">${d}</div>`).join('')}
      ${cellsHtml}
      ${barsHtml}
    </div>
  `;
}

/**
 * Compute side-by-side column positions and real duration pixel heights for a day's timed events.
 */
export function layoutWeekDayEvents(dayKey, events, viewingTz) {
  const items = [];
  for (const ev of events) {
    if (ev.allDay) continue;
    const start = new Date(ev.start);
    const end = ev.end ? new Date(ev.end) : new Date(start.getTime() + 3600000);
    const startKey = formatDateKey(start, viewingTz);
    const endKey = formatDateKey(end, viewingTz);
    if (dayKey < startKey || dayKey > endKey) continue;

    // Exclude events whose end lands cleanly on 00:00 of the next day
    if (dayKey === endKey && dayKey > startKey) {
      const endHHMM = formatTime24(end, viewingTz);
      if (endHHMM === '00:00') continue;
    }

    let startMin = 0;
    if (dayKey === startKey) {
      const [h, m] = formatTime24(start, viewingTz).split(':').map(Number);
      startMin = h * 60 + m;
    }

    let endMin = 1440;
    if (dayKey === endKey) {
      const [h, m] = formatTime24(end, viewingTz).split(':').map(Number);
      endMin = h * 60 + m;
      if (endMin <= startMin) endMin = Math.min(1440, startMin + 60);
    }

    const visualEnd = Math.min(1440, Math.max(startMin + 30, endMin));
    items.push({ ev, startMin, endMin, visualEnd, col: 0, colCount: 1 });
  }

  items.sort((a, b) => a.startMin - b.startMin || (b.visualEnd - b.startMin) - (a.visualEnd - a.startMin));

  // Partition into overlapping clusters and assign columns greedily within each cluster
  let cluster = [];
  let clusterMaxEnd = -1;

  const finalizeCluster = (group) => {
    if (!group.length) return;
    const colEnds = [];
    for (const item of group) {
      let col = colEnds.findIndex((e) => e <= item.startMin);
      if (col === -1) {
        col = colEnds.length;
        colEnds.push(item.visualEnd);
      } else {
        colEnds[col] = item.visualEnd;
      }
      item.col = col;
    }
    const count = colEnds.length;
    for (const item of group) item.colCount = count;
  };

  for (const item of items) {
    if (cluster.length > 0 && item.startMin >= clusterMaxEnd) {
      finalizeCluster(cluster);
      cluster = [];
      clusterMaxEnd = -1;
    }
    cluster.push(item);
    clusterMaxEnd = Math.max(clusterMaxEnd, item.visualEnd);
  }
  finalizeCluster(cluster);

  return items;
}

export function renderWeekView(state, weekStartKey) {
  const todayKey = formatDateKey(new Date(), state.viewingTz);
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStartKey, i));

  const allDayMap = new Map();
  for (const ev of state.events) {
    if (!ev.allDay) continue;
    const { startKey, endKey } = getEventAllDaySpan(ev);
    for (const d of days) {
      if (d >= startKey && d <= endKey) {
        if (!allDayMap.has(d)) allDayMap.set(d, []);
        allDayMap.get(d).push(ev);
      }
    }
  }
  const hasAllDay = allDayMap.size > 0;

  return `
    <div class="week-grid" id="weekGrid">
      <div class="week-grid-inner">
        <div class="week-header-row">
          <div class="corner"></div>
          ${days.map((d) => {
            const dt = parseDateKeyUTC(d);
            return `<div class="dow${d === todayKey ? ' today' : ''}">${DOW_SHORT[dt.getUTCDay()]} ${dt.getUTCDate()}</div>`;
          }).join('')}
        </div>

        ${hasAllDay ? `
          <div class="week-allday-row">
            <div class="hourlabel">All day</div>
            ${days.map((d) => `
              <div class="slot allday" data-action="slot-click" data-date="${d}" data-hour="9" data-allday="1">
                ${(allDayMap.get(d) || []).map((ev) => {
                  const color = state.zones[ev.timezone]?.color || '#249A66';
                  return `<div class="ev" style="background:${escapeHtml(color)}" data-event-id="${escapeHtml(ev.id)}" title="${escapeHtml(ev.title)}">${escapeHtml(ev.title)}</div>`;
                }).join('')}
              </div>
            `).join('')}
          </div>
        ` : ''}

        <div class="week-body-grid">
          <div class="week-hours-col">
            ${HOURS.map((h) => `<div class="hourlabel">${formatHourLabel(h)}</div>`).join('')}
          </div>
          ${days.map((d) => {
            const positioned = layoutWeekDayEvents(d, state.events, state.viewingTz);
            const slotsHtml = HOURS.map(
              (h) => `<div class="slot" data-action="slot-click" data-date="${d}" data-hour="${h}" data-allday="0"></div>`,
            ).join('');
            const eventsHtml = positioned.map(({ ev, startMin, endMin, col, colCount }) => {
              const color = state.zones[ev.timezone]?.color || '#3D7EDB';
              const topPx = (startMin / 60) * WEEK_HOUR_PX;
              const heightPx = Math.max(24, ((endMin - startMin) / 60) * WEEK_HOUR_PX - 2);
              const leftPct = (col / colCount) * 100;
              const widthPct = 100 / colCount;
              const timeRange = formatTimeRange12(ev, state.viewingTz);
              return `
                <div
                  class="week-ev"
                  data-event-id="${escapeHtml(ev.id)}"
                  style="top:${topPx.toFixed(1)}px;height:${heightPx.toFixed(1)}px;left:calc(${leftPct.toFixed(2)}% + 2px);width:calc(${widthPct.toFixed(2)}% - 4px);background:${escapeHtml(color)}"
                  title="${escapeHtml(ev.title)} (${escapeHtml(timeRange)})"
                >
                  <span class="wev-title">${escapeHtml(ev.title)}</span>
                  ${heightPx >= 36 ? `<span class="wev-time">${escapeHtml(timeRange)}</span>` : ''}
                </div>
              `;
            }).join('');
            return `<div class="week-day-col">${slotsHtml}${eventsHtml}</div>`;
          }).join('')}
        </div>
      </div>
    </div>
  `;
}

export function renderDayView(state) {
  const dayKey = state.anchorKey;
  const matching = state.events
    .filter((ev) => {
      if (ev.allDay) {
        const { startKey, endKey } = getEventAllDaySpan(ev);
        return dayKey >= startKey && dayKey <= endKey;
      }
      return formatDateKey(new Date(ev.start), state.viewingTz) === dayKey;
    })
    .sort((a, b) => new Date(a.start) - new Date(b.start));

  const allDay = matching.filter((e) => e.allDay);
  const timed = matching.filter((e) => !e.allDay);
  const byHour = new Map();
  for (const ev of timed) {
    const h = getHourInTz(new Date(ev.start), state.viewingTz);
    if (!byHour.has(h)) byHour.set(h, []);
    byHour.get(h).push(ev);
  }

  const renderBlock = (ev) => {
    const z = state.zones[ev.timezone];
    const start = new Date(ev.start);
    const sameTz = ev.timezone === state.viewingTz;
    const viewName = state.zones[state.viewingTz]?.shortName || state.viewingTz;
    const sub = ev.allDay
      ? `All day${ev.location ? ` · ${ev.location}` : ''}`
      : `${formatTimeRange12(ev, state.viewingTz)} ${viewName}${!sameTz ? ` · ${formatTimeRange12(ev, ev.timezone)} ${formatShortTzLabel(start, ev.timezone)}` : ''}${ev.location ? ` · ${ev.location}` : ''}`;

    return `
      <div class="ev-block" style="border-left-color:${escapeHtml(z?.color || '#3D7EDB')}" data-event-id="${escapeHtml(ev.id)}">
        ${renderFlagStamp(z, true)}
        <div>
          <div class="title">${escapeHtml(ev.title)}</div>
          <div class="sub">${escapeHtml(sub)}</div>
        </div>
      </div>
    `;
  };

  return `
    <div class="day-hourly" id="dayHourly">
      ${allDay.length > 0 ? `
        <div class="hourrow">
          <div class="hourlabel">All day</div>
          <div class="hourbody" data-action="slot-click" data-date="${dayKey}" data-hour="9" data-allday="1">
            ${allDay.map(renderBlock).join('')}
          </div>
        </div>
      ` : ''}
      ${HOURS.map((h) => `
        <div class="hourrow" data-hour-row="${h}">
          <div class="hourlabel">${formatHourLabel(h)}</div>
          <div class="hourbody" data-action="slot-click" data-date="${dayKey}" data-hour="${h}" data-allday="0">
            ${(byHour.get(h) || []).map(renderBlock).join('')}
          </div>
        </div>
      `).join('')}
    </div>
  `;
}

export function renderListView(state, weekStartKey, weekEndKey) {
  const todayKey = formatDateKey(new Date(), state.viewingTz);

  const inRange = state.events.filter((ev) => {
    if (ev.allDay) {
      const { startKey, endKey } = getEventAllDaySpan(ev);
      return endKey >= weekStartKey && startKey <= weekEndKey;
    }
    const key = formatDateKey(new Date(ev.start), state.viewingTz);
    return key >= weekStartKey && key <= weekEndKey;
  });

  inRange.sort((a, b) => new Date(a.start) - new Date(b.start));

  const groups = new Map();
  for (const ev of inRange) {
    const key = ev.allDay
      ? (getEventAllDaySpan(ev).startKey < weekStartKey ? weekStartKey : getEventAllDaySpan(ev).startKey)
      : formatDateKey(new Date(ev.start), state.viewingTz);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(ev);
  }

  const entries = [...groups.entries()].sort(([a], [b]) => (a < b ? -1 : 1));
  if (!entries.length) {
    return `
      <div class="main">
        <div class="empty-state">No events scheduled this week.${state.canEdit ? ' Click “Add event” to create one.' : ''}</div>
      </div>
    `;
  }

  const viewShort = state.zones[state.viewingTz]?.shortName || state.viewingTz;

  return `
    <div class="main">
      ${entries.map(([dayKey, list]) => {
        const isToday = dayKey === todayKey;
        const headingBase = formatWeekdayMonthDay(parseDateKeyUTC(dayKey), 'UTC');
        const heading = isToday ? `Today · ${headingBase}` : headingBase;

        return `
          <div class="day-group">
            <div class="day-heading">
              <span class="datechip${isToday ? ' today' : ''}">${escapeHtml(heading)}</span>
            </div>
            ${list.map((ev) => {
              const z = state.zones[ev.timezone];
              const start = new Date(ev.start);
              const sameTz = ev.timezone === state.viewingTz;
              const callout = dayShiftMessage(ev, state.viewingTz, state.zones);
              const isConfirming = state.confirmDeleteId === ev.id;

              const primaryTime = ev.allDay
                ? 'All day'
                : `${escapeHtml(formatTimeRange12(ev, ev.timezone))}${!sameTz ? `<span class="zn">${escapeHtml(formatShortTzLabel(start, ev.timezone))}</span>` : ''}`;

              const secondaryTime = ev.allDay
                ? (() => {
                    const { startKey, endKey } = getEventAllDaySpan(ev);
                    return endKey > startKey ? `${startKey} → ${endKey}` : 'Single day';
                  })()
                : sameTz
                  ? `same as viewing (${escapeHtml(viewShort)})`
                  : `${escapeHtml(formatTimeRange12(ev, state.viewingTz))} in ${escapeHtml(viewShort)}`;

              return `
                <div class="event-card" data-event-id="${escapeHtml(ev.id)}">
                  <div class="zonestrip" style="background:${escapeHtml(z?.color || '#3D7EDB')}"></div>
                  <div class="cardbody">
                    <div class="zonecol">
                      ${renderFlagStamp(z, false)}
                      <span class="zlabel">${escapeHtml(z?.shortName || ev.timezone)}</span>
                    </div>
                    <div class="perf"></div>
                    <div class="times">
                      <div class="time-primary">${primaryTime}</div>
                      <div class="time-secondary">${secondaryTime}</div>
                    </div>
                    <div class="details">
                      <div class="title">${escapeHtml(ev.title)}</div>
                      <div class="loc">${escapeHtml(ev.location || '—')}</div>
                      ${ev.memo ? `<div class="memo-preview">${escapeHtml(ev.memo)}</div>` : ''}
                    </div>
                  </div>
                  ${state.canEdit ? `
                    <button
                      type="button"
                      class="del-btn${isConfirming ? ' confirming' : ''}"
                      data-action="delete-event"
                      data-event-id="${escapeHtml(ev.id)}"
                      title="${isConfirming ? 'Click again to confirm deletion' : 'Delete event'}"
                    >
                      ${isConfirming ? 'Confirm?' : ICONS.trash}
                    </button>
                  ` : ''}
                </div>
                ${callout ? `<div class="callout-wrap"><span class="callout">${escapeHtml(callout)}</span></div>` : ''}
              `;
            }).join('')}
          </div>
        `;
      }).join('')}
    </div>
  `;
}

export function renderToast(state) {
  if (!state.toast) return '';
  return `
    <div class="toast-bar" role="status">
      <span>${escapeHtml(state.toast.message)}</span>
      ${state.toast.onUndo ? `<button type="button" class="toast-undo" data-action="toast-undo">Undo</button>` : ''}
      <button type="button" class="toast-close" data-action="dismiss-toast" aria-label="Dismiss">${ICONS.close}</button>
    </div>
  `;
}
