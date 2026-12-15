import { useId } from 'react';

import {
  type Application,
  companySizeLabels,
  companySizes,
  fitLabels,
  fitLevels,
  postingSourceLabels,
  postingSources,
  testStatuses,
  testStatusLabels,
  watchKinds,
  watchLabels,
} from './application-data';
import { Button } from './components/ui/button';
import { Input } from './components/ui/input';
import { Label } from './components/ui/label';
import { NativeSelect } from './components/ui/native-select';
import {
  emptyFilters,
  isEmptyFilters,
  type PostingFilters,
  regionLabels,
  regions,
  techOptions,
} from './posting-filters';

/** The filters above the postings: pick lists, two number inputs and a hide-closed switch. */
export function PostingFilterBar({
  rows,
  filters,
  onChange,
}: {
  rows: readonly Application[];
  filters: PostingFilters;
  onChange: (filters: PostingFilters) => void;
}) {
  const id = useId();
  const set = (patch: Partial<PostingFilters>) => onChange({ ...filters, ...patch });

  const pick = (
    key: 'fit' | 'watch' | 'size' | 'source' | 'test' | 'tech' | 'region',
    label: string,
    options: readonly (readonly [string, string])[],
  ) => (
    <div className="flex flex-col gap-2">
      <Label htmlFor={`${id}-${key}`}>{label}</Label>
      <NativeSelect
        id={`${id}-${key}`}
        value={filters[key]}
        onChange={(e) => set({ [key]: e.target.value })}
      >
        <option value="">Any</option>
        {options.map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </NativeSelect>
    </div>
  );

  const count = (key: 'years' | 'salary', label: string) => (
    <div className="flex flex-col gap-2">
      <Label htmlFor={`${id}-${key}`}>{label}</Label>
      <Input
        id={`${id}-${key}`}
        inputMode="numeric"
        autoComplete="off"
        maxLength={7}
        value={filters[key]}
        onChange={(e) => set({ [key]: e.target.value.replace(/\D/g, '') })}
      />
    </div>
  );

  return (
    <form
      role="search"
      aria-label="Filter postings"
      onSubmit={(e) => e.preventDefault()}
      className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
    >
      {pick(
        'fit',
        'Fit',
        fitLevels.map((value) => [value, fitLabels[value]] as const),
      )}
      {pick(
        'watch',
        'Watch',
        watchKinds.map((value) => [value, watchLabels[value]] as const),
      )}
      {pick(
        'size',
        'Company size',
        companySizes.map((value) => [value, companySizeLabels[value]] as const),
      )}
      {pick(
        'source',
        'Source',
        postingSources.map((value) => [value, postingSourceLabels[value]] as const),
      )}
      {pick(
        'test',
        'Test',
        testStatuses.map((value) => [value, testStatusLabels[value]] as const),
      )}
      {pick(
        'tech',
        'Technology',
        techOptions(rows).map((name) => [name, name] as const),
      )}
      {pick(
        'region',
        'Region',
        regions.map((value) => [value, regionLabels[value]] as const),
      )}
      {count('years', 'Accepts years of experience')}
      {count('salary', 'Salary up to at least (10,000 KRW)')}
      <div className="flex items-end gap-3 pb-2">
        <label className="flex items-center gap-2 text-body-sm">
          <input
            type="checkbox"
            className="size-4"
            checked={filters.hideClosed}
            onChange={(e) => set({ hideClosed: e.target.checked })}
          />
          Hide closed
        </label>
        {isEmptyFilters(filters) ? null : (
          <Button type="button" variant="outline" size="sm" onClick={() => onChange(emptyFilters)}>
            Clear filters
          </Button>
        )}
      </div>
    </form>
  );
}
