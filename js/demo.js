// Local demo dataset so the app is immediately interactive before connecting Google Calendar.

import { SFO_TZ, TOKYO_TZ, VANCOUVER_TZ, zonedDateTimeToDate } from './timezones.js';

const DEMO_STORAGE_KEY = 'travelCalDemoEvents_v1';

function makeTimed({ id, title, date, startHHMM, endHHMM, timezone, location = '', memo = '' }) {
  const start = zonedDateTimeToDate(date, startHHMM, timezone);
  const end = zonedDateTimeToDate(date, endHHMM, timezone);
  return {
    id,
    title,
    allDay: false,
    startDate: date,
    endDate: date,
    start: start.toISOString(),
    end: end.toISOString(),
    timezone,
    location,
    memo,
  };
}

function makeAllDay({ id, title, startDate, endDate, timezone, location = '', memo = '' }) {
  return {
    id,
    title,
    allDay: true,
    startDate,
    endDate,
    start: zonedDateTimeToDate(startDate, '00:00', timezone).toISOString(),
    end: zonedDateTimeToDate(endDate, '23:59', timezone).toISOString(),
    timezone,
    location,
    memo,
  };
}

export function createSeedDemoEvents() {
  return [
    makeAllDay({
      id: 'demo-tokyo-hotel',
      title: 'Stay in Shinjuku Granbell Hotel',
      startDate: '2026-12-01',
      endDate: '2026-12-05',
      timezone: TOKYO_TZ,
      location: 'Shinjuku, Tokyo',
      memo: 'Check-in 3:00 PM JST · Confirmation #JP-4821',
    }),
    makeTimed({
      id: 'demo-flight-hnd',
      title: 'Flight to Haneda (NH 115)',
      date: '2026-11-29',
      startHHMM: '19:05',
      endHHMM: '21:30',
      timezone: VANCOUVER_TZ,
      location: 'YVR International Terminal',
      memo: 'YVR is UTC-7 (BC permanent DST), 1 hour ahead of SFO!',
    }),
    makeTimed({
      id: 'demo-tsukiji',
      title: 'Tsukiji Outer Market Breakfast',
      date: '2026-12-02',
      startHHMM: '08:30',
      endHHMM: '10:30',
      timezone: TOKYO_TZ,
      location: 'Tsukiji, Chuo City, Tokyo',
      memo: 'Try switching between Tokyo, YVR, and SFO to see the day-shift check.',
    }),
    makeTimed({
      id: 'demo-teamlab',
      title: 'teamLab Borderless',
      date: '2026-12-03',
      startHHMM: '14:00',
      endHHMM: '16:30',
      timezone: TOKYO_TZ,
      location: 'Azabudai Hills, Tokyo',
    }),
    makeTimed({
      id: 'demo-family-call',
      title: 'Call family in SFO & YVR',
      date: '2026-12-08',
      startHHMM: '10:00',
      endHHMM: '10:45',
      timezone: TOKYO_TZ,
      location: 'Video call',
      memo: '10:00 AM Tokyo = 6:00 PM prev day YVR (UTC-7) = 5:00 PM prev day SFO (UTC-8)',
    }),
    makeAllDay({
      id: 'demo-richmond-stay',
      title: 'Stay hotel in Richmond',
      startDate: '2026-12-27',
      endDate: '2026-12-30',
      timezone: VANCOUVER_TZ,
      location: 'Richmond, BC',
    }),
    makeTimed({
      id: 'demo-meet-friends',
      title: 'Meet friends in Vancouver',
      date: '2026-12-27',
      startHHMM: '18:00',
      endHHMM: '20:30',
      timezone: VANCOUVER_TZ,
      location: 'Downtown Vancouver',
    }),
    makeTimed({
      id: 'demo-sfo-arrive',
      title: 'Arrive in SFO',
      date: '2026-12-30',
      startHHMM: '13:05',
      endHHMM: '14:00',
      timezone: SFO_TZ,
      location: 'San Francisco International Airport (SFO)',
      memo: 'Notice SFO is UTC-8 PST while YVR stays on UTC-7.',
    }),
  ];
}

export function loadDemoEvents() {
  try {
    const raw = localStorage.getItem(DEMO_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {
    // ignore
  }
  const seed = createSeedDemoEvents();
  saveDemoEvents(seed);
  return seed;
}

export function saveDemoEvents(events) {
  try {
    localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(events));
  } catch {
    // ignore
  }
}
