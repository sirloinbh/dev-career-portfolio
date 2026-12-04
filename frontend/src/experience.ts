// How a number of months is written (#226). The totals themselves are worked out by the server (#355).

/** "3 years 4 months", "1 year", "5 months", or "0 months". */
export function monthsText(months: number) {
  const years = Math.floor(months / 12);
  const rest = months % 12;
  const unit = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const text = [years > 0 ? unit(years, 'year') : '', rest > 0 ? unit(rest, 'month') : '']
    .filter(Boolean)
    .join(' ');
  return text || '0 months';
}
