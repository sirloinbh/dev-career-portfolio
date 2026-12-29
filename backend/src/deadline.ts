// The deadline rule of postings and drafts in SQL (#443, #522); the screens have the same rule in
// frontend/src/deadline.ts. The exact time counts: a deadline at 00:00 closes at the end of the day before, and a day
// without a time is open for the whole day.

const seoulTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Seoul',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** The time of day now in Asia/Seoul as HH:MM, the clock the deadline times are read on. */
export const serviceTime = () => seoulTime.format(new Date());

/** The day a dated deadline closes, as an SQL expression over `applications`. */
const closingDay = `(deadline - COALESCE(deadline_time = time '00:00', false)::int)`;

/**
 * SQL condition: a dated deadline that closes from the day `$1` to `$2` days later and is still open at the time `$3`
 * (HH:MM) of that first day. With `$3` NULL the time of day is ignored.
 */
export const closesWithin = `deadline_kind = 'date' AND deadline IS NOT NULL
           AND ${closingDay} BETWEEN $1::date AND $1::date + $2::int
           AND NOT COALESCE(deadline = $1::date AND deadline_time <= $3::time, false)`;
