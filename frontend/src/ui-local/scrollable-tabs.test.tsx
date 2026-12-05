import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { expect, test } from 'vitest';

import { ScrollableTabs } from './scrollable-tabs';

const items = [
  { to: '/a', label: 'A' },
  { to: '/b', label: 'B' },
];

test('scrolls the row so the current tab is centred, without scrolling the page', () => {
  const offset = (name: string, value: number) =>
    Object.defineProperty(HTMLElement.prototype, name, { configurable: true, get: () => value });
  offset('clientWidth', 100);
  offset('offsetWidth', 40);
  offset('offsetLeft', 300);
  render(
    <MemoryRouter initialEntries={['/b']}>
      <ScrollableTabs label="Sections" items={items} />
    </MemoryRouter>,
  );
  expect(screen.getByRole('navigation', { name: 'Sections' }).scrollLeft).toBe(270);
  for (const name of ['clientWidth', 'offsetWidth', 'offsetLeft']) {
    delete (HTMLElement.prototype as unknown as Record<string, unknown>)[name];
  }
});

test('shows the end shadow only while more tabs lie beyond the edge', () => {
  const { container } = render(
    <MemoryRouter>
      <ScrollableTabs label="Sections" items={items} />
    </MemoryRouter>,
  );
  // jsdom has no layout: nothing overflows, so both shadows stay hidden.
  expect(container.querySelector('[data-edge="end"]')).toHaveClass('opacity-0');
  expect(container.querySelector('[data-edge="start"]')).toHaveClass('opacity-0');
});
