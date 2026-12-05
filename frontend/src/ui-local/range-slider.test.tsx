import { fireEvent, render, screen } from '@testing-library/react';
import { expect, test, vi } from 'vitest';

import { RangeSlider } from './range-slider';

test('the slider is named, reads its value as text, and reports changes as numbers', () => {
  const onChange = vi.fn();
  render(
    <RangeSlider
      label="Zoom"
      value={80}
      min={40}
      max={160}
      valueText="80 px per year"
      onValueChange={onChange}
    />,
  );
  const slider = screen.getByRole('slider', { name: 'Zoom' });
  expect(slider).toHaveAttribute('aria-valuetext', '80 px per year');
  fireEvent.change(slider, { target: { value: '120' } });
  expect(onChange).toHaveBeenCalledWith(120);
});
