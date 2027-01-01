function formatFocusTime(minutes) {
  return minutes < 60 ? minutes + ' min' : (minutes / 60).toFixed(1) + ' h';
}

// The rolling window ends today. Calendar weeks already have Monday–Sunday labels.
export function computeWeeklyStats(daily = [], tasksCompleted = 0, currentStreak = 0, opts = {}) {
  const days = Array.from({ length: 7 }, (_, i) => daily[i] || { sessions: 0, total_seconds: 0 });

  const totalSeconds = days.reduce((sum, d) => sum + (d.total_seconds || 0), 0);
  const totalMinutes = Math.round(totalSeconds / 60);
  const totalSessions = days.reduce((sum, d) => sum + (d.sessions || 0), 0);

  const today = new Date();
  const chartDays = days.map((d, i) => {
    let label = d.label;
    let isToday = false;
    if (!label) {
      const date = new Date(today);
      date.setDate(today.getDate() - (6 - i));
      label = date.toLocaleDateString('en-US', { weekday: 'short' });
      isToday = i === 6;
    }
    return {
      label,
      isToday: !opts.isPastWeek && isToday,
      minutes: Math.round((d.total_seconds || 0) / 60),
    };
  });

  return {
    totalMinutes,
    totalSessions,
    tasksCompleted,
    totalHours: formatFocusTime(totalMinutes),
    chartDays,
    currentStreak,
  };
}