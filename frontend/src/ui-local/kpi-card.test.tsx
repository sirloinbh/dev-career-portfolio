import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { expect, test } from 'vitest';

import { KpiCard } from './kpi-card';

test('a KPI card shows the number and links to the list it summarizes', () => {
  render(
    <MemoryRouter>
      <KpiCard
        label="Active applications"
        value="3"
        unit="open"
        note="Not closed yet"
        to="/applications"
      />
    </MemoryRouter>,
  );
  const link = screen.getByRole('link', {
    name: /Active applications\s*3\s*open\s*Not closed yet/,
  });
  expect(link).toHaveAttribute('href', '/applications');
});
