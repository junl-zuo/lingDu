const STATS_KEY = 'lingdu_reading_stats_v1';

type DailySecondsMap = Record<string, number>;

function todayKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function loadMap(): DailySecondsMap {
  try {
    const raw = localStorage.getItem(STATS_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    // ignore
  }
  return {};
}

export function recordReadingSeconds(seconds: number): void {
  if (seconds <= 0) return;
  const map = loadMap();
  const key = todayKey();
  map[key] = (map[key] || 0) + seconds;
  try {
    localStorage.setItem(STATS_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
}

export interface ReadingStatsSummary {
  todayMinutes: number;
  weekMinutes: number;
  streakDays: number;
  last7Days: Array<{ label: string; minutes: number; isToday: boolean }>;
}

export function getReadingStatsSummary(): ReadingStatsSummary {
  const map = loadMap();
  const now = new Date();
  const todayStr = todayKey(now);
  const todaySec = map[todayStr] || 0;

  // Last 7 days
  const last7Days: Array<{ label: string; minutes: number; isToday: boolean }> = [];
  let weekSec = 0;
  for (let offset = 6; offset >= 0; offset--) {
    const d = new Date(now);
    d.setDate(now.getDate() - offset);
    const k = todayKey(d);
    const sec = map[k] || 0;
    weekSec += sec;
    last7Days.push({
      label: offset === 0 ? '今天' : `${d.getMonth() + 1}/${d.getDate()}`,
      minutes: Math.round(sec / 60),
      isToday: offset === 0,
    });
  }

  // Consecutive reading streak
  let streakDays = 0;
  const cursor = new Date(now);
  // If user hasn't read today yet, check starting from yesterday
  if ((map[todayKey(cursor)] || 0) < 30) {
    cursor.setDate(cursor.getDate() - 1);
  }
  while ((map[todayKey(cursor)] || 0) >= 30) {
    streakDays++;
    cursor.setDate(cursor.getDate() - 1);
  }

  return {
    todayMinutes: Math.round(todaySec / 60),
    weekMinutes: Math.round(weekSec / 60),
    streakDays,
    last7Days,
  };
}
