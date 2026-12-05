import { render, screen, within } from '@testing-library/react';
import { expect, test } from 'vitest';

import { DonutChart } from './donut-chart';

const slices = [
  { label: 'Drafting', value: 3, tone: 'primary' as const },
  { label: 'Offer', value: 1, tone: 'success' as const },
  { label: 'Rejected', value: 0, tone: 'destructive' as const },
];

test('the ring skips empty slices and fills it in proportion', () => {
  const { container } = render(
    <DonutChart title="By status" valueLabel="Applications" slices={slices} />,
  );
  const arcs = container.querySelectorAll('circle');
  expect(arcs).toHaveLength(2);
  const length = Number(arcs[0]?.getAttribute('stroke-dasharray')?.split(' ')[0]);
  expect(length).toBeCloseTo((2 * Math.PI * 40 * 3) / 4);
});

test('the donut has a table with every slice, including empty ones', () => {
  render(<DonutChart title="By status" valueLabel="Applications" slices={slices} />);
  const figure = screen.getByRole('figure', { name: 'By status' });
  const table = within(figure).getByRole('table', { name: 'By status' });
  expect(within(table).getAllByRole('row')).toHaveLength(4);
  expect(within(table).getByRole('row', { name: /Rejected\s*0/ })).toBeInTheDocument();
});

test('with nothing to count it says so', () => {
  render(<DonutChart title="By status" valueLabel="Applications" slices={[]} />);
  expect(screen.getByText('No data to show.')).toBeInTheDocument();
});
