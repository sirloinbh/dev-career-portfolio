import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { expect, test } from 'vitest';

import { knownValues, useRefreshList } from './list-query';

test('known values are distinct, most used first, and ignore blanks, spaces and case', () => {
  const rows = [
    { v: 'Seoul Univ' },
    { v: ' seoul univ ' },
    { v: 'KAIST' },
    { v: null },
    { v: '' },
    { v: 'Yonsei' },
    { v: 'Yonsei' },
    { v: 'Yonsei' },
  ];
  expect(knownValues(rows, (r) => r.v)).toEqual(['Yonsei', 'Seoul Univ', 'KAIST']);
});

test('a write refreshes the Dashboard and the search results along with the list', async () => {
  const client = new QueryClient();
  const reads = { list: 0, dashboard: 0, search: 0, other: 0 };
  const seed = (key: string, name: keyof typeof reads) =>
    client.fetchQuery({ queryKey: [key], queryFn: () => ++reads[name], staleTime: Infinity });
  await Promise.all([
    seed('/api/careers', 'list'),
    seed('/api/dashboard', 'dashboard'),
    seed('/api/search?q=kakao', 'search'),
    seed('/api/settings', 'other'),
  ]);
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const { result } = renderHook(() => useRefreshList('/api/careers'), { wrapper });
  await result.current();
  expect(client.getQueryState(['/api/careers'])?.isInvalidated).toBe(true);
  expect(client.getQueryState(['/api/dashboard'])?.isInvalidated).toBe(true);
  expect(client.getQueryState(['/api/search?q=kakao'])?.isInvalidated).toBe(true);
  expect(client.getQueryState(['/api/settings'])?.isInvalidated).toBe(false);
});
