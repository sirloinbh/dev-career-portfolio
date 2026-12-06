import { render, screen, within } from '@testing-library/react';
import { expect, test } from 'vitest';

import { must } from '../test/must';
import { Timeline } from './timeline';

test('each entry shows its date and content in the order given', () => {
  render(
    <Timeline
      label="Changes"
      entries={[
        { key: 1, date: '2026-11-01', content: 'Started' },
        { key: 2, date: '2026-11-09', content: 'Sent' },
      ]}
    />,
  );
  const items = within(screen.getByRole('list', { name: 'Changes' })).getAllByRole('listitem');
  expect(items).toHaveLength(2);
  expect(items[0]).toHaveTextContent('Nov 1, 2026');
  expect(items[0]).toHaveTextContent('Started');
  expect(must(items[1]).querySelector('time')).toHaveAttribute('datetime', '2026-11-09');
});
