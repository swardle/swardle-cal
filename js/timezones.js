// Timezone engine with built-in YVR / SFO / Tokyo defaults and BC's permanent UTC-7 fix.
// British Columbia stayed on UTC-7 on November 1, 2026 instead of falling back to UTC-8,
// diverging from US Pacific Time (SFO / America/Los_Angeles) in winter months.

export const VANCOUVER_TZ = 'America/Vancouver';
export const SFO_TZ = 'America/Los_Angeles';
export const TOKYO_TZ = 'Asia/Tokyo';

// Nov 1, 2026 09:00 UTC (02:00 PDT — the moment BC did not fall back)
export const BC_PERMANENT_DST_MS = Date.UTC(2026, 10, 1, 9, 0);

export const DEFAULT_ZONES = {
  [VANCOUVER_TZ]: {
    tz: VANCOUVER_TZ,
    name: 'YVR',
    fullName: 'Vancouver (YVR)',
    shortName: 'YVR',
    countryCode: 'ca',
    color: '#249A66',
  },
  [SFO_TZ]: {
    tz: SFO_TZ,
    name: 'SFO',
    fullName: 'San Francisco (SFO)',
    shortName: 'SFO',
    countryCode: 'us',
    color: '#3D7EDB',
  },
  [TOKYO_TZ]: {
    tz: TOKYO_TZ,
    name: 'Tokyo',
    fullName: 'Tokyo (HND/NRT)',
    shortName: 'Tokyo',
    countryCode: 'jp',
    color: '#EF4B72',
  },
};

export const EXTRA_COLORS = [
  '#249A66',
  '#3D7EDB',
  '#EF4B72',
  '#B5850B',
  '#7C5CFC',
  '#0EA5A5',
  '#D9534F',
  '#4C6EF5',
  '#E8590C',
  '#0CA678',
  '#C2255C',
  '#5C7CFA',
];

export const ZONE_CATALOG = [
  { tz: 'America/New_York', name: 'New York', shortName: 'NYC', country: 'United States', countryCode: 'us' },
  { tz: 'America/Chicago', name: 'Chicago', shortName: 'CHI', country: 'United States', countryCode: 'us' },
  { tz: 'America/Denver', name: 'Denver', shortName: 'DEN', country: 'United States', countryCode: 'us' },
  { tz: 'Pacific/Honolulu', name: 'Hawaii', shortName: 'HNL', country: 'United States', countryCode: 'us' },
  { tz: 'America/Toronto', name: 'Toronto', shortName: 'YYZ', country: 'Canada', countryCode: 'ca' },
  { tz: 'America/Mexico_City', name: 'Mexico City', shortName: 'MEX', country: 'Mexico', countryCode: 'mx' },
  { tz: 'America/Sao_Paulo', name: 'São Paulo', shortName: 'GRU', country: 'Brazil', countryCode: 'br' },
  { tz: 'America/Argentina/Buenos_Aires', name: 'Buenos Aires', shortName: 'EZE', country: 'Argentina', countryCode: 'ar' },
  { tz: 'Europe/London', name: 'London', shortName: 'LHR', country: 'United Kingdom', countryCode: 'gb' },
  { tz: 'Europe/Dublin', name: 'Dublin', shortName: 'DUB', country: 'Ireland', countryCode: 'ie' },
  { tz: 'Europe/Paris', name: 'Paris', shortName: 'CDG', country: 'France', countryCode: 'fr' },
  { tz: 'Europe/Berlin', name: 'Berlin', shortName: 'BER', country: 'Germany', countryCode: 'de' },
  { tz: 'Europe/Amsterdam', name: 'Amsterdam', shortName: 'AMS', country: 'Netherlands', countryCode: 'nl' },
  { tz: 'Europe/Madrid', name: 'Madrid', shortName: 'MAD', country: 'Spain', countryCode: 'es' },
  { tz: 'Europe/Rome', name: 'Rome', shortName: 'FCO', country: 'Italy', countryCode: 'it' },
  { tz: 'Europe/Zurich', name: 'Zurich', shortName: 'ZRH', country: 'Switzerland', countryCode: 'ch' },
  { tz: 'Europe/Stockholm', name: 'Stockholm', shortName: 'ARN', country: 'Sweden', countryCode: 'se' },
  { tz: 'Europe/Warsaw', name: 'Warsaw', shortName: 'WAW', country: 'Poland', countryCode: 'pl' },
  { tz: 'Europe/Athens', name: 'Athens', shortName: 'ATH', country: 'Greece', countryCode: 'gr' },
  { tz: 'Europe/Istanbul', name: 'Istanbul', shortName: 'IST', country: 'Turkey', countryCode: 'tr' },
  { tz: 'Europe/Moscow', name: 'Moscow', shortName: 'MOW', country: 'Russia', countryCode: 'ru' },
  { tz: 'Africa/Cairo', name: 'Cairo', shortName: 'CAI', country: 'Egypt', countryCode: 'eg' },
  { tz: 'Africa/Johannesburg', name: 'Johannesburg', shortName: 'JNB', country: 'South Africa', countryCode: 'za' },
  { tz: 'Africa/Lagos', name: 'Lagos', shortName: 'LOS', country: 'Nigeria', countryCode: 'ng' },
  { tz: 'Asia/Dubai', name: 'Dubai', shortName: 'DXB', country: 'United Arab Emirates', countryCode: 'ae' },
  { tz: 'Asia/Jerusalem', name: 'Tel Aviv', shortName: 'TLV', country: 'Israel', countryCode: 'il' },
  { tz: 'Asia/Riyadh', name: 'Riyadh', shortName: 'RUH', country: 'Saudi Arabia', countryCode: 'sa' },
  { tz: 'Asia/Kolkata', name: 'India', shortName: 'DEL', country: 'India', countryCode: 'in' },
  { tz: 'Asia/Bangkok', name: 'Bangkok', shortName: 'BKK', country: 'Thailand', countryCode: 'th' },
  { tz: 'Asia/Singapore', name: 'Singapore', shortName: 'SIN', country: 'Singapore', countryCode: 'sg' },
  { tz: 'Asia/Hong_Kong', name: 'Hong Kong', shortName: 'HKG', country: 'Hong Kong', countryCode: 'hk' },
  { tz: 'Asia/Shanghai', name: 'Shanghai', shortName: 'PVG', country: 'China', countryCode: 'cn' },
  { tz: 'Asia/Taipei', name: 'Taipei', shortName: 'TPE', country: 'Taiwan', countryCode: 'tw' },
  { tz: 'Asia/Seoul', name: 'Seoul', shortName: 'ICN', country: 'South Korea', countryCode: 'kr' },
  { tz: 'Asia/Manila', name: 'Manila', shortName: 'MNL', country: 'Philippines', countryCode: 'ph' },
  { tz: 'Asia/Jakarta', name: 'Jakarta', shortName: 'CGK', country: 'Indonesia', countryCode: 'id' },
  { tz: 'Asia/Ho_Chi_Minh', name: 'Ho Chi Minh City', shortName: 'SGN', country: 'Vietnam', countryCode: 'vn' },
  { tz: 'Australia/Sydney', name: 'Sydney', shortName: 'SYD', country: 'Australia', countryCode: 'au' },
  { tz: 'Australia/Perth', name: 'Perth', shortName: 'PER', country: 'Australia', countryCode: 'au' },
  { tz: 'Pacific/Auckland', name: 'Auckland', shortName: 'AKL', country: 'New Zealand', countryCode: 'nz' },
];

export const pad2 = (n) => String(n).padStart(2, '0');

/**
 * Resolve effective IANA zone for a given Date.
 * Guarantees YVR stays on UTC-7 (Etc/GMT+7) from Nov 1, 2026 onward even on
 * browsers or phones with stale tzdata.
 */
export function resolveTz(date, tz) {
  if (tz === VANCOUVER_TZ && date.getTime() >= BC_PERMANENT_DST_MS) {
    return 'Etc/GMT+7';
  }
  return tz || VANCOUVER_TZ;
}

/**
 * Return YYYY-MM-DD for a Date instant in the target timezone.
 */
export function formatDateKey(date, tz) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: resolveTz(date, tz),
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const map = {};
  for (const p of parts) map[p.type] = p.value;
  return `${map.year}-${map.month}-${map.day}`;
}

export function parseDateKeyUTC(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function formatUTCDateKey(date) {
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`;
}

export function addDays(key, delta) {
  const d = parseDateKeyUTC(key);
  d.setUTCDate(d.getUTCDate() + delta);
  return formatUTCDateKey(d);
}

export function addMonths(key, delta) {
  const d = parseDateKeyUTC(key);
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + delta);
  return formatUTCDateKey(d);
}

export function diffDays(startKey, endKey) {
  return Math.round((parseDateKeyUTC(endKey).getTime() - parseDateKeyUTC(startKey).getTime()) / 86400000);
}

export function startOfWeekKey(key) {
  const d = parseDateKeyUTC(key);
  d.setUTCDate(d.getUTCDate() - d.getUTCDay());
  return formatUTCDateKey(d);
}

export function getOffsetMs(date, tz) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: resolveTz(date, tz),
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
    .formatToParts(date)
    .reduce((acc, p) => {
      if (p.type !== 'literal') acc[p.type] = p.value;
      return acc;
    }, {});
  const hour = parts.hour === '24' ? 0 : Number(parts.hour);
  const asUtc = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    hour,
    Number(parts.minute),
    Number(parts.second),
  );
  return asUtc - date.getTime();
}

/**
 * Convert a wall-clock YYYY-MM-DD + HH:MM in a given timezone to a UTC Date.
 * Runs a second pass to be exact across DST transitions.
 */
export function zonedDateTimeToDate(dateKey, hhmm, tz) {
  const [y, m, d] = dateKey.split('-').map(Number);
  const [hh, mm] = (hhmm || '00:00').split(':').map(Number);
  const naiveUtc = Date.UTC(y, m - 1, d, hh, mm, 0);
  const off1 = getOffsetMs(new Date(naiveUtc), tz);
  const guess = new Date(naiveUtc - off1);
  const off2 = getOffsetMs(guess, tz);
  return new Date(naiveUtc - off2);
}

/**
 * Format a Date instant as RFC 3339 with explicit numeric offset in `tz`,
 * e.g. "2026-12-08T19:05:00-07:00" for YVR.
 */
export function formatRfc3339InZone(date, tz) {
  const effectiveTz = resolveTz(date, tz);
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: effectiveTz,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
    .formatToParts(date)
    .reduce((acc, p) => {
      if (p.type !== 'literal') acc[p.type] = p.value;
      return acc;
    }, {});
  const hh = parts.hour === '24' ? '00' : parts.hour;
  const offsetMin = Math.round(getOffsetMs(date, tz) / 60000);
  const sign = offsetMin >= 0 ? '+' : '-';
  const absMin = Math.abs(offsetMin);
  const offH = pad2(Math.floor(absMin / 60));
  const offM = pad2(absMin % 60);
  return `${parts.year}-${parts.month}-${parts.day}T${hh}:${parts.minute}:${parts.second}${sign}${offH}:${offM}`;
}

export function formatTime12(date, tz) {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: resolveTz(date, tz),
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}

export function formatTime24(date, tz) {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: resolveTz(date, tz),
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const h = parts.find((p) => p.type === 'hour')?.value || '00';
  const m = parts.find((p) => p.type === 'minute')?.value || '00';
  return `${h === '24' ? '00' : h}:${m}`;
}

export function getHourInTz(date, tz) {
  const raw = new Intl.DateTimeFormat('en-US', {
    timeZone: resolveTz(date, tz),
    hour: '2-digit',
    hour12: false,
  }).format(date);
  return parseInt(raw, 10) % 24;
}

export function formatShortTzLabel(date, tz) {
  if (tz === VANCOUVER_TZ) return 'YVR';
  if (tz === TOKYO_TZ) return 'JST';
  if (tz === SFO_TZ) {
    const p = new Intl.DateTimeFormat('en-US', {
      timeZone: SFO_TZ,
      timeZoneName: 'short',
      hour: 'numeric',
    })
      .formatToParts(date)
      .find((x) => x.type === 'timeZoneName');
    return p ? p.value : 'PT';
  }
  const p = new Intl.DateTimeFormat('en-US', {
    timeZone: resolveTz(date, tz),
    timeZoneName: 'short',
    hour: 'numeric',
  })
    .formatToParts(date)
    .find((x) => x.type === 'timeZoneName');
  return p ? p.value : '';
}

export function formatOffsetLabel(date, tz) {
  const offsetMin = Math.round(getOffsetMs(date, tz) / 60000);
  const sign = offsetMin >= 0 ? '+' : '−';
  const absMin = Math.abs(offsetMin);
  const h = Math.floor(absMin / 60);
  const m = absMin % 60;
  return m ? `UTC${sign}${h}:${pad2(m)}` : `UTC${sign}${h}`;
}

export function formatWeekdayMonthDay(date, tz) {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: resolveTz(date, tz),
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(date);
}

export function formatMonthHeading(anchorKey) {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    month: 'long',
    year: 'numeric',
  }).format(parseDateKeyUTC(anchorKey));
}

export function formatDayHeading(anchorKey) {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(parseDateKeyUTC(anchorKey));
}

export function formatWeekRangeHeading(startKey, endKey) {
  const s = parseDateKeyUTC(startKey);
  const e = parseDateKeyUTC(endKey);
  const fmtMonth = (d) => new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', month: 'short' }).format(d);
  const yr = e.getUTCFullYear();
  if (s.getUTCMonth() === e.getUTCMonth() && s.getUTCFullYear() === e.getUTCFullYear()) {
    return `${fmtMonth(s)} ${s.getUTCDate()} – ${e.getUTCDate()}, ${yr}`;
  }
  return `${fmtMonth(s)} ${s.getUTCDate()} – ${fmtMonth(e)} ${e.getUTCDate()}, ${yr}`;
}

export function buildMonthCells(anchorKey) {
  const firstKey = `${anchorKey.slice(0, 7)}-01`;
  const first = parseDateKeyUTC(firstKey);
  const targetMonth = first.getUTCMonth();
  const startDow = first.getUTCDay();
  const cursor = new Date(first);
  cursor.setUTCDate(1 - startDow);
  const cells = [];
  for (let i = 0; i < 42; i++) {
    const d = new Date(cursor);
    d.setUTCDate(cursor.getUTCDate() + i);
    cells.push({
      key: formatUTCDateKey(d),
      inMonth: d.getUTCMonth() === targetMonth,
      day: d.getUTCDate(),
    });
  }
  return cells.slice(35, 42).every((c) => !c.inMonth) ? cells.slice(0, 35) : cells;
}

export function addHoursHHMM(hhmm, deltaHours) {
  const [h, m] = (hhmm || '09:00').split(':').map(Number);
  const total = (((h * 60 + m + deltaHours * 60) % 1440) + 1440) % 1440;
  return `${pad2(Math.floor(total / 60))}:${pad2(total % 60)}`;
}

export function formatHourLabel(hour24) {
  if (hour24 === 0) return '12 AM';
  if (hour24 === 12) return '12 PM';
  return hour24 < 12 ? `${hour24} AM` : `${hour24 - 12} PM`;
}

export function dayShiftMessage(event, viewingTz, zones) {
  if (event.allDay) return null;
  const start = new Date(event.start);
  const eventDay = formatDateKey(start, event.timezone);
  const viewDay = formatDateKey(start, viewingTz);
  if (eventDay === viewDay) return null;
  const eventTzLabel = formatShortTzLabel(start, event.timezone);
  const viewZoneName = zones[viewingTz]?.shortName || viewingTz;
  return `Day-shift: ${formatWeekdayMonthDay(start, event.timezone)} (${eventTzLabel}) → lands ${formatWeekdayMonthDay(start, viewingTz)} in ${viewZoneName}`;
}

export function ensureZoneInMap(tz, zonesMap) {
  if (!tz || zonesMap[tz]) return zonesMap;
  const catalogMatch = ZONE_CATALOG.find((z) => z.tz === tz);
  const colorIdx = Object.keys(zonesMap).length % EXTRA_COLORS.length;
  const fallbackName = tz.includes('/') ? tz.split('/').pop().replace(/_/g, ' ') : tz;
  return {
    ...zonesMap,
    [tz]: catalogMatch
      ? { ...catalogMatch, color: EXTRA_COLORS[colorIdx] }
      : {
          tz,
          name: fallbackName,
          shortName: fallbackName,
          countryCode: '',
          color: EXTRA_COLORS[colorIdx],
        },
  };
}
