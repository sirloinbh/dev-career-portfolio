import { render, screen, within } from '@testing-library/react';
import { expect, test } from 'vitest';

import { GroupedList } from './grouped-list';

test('each group is a labeled section with a sticky heading above its content', () => {
  render(
    <GroupedList
      groups={[
        { key: '2026', heading: '2026', children: <p>newer</p> },
        { key: '2020', heading: '2020', children: <p>older</p> },
      ]}
    />,
  );
  const section = screen.getByRole('region', { name: '2026' });
  expect(within(section).getByRole('heading', { name: '2026' })).toHaveClass('sticky');
  expect(within(section).getByText('newer')).toBeInTheDocument();
  expect(screen.getAllByRole('heading')).toHaveLength(2);
});
