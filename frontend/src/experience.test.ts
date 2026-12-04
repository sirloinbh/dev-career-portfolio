import { expect, test } from 'vitest';

import { monthsText } from './experience';

test('months are written as years and months', () => {
  expect(monthsText(0)).toBe('0 months');
  expect(monthsText(1)).toBe('1 month');
  expect(monthsText(12)).toBe('1 year');
  expect(monthsText(13)).toBe('1 year 1 month');
  expect(monthsText(40)).toBe('3 years 4 months');
});
