import { render, screen } from '@testing-library/react';
import { expect, test } from 'vitest';

import { DashboardGrid } from './dashboard-layout';

test('the grid is one column first and widens with the screen', () => {
  render(
    <DashboardGrid kind="kpi" label="Key numbers">
      <p>one</p>
    </DashboardGrid>,
  );
  const grid = screen.getByRole('group', { name: 'Key numbers' });
  expect(grid).toHaveClass('grid-cols-1', 'sm:grid-cols-3');
});
