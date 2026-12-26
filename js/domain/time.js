const ZONE = 'Asia/Jerusalem';

const parts = new Intl.DateTimeFormat('en-CA', {
  timeZone: ZONE, hourCycle: 'h23',
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
});

/** UTC ms to the "2026-12-31T21:00" form used by date inputs, in Israel time. */
export function millisToIsraelInput(ms) {
  const p = Object.fromEntries(parts.formatToParts(ms).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

/** The reverse. Whatever zone the device is in, the text is read as Israel time. */
export function israelToMillis(local) {
  const target = Date.parse(`${local}:00Z`);
  let ms = target;
  // Correct by the zone's offset; the second pass settles times near a clock change.
  for (let i = 0; i < 2; i++) ms += target - Date.parse(`${millisToIsraelInput(ms)}:00Z`);
  return ms;
}

const format = (options) => {
  const f = new Intl.DateTimeFormat('en-GB', { timeZone: ZONE, ...options });
  return (ms) => f.format(ms);
};
export const formatDay = format({ weekday: 'short', day: 'numeric', month: 'short' });
export const formatLongDay = format({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
export const formatTime = format({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
