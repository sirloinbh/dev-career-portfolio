import { render, screen, within } from '@testing-library/react';
import { expect, test } from 'vitest';

import { RadarChart } from './radar-chart';

test('the radar chart has a table with every value', () => {
  render(
    <RadarChart
      title="Top skills"
      valueLabel="Proficiency"
      max={5}
      data={[
        { label: 'TypeScript', value: 5 },
        { label: 'SQL', value: 3 },
        { label: 'Docker', value: 2 },
      ]}
    />,
  );
  const table = within(screen.getByRole('figure', { name: 'Top skills' })).getByRole('table');
  expect(within(table).getByRole('row', { name: /SQL\s*3/ })).toBeInTheDocument();
});

test('fewer than three skills is explained instead of drawn', () => {
  render(
    <RadarChart
      title="Top skills"
      valueLabel="Proficiency"
      max={5}
      data={[{ label: 'SQL', value: 3 }]}
    />,
  );
  expect(screen.getByText(/at least 3 skills/)).toBeInTheDocument();
});
