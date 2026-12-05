import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { expect, test } from 'vitest';

import { DateRangePicker } from './date-range-picker';

function Harness({
  withSwitch = true,
  endDisabled = false,
}: {
  withSwitch?: boolean;
  endDisabled?: boolean;
}) {
  const [start, setStart] = useState('2024-01-02');
  const [end, setEnd] = useState('2024-06-30');
  const [ongoing, setOngoing] = useState(false);
  return (
    <DateRangePicker
      start={{ id: 's', label: 'Start date', value: start, onChange: setStart }}
      end={{ id: 'e', label: 'End date', value: end, onChange: setEnd }}
      ongoing={
        withSwitch
          ? {
              id: 'o',
              label: 'Ongoing',
              checked: ongoing,
              onChange: (checked) => {
                setOngoing(checked);
                if (checked) setEnd('');
              },
            }
          : undefined
      }
      endDisabled={endDisabled}
    />
  );
}

test('both dates are text fields, not native date inputs', () => {
  render(<Harness />);
  expect(screen.getByLabelText('Start date')).toHaveAttribute('type', 'text');
  expect(screen.getByLabelText('End date')).toHaveValue('2024-06-30');
});

test('the Ongoing switch clears and locks the end date, and turning it off unlocks it', () => {
  render(<Harness />);
  fireEvent.click(screen.getByRole('switch', { name: 'Ongoing' }));
  expect(screen.getByLabelText('End date')).toBeDisabled();
  expect(screen.getByLabelText('End date')).toHaveValue('');
  fireEvent.click(screen.getByRole('switch', { name: 'Ongoing' }));
  expect(screen.getByLabelText('End date')).toBeEnabled();
});

test('without the switch the end date can still be locked by the form', () => {
  render(<Harness withSwitch={false} endDisabled />);
  expect(screen.queryByRole('switch')).not.toBeInTheDocument();
  expect(screen.getByLabelText('End date')).toBeDisabled();
});

test('the calendar does not offer days before the start date', () => {
  render(<Harness />);
  fireEvent.change(screen.getByLabelText('Start date'), { target: { value: '2024-06-15' } });
  fireEvent.click(screen.getByRole('button', { name: 'Pick end date from a calendar' }));
  expect(screen.getByRole('button', { name: 'June 14, 2024' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'June 16, 2024' })).toBeEnabled();
});
