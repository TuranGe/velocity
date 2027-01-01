export function plural(n, unit) {
  return Number(n) === 1 ? unit : unit + 's';
}

export function counterDigits(value, minimum) {
  return String(value).padStart(minimum, '0').split('');
}

export function sessionDate(timestamp, now = new Date()) {
  const date = new Date(timestamp * 1000);
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  const day = date.toDateString() === now.toDateString() ? 'Today'
    : date.toDateString() === yesterday.toDateString() ? 'Yesterday'
    : date.toLocaleDateString('en-US', {
        month: 'short', day: 'numeric',
        year: date.getFullYear() === now.getFullYear() ? undefined : 'numeric'
      });
  const time = date.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  return day + ', ' + time;
}

export function rulerScale(hours) {
  if (!(hours > 0)) return { max: 1, ticks: [0, 0.2, 0.4, 0.6, 0.8] };
  const target = hours / 7;
  const base = 10 ** Math.floor(Math.log10(target));
  const step = [1, 2, 2.5, 5, 10].find(n => n * base >= target) * base;
  const count = Math.ceil(Number((hours / step).toPrecision(12)));
  return {
    max: Number((count * step).toPrecision(12)),
    ticks: Array.from({ length: count }, (_, i) => Number((i * step).toPrecision(12)))
  };
}

function ordinal(n) {
  const suffix = n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th','st','nd','rd'][n % 10] || 'th';
  return n + suffix;
}

export function rankMessage(me, previous) {
  if (!me) return '';
  if (me.rank == null) return 'Finish a focus session to get on the board.';
  if (me.rank === 1) return "You're in first place.";
  if (previous?.rank !== me.rank - 1) return '';
  const behind = previous.sessions - me.sessions;
  const place = ordinal(previous.rank) + ' place';
  if (behind === 0) return "You're tied with " + place + ' on sessions.';
  return behind > 0 ? "You're " + behind + ' ' + plural(behind, 'session') + ' behind ' + place + '.' : '';
}
