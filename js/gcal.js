// Pure-browser Google Calendar API v3 client using Google Identity Services (GIS).
// Zero backend, zero secret keys—access control is enforced by Google Calendar sharing.

import {
  VANCOUVER_TZ,
  addDays,
  formatDateKey,
  formatRfc3339InZone,
  zonedDateTimeToDate,
} from './timezones.js';

const CALENDAR_SCOPE = 'https://www.googleapis.com/auth/calendar';
const API_BASE = 'https://www.googleapis.com/calendar/v3';
const TOKEN_STORAGE_KEY = 'travelCalGisToken_v1';

let tokenClient = null;
let currentClientId = '';
let accessToken = null;
let tokenExpiresAt = 0;

function loadStoredToken(clientId) {
  try {
    const raw = sessionStorage.getItem(TOKEN_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed.clientId === clientId && parsed.accessToken && parsed.expiresAt > Date.now() + 30000) {
      return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function saveStoredToken(clientId, token, expiresAt) {
  try {
    sessionStorage.setItem(
      TOKEN_STORAGE_KEY,
      JSON.stringify({ clientId, accessToken: token, expiresAt }),
    );
  } catch {
    // ignore storage errors
  }
}

export function clearStoredToken() {
  accessToken = null;
  tokenExpiresAt = 0;
  try {
    sessionStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function isSignedIn() {
  return Boolean(accessToken && tokenExpiresAt > Date.now() + 15000);
}

export function restoreSession(clientId) {
  if (!clientId) return false;
  const stored = loadStoredToken(clientId);
  if (!stored) return false;
  currentClientId = clientId;
  accessToken = stored.accessToken;
  tokenExpiresAt = stored.expiresAt;
  return true;
}

function waitForGsi(timeoutMs = 6000) {
  return new Promise((resolve, reject) => {
    if (window.google?.accounts?.oauth2) {
      resolve(window.google.accounts.oauth2);
      return;
    }
    const start = Date.now();
    const timer = setInterval(() => {
      if (window.google?.accounts?.oauth2) {
        clearInterval(timer);
        resolve(window.google.accounts.oauth2);
      } else if (Date.now() - start > timeoutMs) {
        clearInterval(timer);
        reject(new Error('Google Sign-In library did not load. Check your internet connection.'));
      }
    }, 100);
  });
}

export async function signInWithGoogle(clientId, { prompt = '' } = {}) {
  if (!clientId || !clientId.trim()) {
    throw new Error('Add your Google OAuth Client ID first.');
  }
  const oauth2 = await waitForGsi();
  return new Promise((resolve, reject) => {
    currentClientId = clientId.trim();
    tokenClient = oauth2.initTokenClient({
      client_id: currentClientId,
      scope: CALENDAR_SCOPE,
      callback: (resp) => {
        if (resp.error) {
          reject(new Error(resp.error_description || resp.error || 'Google sign-in failed.'));
          return;
        }
        accessToken = resp.access_token;
        const ttlSec = Number(resp.expires_in || 3500);
        tokenExpiresAt = Date.now() + Math.max(60, ttlSec - 60) * 1000;
        saveStoredToken(currentClientId, accessToken, tokenExpiresAt);
        resolve(accessToken);
      },
      error_callback: (err) => {
        reject(new Error(err?.message || 'Google sign-in popup was closed or blocked.'));
      },
    });
    tokenClient.requestAccessToken({ prompt });
  });
}

export function signOutGoogle() {
  const token = accessToken;
  clearStoredToken();
  if (token && window.google?.accounts?.oauth2?.revoke) {
    try {
      window.google.accounts.oauth2.revoke(token, () => {});
    } catch {
      // ignore revoke errors
    }
  }
}

export async function runWithAuthRetry(clientId, fn) {
  try {
    if (!isSignedIn() && clientId) {
      await signInWithGoogle(clientId, { prompt: '' });
    }
    return await fn();
  } catch (err) {
    if (err?.code === 'auth_expired' && clientId) {
      await signInWithGoogle(clientId, { prompt: '' });
      return await fn();
    }
    throw err;
  }
}

async function gcalFetch(path, { method = 'GET', body } = {}) {
  if (!isSignedIn()) {
    const err = new Error('Google session expired. Click Sign in to reconnect.');
    err.code = 'auth_expired';
    throw err;
  }
  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 204) return null;
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    // non-json response
  }
  if (!res.ok) {
    if (res.status === 401) {
      clearStoredToken();
      const err = new Error('Google session expired. Click Sign in to refresh.');
      err.code = 'auth_expired';
      throw err;
    }
    const msg = json?.error?.message || `Google Calendar API error (HTTP ${res.status})`;
    const err = new Error(msg);
    err.status = res.status;
    throw err;
  }
  return json;
}

export async function listCalendars() {
  const items = [];
  let pageToken = '';
  for (let i = 0; i < 10; i++) {
    const qs = new URLSearchParams({ minAccessRole: 'reader', maxResults: '250' });
    if (pageToken) qs.set('pageToken', pageToken);
    const data = await gcalFetch(`/users/me/calendarList?${qs.toString()}`);
    if (Array.isArray(data?.items)) items.push(...data.items);
    if (!data?.nextPageToken) break;
    pageToken = data.nextPageToken;
  }
  return items.map((c) => ({
    id: c.id,
    summary: c.summaryOverride || c.summary || c.id,
    description: c.description || '',
    timeZone: c.timeZone || VANCOUVER_TZ,
    accessRole: c.accessRole || 'reader',
    primary: Boolean(c.primary),
    backgroundColor: c.backgroundColor || '#3D7EDB',
  }));
}

function normalizeName(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/[–—-]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

export function pickPreferredCalendar(calendars, { requestedId = '', preferredName = 'Travel – Japan' } = {}) {
  if (!calendars.length) return null;
  if (requestedId) {
    const byId = calendars.find((c) => c.id === requestedId);
    if (byId) return byId;
  }
  const target = normalizeName(preferredName);
  if (target) {
    const exact = calendars.find((c) => normalizeName(c.summary) === target);
    if (exact) return exact;
    const partial = calendars.find((c) => normalizeName(c.summary).includes(target));
    if (partial) return partial;
    const japan = calendars.find((c) => normalizeName(c.summary).includes('japan'));
    if (japan) return japan;
  }
  return calendars.find((c) => c.primary) || calendars[0];
}

export function canEditCalendar(calendar) {
  return Boolean(calendar && (calendar.accessRole === 'owner' || calendar.accessRole === 'writer'));
}

export function mapGoogleEventToApp(gEvent, calendarTimeZone = VANCOUVER_TZ) {
  const sharedProps = gEvent.extendedProperties?.shared
    ? { ...gEvent.extendedProperties.shared }
    : {};
  const sharedTz = sharedProps.travelZone;
  const allDay = Boolean(gEvent.start?.date && !gEvent.start?.dateTime);
  const timezone = sharedTz || gEvent.start?.timeZone || calendarTimeZone || VANCOUVER_TZ;

  if (allDay) {
    const startKey = gEvent.start.date;
    // Google Calendar all-day end.date is exclusive; convert to inclusive date key.
    const rawEndKey = gEvent.end?.date || addDays(startKey, 1);
    const inclusiveEndKey = rawEndKey > startKey ? addDays(rawEndKey, -1) : startKey;
    return {
      id: gEvent.id,
      title: gEvent.summary || '(Untitled)',
      allDay: true,
      startDate: startKey,
      endDate: inclusiveEndKey,
      start: zonedDateTimeToDate(startKey, '00:00', timezone).toISOString(),
      end: zonedDateTimeToDate(inclusiveEndKey, '23:59', timezone).toISOString(),
      timezone,
      location: gEvent.location || '',
      memo: gEvent.description || '',
      htmlLink: gEvent.htmlLink || '',
      sharedProps,
    };
  }

  const startIso = new Date(gEvent.start.dateTime).toISOString();
  const endIso = gEvent.end?.dateTime ? new Date(gEvent.end.dateTime).toISOString() : null;
  return {
    id: gEvent.id,
    title: gEvent.summary || '(Untitled)',
    allDay: false,
    startDate: formatDateKey(new Date(startIso), timezone),
    endDate: endIso ? formatDateKey(new Date(endIso), timezone) : null,
    start: startIso,
    end: endIso,
    timezone,
    location: gEvent.location || '',
    memo: gEvent.description || '',
    htmlLink: gEvent.htmlLink || '',
    sharedProps,
  };
}

export function mapAppEventToGoogle(eventData) {
  const tz = eventData.timezone || VANCOUVER_TZ;
  const payload = {
    summary: eventData.title,
    location: eventData.location || '',
    description: eventData.memo || '',
    extendedProperties: {
      shared: {
        ...(eventData.sharedProps || {}),
        travelZone: tz,
      },
    },
  };

  if (eventData.allDay) {
    const startKey = eventData.startDate || formatDateKey(new Date(eventData.start), tz);
    const endKey = eventData.endDate || (eventData.end ? formatDateKey(new Date(eventData.end), tz) : startKey);
    const safeEnd = endKey >= startKey ? endKey : startKey;
    payload.start = { date: startKey };
    payload.end = { date: addDays(safeEnd, 1) }; // exclusive end date for Google Calendar
  } else {
    const startDate = new Date(eventData.start);
    const endDate = eventData.end ? new Date(eventData.end) : new Date(startDate.getTime() + 3600000);
    payload.start = {
      dateTime: formatRfc3339InZone(startDate, tz),
      timeZone: tz,
    };
    payload.end = {
      dateTime: formatRfc3339InZone(endDate, tz),
      timeZone: tz,
    };
  }

  return payload;
}

export async function listEvents(calendarId, calendarTimeZone = VANCOUVER_TZ, { timeMin, timeMax } = {}) {
  const items = [];
  let pageToken = '';
  const encId = encodeURIComponent(calendarId);
  for (let i = 0; i < 10; i++) {
    const qs = new URLSearchParams({
      singleEvents: 'true',
      orderBy: 'startTime',
      maxResults: '2500',
    });
    if (timeMin) qs.set('timeMin', timeMin);
    if (timeMax) qs.set('timeMax', timeMax);
    if (pageToken) qs.set('pageToken', pageToken);
    const data = await gcalFetch(`/calendars/${encId}/events?${qs.toString()}`);
    if (Array.isArray(data?.items)) {
      for (const item of data.items) {
        if (item.status !== 'cancelled' && (item.start?.dateTime || item.start?.date)) {
          items.push(mapGoogleEventToApp(item, calendarTimeZone));
        }
      }
    }
    if (!data?.nextPageToken) break;
    pageToken = data.nextPageToken;
  }
  return items;
}

export async function createEvent(calendarId, eventData, calendarTimeZone = VANCOUVER_TZ) {
  const encId = encodeURIComponent(calendarId);
  const created = await gcalFetch(`/calendars/${encId}/events`, {
    method: 'POST',
    body: mapAppEventToGoogle(eventData),
  });
  return mapGoogleEventToApp(created, calendarTimeZone);
}

export async function updateEvent(calendarId, eventId, eventData, calendarTimeZone = VANCOUVER_TZ) {
  const encId = encodeURIComponent(calendarId);
  const encEvt = encodeURIComponent(eventId);
  const updated = await gcalFetch(`/calendars/${encId}/events/${encEvt}`, {
    method: 'PATCH',
    body: mapAppEventToGoogle(eventData),
  });
  return mapGoogleEventToApp(updated, calendarTimeZone);
}

export async function deleteEvent(calendarId, eventId) {
  const encId = encodeURIComponent(calendarId);
  const encEvt = encodeURIComponent(eventId);
  await gcalFetch(`/calendars/${encId}/events/${encEvt}`, {
    method: 'DELETE',
  });
}

export function buildGoogleCalendarSettingsUrl(calendarId) {
  if (!calendarId) return 'https://calendar.google.com/calendar/u/0/r/settings';
  try {
    const bytes = new TextEncoder().encode(calendarId);
    const bin = Array.from(bytes, (b) => String.fromCharCode(b)).join('');
    return `https://calendar.google.com/calendar/u/0/r/settings/calendar/${encodeURIComponent(btoa(bin))}`;
  } catch {
    return 'https://calendar.google.com/calendar/u/0/r/settings';
  }
}
