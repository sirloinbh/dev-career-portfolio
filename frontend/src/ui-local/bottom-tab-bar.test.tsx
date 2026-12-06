import { render, screen } from '@testing-library/react';
import { User } from 'lucide-react';
import { MemoryRouter } from 'react-router';
import { expect, test } from 'vitest';

import { HomeIcon } from '../lib/icons';
import { must } from '../test/must';
import { BottomTabBar } from './bottom-tab-bar';
import { isTabActive } from './tab-state';

const items = [
  { to: '/', label: 'Today', icon: HomeIcon },
  { to: '/educations', label: 'Profile', icon: User, activePaths: ['/careers', '/skills'] },
];

test('marks the tab of the current page, including its activePaths', () => {
  render(
    <MemoryRouter initialEntries={['/skills/3/edit']}>
      <BottomTabBar label="Quick menu" items={items} />
    </MemoryRouter>,
  );
  expect(screen.getByRole('link', { name: 'Profile' })).toHaveAttribute('aria-current', 'page');
  expect(screen.getByRole('link', { name: 'Today' })).not.toHaveAttribute('aria-current');
});

test('the root tab is current only on the root, and a path prefix needs a slash', () => {
  expect(isTabActive('/', must(items[0]))).toBe(true);
  expect(isTabActive('/careers', must(items[0]))).toBe(false);
  expect(isTabActive('/skillset', must(items[1]))).toBe(false);
});

test('renders the last slot after the tabs', () => {
  render(
    <MemoryRouter>
      <BottomTabBar label="Quick menu" items={items}>
        <button type="button">More</button>
      </BottomTabBar>
    </MemoryRouter>,
  );
  expect(screen.getAllByRole('listitem')).toHaveLength(3);
});
