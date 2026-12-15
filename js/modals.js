// Modals: Event Add/Edit/View (with custom scroll-snap 12h time picker), Add Zone, and Share & Google Connect.

import { buildGoogleCalendarSettingsUrl, parseImportedCalendarJson } from './gcal.js';
import { ICONS, escapeHtml, renderFlagStamp } from './icons.js';
import {
  VANCOUVER_TZ,
  ZONE_CATALOG,
  addDays,
  addHoursHHMM,
  formatDateKey,
  formatTime12,
  formatTime24,
  pad2,
  zonedDateTimeToDate,
} from './timezones.js';

function parseHHMMto12(hhmm) {
  const [h24, m] = (hhmm || '09:00').split(':').map(Number);
  let h12 = h24 % 12;
  if (h12 === 0) h12 = 12;
  return { h12, m, period: h24 >= 12 ? 'PM' : 'AM' };
}

function to24HHMM(h12, m, period) {
  let h = h12 % 12;
  if (period === 'PM') h += 12;
  return `${pad2(h)}:${pad2(m)}`;
}

function renderTimePickerField(fieldKey, label, hhmm, openPickerKey) {
  const { h12, m, period } = parseHHMMto12(hhmm);
  const isOpen = openPickerKey === fieldKey;
  const hours = Array.from({ length: 12 }, (_, i) => i + 1);
  const mins = Array.from({ length: 60 }, (_, i) => i);

  return `
    <div class="field time-field" data-time-field="${fieldKey}">
      <label>${escapeHtml(label)}</label>
      <button type="button" class="time-trigger" data-action="toggle-time-picker" data-field="${fieldKey}">
        <span>${pad2(h12)}:${pad2(m)} ${period}</span>
        ${ICONS.clock}
      </button>
      ${isOpen ? `
        <div class="time-popover">
          <div class="time-col">
            ${hours.map((hr) => `
              <button type="button" class="time-opt${hr === h12 ? ' active' : ''}" data-action="pick-time" data-field="${fieldKey}" data-part="h" data-val="${hr}">${hr}</button>
            `).join('')}
          </div>
          <div class="time-col">
            ${mins.map((mn) => `
              <button type="button" class="time-opt${mn === m ? ' active' : ''}" data-action="pick-time" data-field="${fieldKey}" data-part="m" data-val="${mn}">${pad2(mn)}</button>
            `).join('')}
          </div>
          <div class="time-col">
            ${['AM', 'PM'].map((p) => `
              <button type="button" class="time-opt${p === period ? ' active' : ''}" data-action="pick-time" data-field="${fieldKey}" data-part="p" data-val="${p}">${p}</button>
            `).join('')}
          </div>
        </div>
      ` : ''}
    </div>
  `;
}

export function initEventFormState(event, defaults, viewingTz) {
  const tz = event?.timezone || defaults?.timezone || viewingTz || VANCOUVER_TZ;
  const startDate = event
    ? (event.startDate || formatDateKey(new Date(event.start), tz))
    : (defaults?.date || formatDateKey(new Date(), viewingTz));
  const endDate = event && event.allDay
    ? (event.endDate || (event.end ? formatDateKey(new Date(event.end), tz) : startDate))
    : startDate;
  const startTime = event && !event.allDay
    ? formatTime24(new Date(event.start), tz)
    : (defaults?.startTime || '09:00');
  const endTime = event && !event.allDay && event.end
    ? formatTime24(new Date(event.end), tz)
    : addHoursHHMM(startTime, 1);

  return {
    id: event?.id || null,
    htmlLink: event?.htmlLink || '',
    sharedProps: event?.sharedProps ? { ...event.sharedProps } : {},
    title: event?.title || '',
    date: startDate,
    endDate,
    startTime,
    endTime,
    endTimeTouched: Boolean(event?.end),
    endDateTouched: endDate !== startDate,
    timezone: tz,
    location: event?.location || '',
    memo: event?.memo || '',
    allDay: event ? Boolean(event.allDay) : Boolean(defaults?.allDay),
    openTimePicker: null,
    confirmDelete: false,
    error: '',
    saving: false,
  };
}

export function applyTimePick(form, fieldKey, part, rawVal) {
  const cur = parseHHMMto12(form[fieldKey]);
  const next = { ...cur };
  if (part === 'h') next.h12 = Number(rawVal);
  if (part === 'm') next.m = Number(rawVal);
  if (part === 'p') next.period = rawVal;
  const nextHHMM = to24HHMM(next.h12, next.m, next.period);
  form[fieldKey] = nextHHMM;
  if (fieldKey === 'startTime' && !form.endTimeTouched) {
    form.endTime = addHoursHHMM(nextHHMM, 1);
  }
  if (fieldKey === 'endTime') {
    form.endTimeTouched = true;
  }
}

export function buildEventPayloadFromForm(form) {
  if (!form.title.trim()) return { error: 'Title is required.' };
  if (!form.date) return { error: 'Date is required.' };
  if (!form.allDay && !form.startTime) return { error: 'Start time is required.' };
  if (form.allDay && form.endDate < form.date) {
    return { error: 'End date must be on or after the start date.' };
  }

  const tz = form.timezone || VANCOUVER_TZ;
  const sharedProps = form.sharedProps ? { ...form.sharedProps } : {};
  if (form.allDay) {
    const endDate = form.endDate || form.date;
    return {
      payload: {
        title: form.title.trim(),
        allDay: true,
        startDate: form.date,
        endDate,
        start: zonedDateTimeToDate(form.date, '00:00', tz).toISOString(),
        end: zonedDateTimeToDate(endDate, '23:59', tz).toISOString(),
        timezone: tz,
        location: form.location.trim(),
        memo: form.memo.trim(),
        sharedProps,
      },
    };
  }

  const startDt = zonedDateTimeToDate(form.date, form.startTime, tz);
  const endDateKey = form.endTime && form.endTime < form.startTime ? addDays(form.date, 1) : form.date;
  const endDt = form.endTime
    ? zonedDateTimeToDate(endDateKey, form.endTime, tz)
    : new Date(startDt.getTime() + 3600000);

  return {
    payload: {
      title: form.title.trim(),
      allDay: false,
      startDate: form.date,
      endDate: endDateKey,
      start: startDt.toISOString(),
      end: endDt.toISOString(),
      timezone: tz,
      location: form.location.trim(),
      memo: form.memo.trim(),
      sharedProps,
    },
  };
}

export function renderEventModal(state) {
  const form = state.eventForm;
  if (!form) return '';
  const readOnly = !state.canEdit;
  const zoneKeys = Object.keys(state.zones);
  const previewStart = !form.allDay && form.date && form.startTime
    ? zonedDateTimeToDate(form.date, form.startTime, form.timezone)
    : null;

  const previewConversions = previewStart
    ? ['America/Vancouver', 'America/Los_Angeles', 'Asia/Tokyo']
        .filter((tz) => state.zones[tz])
        .map((tz) => {
          const dKey = formatDateKey(previewStart, tz);
          const dayNote = dKey !== form.date
            ? ` (${new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' }).format(new Date(`${dKey}T00:00:00Z`))})`
            : '';
          return `${state.zones[tz].name}: ${formatTime12(previewStart, tz)}${dayNote}`;
        })
        .join(' · ')
    : '';

  return `
    <div class="modal-overlay" data-action="close-modal">
      <div class="modal-wrap" data-stop-prop="1">
        <div class="screen">
          <div class="modal-header">
            <div class="t">${readOnly ? 'Event details' : (form.id ? 'Edit event' : 'New event')}</div>
            <button type="button" class="x" data-action="close-modal" aria-label="Close">${ICONS.close}</button>
          </div>

          <div class="form">
            <div class="field">
              <label>Title</label>
              <input
                type="text"
                placeholder="e.g. Flight to Haneda"
                value="${escapeHtml(form.title)}"
                data-form-field="title"
                ${readOnly ? 'disabled' : ''}
              />
            </div>

            ${form.allDay ? `
              <div class="row2">
                <div class="field">
                  <label>Date</label>
                  <input type="date" value="${escapeHtml(form.date)}" data-form-field="date" ${readOnly ? 'disabled' : ''} />
                </div>
                <div class="field">
                  <label>End date</label>
                  <input type="date" value="${escapeHtml(form.endDate)}" min="${escapeHtml(form.date)}" data-form-field="endDate" ${readOnly ? 'disabled' : ''} />
                </div>
              </div>
            ` : `
              <div class="field">
                <label>Date</label>
                <input type="date" value="${escapeHtml(form.date)}" data-form-field="date" ${readOnly ? 'disabled' : ''} />
              </div>
            `}

            <div class="checkbox-row">
              <input type="checkbox" id="allDayCheckbox" ${form.allDay ? 'checked' : ''} data-form-field="allDay" ${readOnly ? 'disabled' : ''} />
              <label for="allDayCheckbox">All day</label>
            </div>

            ${!form.allDay ? `
              <div class="row2">
                ${renderTimePickerField('startTime', 'Start time', form.startTime, readOnly ? null : form.openTimePicker)}
                ${renderTimePickerField('endTime', 'End time', form.endTime, readOnly ? null : form.openTimePicker)}
              </div>
            ` : ''}

            <div class="field">
              <label>Event Zone</label>
              <div class="zone-select">
                ${zoneKeys.map((tz) => {
                  const z = state.zones[tz];
                  const sel = form.timezone === tz;
                  return `
                    <button
                      type="button"
                      class="zopt${sel ? ' selected' : ''}"
                      style="${sel ? `background:${escapeHtml(z.color)}` : ''}"
                      data-action="form-select-tz"
                      data-tz="${escapeHtml(tz)}"
                      ${readOnly ? 'disabled' : ''}
                    >
                      ${renderFlagStamp(z, true)}
                      <span>${escapeHtml(z.name)}</span>
                    </button>
                  `;
                }).join('')}
                ${!readOnly ? `
                  <button type="button" class="zopt add" data-action="open-add-zone-from-form">
                    ${ICONS.plus}
                    <span>Add zone</span>
                  </button>
                ` : ''}
              </div>
              ${previewConversions ? `<div class="hint">${escapeHtml(previewConversions)}</div>` : ''}
            </div>

            <div class="field">
              <label>Location</label>
              <input
                type="text"
                placeholder="e.g. Haneda Airport Terminal 3"
                value="${escapeHtml(form.location)}"
                data-form-field="location"
                ${readOnly ? 'disabled' : ''}
              />
            </div>

            <div class="field">
              <label>Memo</label>
              <textarea
                placeholder="Optional notes…"
                rows="3"
                data-form-field="memo"
                ${readOnly ? 'disabled' : ''}
              >${escapeHtml(form.memo)}</textarea>
            </div>

            ${form.error ? `<div class="err">${escapeHtml(form.error)}</div>` : ''}
          </div>

          <div class="modal-footer">
            <div>
              ${!readOnly && form.id ? `
                <button type="button" class="btn danger${form.confirmDelete ? ' confirming' : ''}" data-action="modal-delete" ${form.saving ? 'disabled' : ''}>
                  ${ICONS.trash}
                  <span>${form.confirmDelete ? 'Confirm delete?' : 'Delete'}</span>
                </button>
              ` : (form.htmlLink ? `<a class="btn ghost" href="${escapeHtml(form.htmlLink)}" target="_blank" rel="noopener">Open in Google</a>` : '')}
            </div>
            <div style="display:flex;gap:10px">
              <button type="button" class="btn ghost" data-action="close-modal">${readOnly ? 'Close' : 'Cancel'}</button>
              ${!readOnly ? `
                <button type="button" class="btn primary" data-action="modal-save" ${form.saving ? 'disabled' : ''}>
                  ${form.saving ? 'Saving…' : 'Save'}
                </button>
              ` : ''}
            </div>
          </div>
        </div>
      </div>
    </div>
  `;
}

export function renderAddZoneModal(state) {
  if (!state.addZoneOpen) return '';
  const q = (state.zoneSearch || '').trim().toLowerCase();
  const existing = new Set(Object.keys(state.zones));
  const matches = ZONE_CATALOG.filter((z) => !existing.has(z.tz)).filter(
    (z) => !q || z.name.toLowerCase().includes(q) || z.country.toLowerCase().includes(q) || z.shortName.toLowerCase().includes(q),
  );

  return `
    <div class="modal-overlay" data-action="close-add-zone">
      <div class="modal-wrap" data-stop-prop="1">
        <div class="screen">
          <div class="modal-header">
            <div class="t">Add a timezone</div>
            <button type="button" class="x" data-action="close-add-zone" aria-label="Close">${ICONS.close}</button>
          </div>
          <div class="zone-search">
            <input
              type="text"
              id="zoneSearchInput"
              placeholder="Search city or country…"
              value="${escapeHtml(state.zoneSearch || '')}"
              data-action="zone-search-input"
            />
          </div>
          <div class="zone-catalog-list">
            ${matches.length === 0
              ? `<div class="empty-state" style="padding:20px">No matches.</div>`
              : matches.map((z) => `
                  <button type="button" class="zone-catalog-item" data-action="confirm-add-zone" data-tz="${escapeHtml(z.tz)}">
                    ${renderFlagStamp(z, true)}
                    <div>
                      <div class="nm">${escapeHtml(z.name)}</div>
                      <div class="sub">${escapeHtml(z.country)} · ${escapeHtml(z.tz)}</div>
                    </div>
                  </button>
                `).join('')}
          </div>
        </div>
      </div>
    </div>
  `;
}

export function renderShareModal(state) {
  if (!state.shareOpen) return '';
  const connected = state.mode === 'google';
  const origin = window.location.origin;
  const shareUrl = (() => {
    const u = new URL(window.location.href);
    if (connected && state.selectedCalendar?.id) {
      u.searchParams.set('calId', state.selectedCalendar.id);
    }
    return u.toString();
  })();
  const displayUrl = shareUrl.replace(/^https?:\/\//, '');
  const gcalSettingsUrl = buildGoogleCalendarSettingsUrl(state.selectedCalendar?.id);

  const configuredInFile = Boolean(state.hasHardcodedClientId);
  const showSetupOpen = !configuredInFile && !connected;

  return `
    <div class="modal-overlay" data-action="close-share">
      <div class="modal-wrap" data-stop-prop="1">
        <div class="screen">
          <div class="modal-header">
            <div class="t">Google Calendar &amp; Sharing</div>
            <button type="button" class="x" data-action="close-share" aria-label="Close">${ICONS.close}</button>
          </div>

          <div class="share-body">
            <p>
              Events live directly in Google Calendar. Control who can <em>View</em> or <em>Edit</em> right inside Google Calendar's sharing settings.
            </p>

            <div class="field">
              <label>App link to share with invited people</label>
              <div class="link-box">
                <div class="url">${escapeHtml(displayUrl)}</div>
                <button type="button" class="copy" data-action="copy-share-url">${state.copiedShare ? 'Copied!' : 'Copy'}</button>
              </div>
              <div class="hint">Visitors sign in with their own Google account and only see calendars you've shared with them.</div>
            </div>

            <div class="gcal-section">
              <h3>Google Calendar Connection</h3>
              ${connected ? `
                <div class="gcal-status">
                  <span class="cal-dot live"></span>
                  <span>Connected · ${escapeHtml(state.selectedCalendar?.summary || 'Google Calendar')} (${escapeHtml(state.selectedCalendar?.accessRole || 'reader')})</span>
                </div>
                <div class="inline-actions">
                  <a class="btn ghost" href="${escapeHtml(gcalSettingsUrl)}" target="_blank" rel="noopener">Manage sharing in Google Calendar ↗</a>
                  <button type="button" class="btn ghost" data-action="google-signout">Sign out</button>
                </div>
              ` : `
                <div class="gcal-status">
                  <span class="cal-dot demo"></span>
                  <span>Not signed in (using local demo events)</span>
                </div>
              `}

              <div class="inline-actions">
                <button type="button" class="btn primary" data-action="google-signin" ${state.authBusy ? 'disabled' : ''}>
                  ${ICONS.google}
                  <span>${state.authBusy ? 'Signing in…' : (connected ? 'Switch Google account' : 'Sign in with Google')}</span>
                </button>
              </div>

              ${state.shareMsg ? `<div class="gcal-msg ${state.shareMsg.type}">${escapeHtml(state.shareMsg.text)}</div>` : ''}

              <details${showSetupOpen ? ' open' : ''}>
                <summary style="cursor:pointer;font-size:12px;font-weight:600;color:var(--slate);padding:4px 0">Owner setup (Google OAuth Client ID)</summary>
                <div style="display:flex;flex-direction:column;gap:10px;margin-top:10px">
                  <div class="field">
                    <label>Google OAuth 2.0 Web Client ID (public, not a secret)</label>
                    <input
                      type="text"
                      placeholder="1234567890-xxxx.apps.googleusercontent.com"
                      value="${escapeHtml(state.clientIdInput)}"
                      data-action="client-id-input"
                    />
                    <div class="hint">
                      Hardcode this in <code>config.js</code> before pushing to GitHub so your wife &amp; guests never have to see or touch this section.
                    </div>
                  </div>
                  <div class="note-strip">
                    <strong>One-time 3-minute Google Cloud setup:</strong>
                    <ol class="setup-steps">
                      <li>Open <strong>Google Cloud Console → APIs &amp; Services → Enable Google Calendar API</strong>.</li>
                      <li>Go to <strong>OAuth consent screen</strong> (External, keep in <strong>Testing</strong> mode) and add your + your wife's/friends' Gmail addresses under <strong>Test users</strong> (up to 100, no verification needed).</li>
                      <li>Go to <strong>Credentials → Create OAuth client ID → Web application</strong>.</li>
                      <li>Under <strong>Authorized JavaScript origins</strong>, add <code>${escapeHtml(origin)}</code>.</li>
                      <li>Paste the Client ID into <code>config.js</code> (or above) and click <strong>Sign in with Google</strong>.</li>
                    </ol>
                  </div>
                </div>
              </details>
            </div>
          </div>

          <div class="modal-footer">
            <div></div>
            <button type="button" class="btn primary" data-action="close-share">Done</button>
          </div>
        </div>
      </div>
    </div>
  `;
}

export function renderImportModal(state) {
  const imp = state.importState;
  if (!imp) return '';

  const connected = state.mode === 'google';
  let preview = null;
  let parseErr = '';
  if (imp.rawJson.trim()) {
    try {
      preview = parseImportedCalendarJson(imp.rawJson, { skipDuplicates: imp.skipDuplicates });
    } catch (err) {
      parseErr = err.message;
    }
  }

  const pct = imp.progress && imp.progress.total > 0
    ? Math.round((imp.progress.done / imp.progress.total) * 100)
    : 0;
  const canRun = Boolean(
    connected
    && preview
    && preview.events.length > 0
    && !imp.busy
    && (imp.target !== 'new' || imp.newCalName.trim().length > 0)
    && (imp.target !== 'current' || state.canEdit),
  );

  return `
    <div class="modal-overlay" data-action="close-import">
      <div class="modal-wrap" data-stop-prop="1">
        <div class="screen">
          <div class="modal-header">
            <div class="t">Import Calendar JSON</div>
            <button type="button" class="x" data-action="close-import" aria-label="Close" ${imp.busy ? 'disabled' : ''}>${ICONS.close}</button>
          </div>

          <div class="form">
            ${!connected ? `
              <div class="gcal-msg err">
                Sign in with Google first to create a new Google Calendar and import your events.
                <div style="margin-top:8px">
                  <button type="button" class="btn primary" data-action="quick-signin" ${state.authBusy ? 'disabled' : ''}>
                    ${ICONS.google}
                    <span>${state.authBusy ? 'Signing in…' : 'Sign in with Google'}</span>
                  </button>
                </div>
              </div>
            ` : ''}

            <div class="field">
              <label>Destination</label>
              <div class="import-mode-tabs">
                <button
                  type="button"
                  class="import-mode-tab${imp.target === 'new' ? ' active' : ''}"
                  data-action="import-set-target"
                  data-target="new"
                  ${imp.busy ? 'disabled' : ''}
                >Create new calendar</button>
                <button
                  type="button"
                  class="import-mode-tab${imp.target === 'current' ? ' active' : ''}"
                  data-action="import-set-target"
                  data-target="current"
                  ${imp.busy || !connected || !state.canEdit ? 'disabled' : ''}
                >Add to current</button>
              </div>
            </div>

            ${imp.target === 'new' ? `
              <div class="field">
                <label>New Google Calendar name</label>
                <input
                  type="text"
                  placeholder="e.g. Travel – Japan & Vancouver"
                  value="${escapeHtml(imp.newCalName)}"
                  data-action="import-cal-name"
                  ${imp.busy ? 'disabled' : ''}
                />
              </div>
            ` : `
              <div class="note-strip">
                Events will be added to <strong>${escapeHtml(state.selectedCalendar?.summary || 'your current calendar')}</strong>.
              </div>
            `}

            <div class="field">
              <label>Export JSON file (from Travel Scheduler)</label>
              <div class="file-drop-row">
                <input
                  type="file"
                  id="importFileInput"
                  accept=".json,application/json"
                  data-action="import-file"
                  ${imp.busy ? 'disabled' : ''}
                />
              </div>
              <div class="hint">Or paste the exported JSON below:</div>
              <textarea
                rows="4"
                placeholder='{"events":[...]}'
                data-action="import-json-text"
                style="margin-top:6px;font-family:ui-monospace,monospace;font-size:11.5px"
                ${imp.busy ? 'disabled' : ''}
              >${escapeHtml(imp.rawJson)}</textarea>
            </div>

            <div class="checkbox-row">
              <input
                type="checkbox"
                id="importSkipDupes"
                ${imp.skipDuplicates ? 'checked' : ''}
                data-action="import-skip-dupes"
                ${imp.busy ? 'disabled' : ''}
              />
              <label for="importSkipDupes">Skip exact duplicate events</label>
            </div>

            ${parseErr ? `<div class="err">${escapeHtml(parseErr)}</div>` : ''}

            ${preview ? `
              <div class="gcal-msg ok">
                <strong>${preview.events.length}</strong> event${preview.events.length === 1 ? '' : 's'} ready to import
                ${preview.skippedDuplicates ? ` · ${preview.skippedDuplicates} exact duplicate${preview.skippedDuplicates === 1 ? '' : 's'} skipped` : ''}
                ${preview.fixedCount ? ` · ${preview.fixedCount} invalid end time${preview.fixedCount === 1 ? '' : 's'} auto-fixed` : ''}.
                Preserves every event's YVR / SFO / Tokyo flag and color.
              </div>
            ` : ''}

            ${imp.progress ? `
              <div style="display:flex;flex-direction:column;gap:6px">
                <div style="font-size:12px;font-weight:600;color:var(--ink)">${escapeHtml(imp.statusText || `Importing ${imp.progress.done} of ${imp.progress.total}…`)}</div>
                <div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>
              </div>
            ` : ''}

            ${imp.resultMsg ? `<div class="gcal-msg ${imp.resultMsg.type}">${escapeHtml(imp.resultMsg.text)}</div>` : ''}
          </div>

          <div class="modal-footer">
            <div></div>
            <div style="display:flex;gap:10px">
              <button type="button" class="btn ghost" data-action="close-import" ${imp.busy ? 'disabled' : ''}>Close</button>
              <button type="button" class="btn primary" data-action="run-import" ${canRun ? '' : 'disabled'}>
                ${imp.busy ? 'Importing…' : (imp.target === 'new' ? 'Create calendar & import' : 'Import events')}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;
}
