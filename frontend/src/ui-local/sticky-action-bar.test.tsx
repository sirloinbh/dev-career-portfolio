import { render, screen } from '@testing-library/react';
import { expect, test } from 'vitest';

import { StickyActionBar } from './sticky-action-bar';

test('the bar keeps its buttons and sticks to the bottom edge', () => {
  render(
    <StickyActionBar>
      <button type="button">Save</button>
      <button type="button">Cancel</button>
    </StickyActionBar>,
  );
  const bar = screen.getByRole('button', { name: 'Save' }).parentElement;
  expect(bar).toHaveAttribute('data-slot', 'sticky-action-bar');
  expect(bar).toHaveClass('sticky', 'md:bottom-0');
  expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
});
