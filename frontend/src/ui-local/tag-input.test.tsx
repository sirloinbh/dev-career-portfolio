import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { expect, test, vi } from 'vitest';

import { TagInput } from './tag-input';

const all = ['React', 'Redis', 'Rust'];

function Harness({
  max = 2,
  onSubmit = vi.fn(),
}: {
  max?: number;
  onSubmit?: (t: string, p: boolean) => void;
}) {
  const [chosen, setChosen] = useState<string[]>([]);
  return (
    <TagInput
      id="t"
      label="Add a skill"
      addLabel="Add"
      listLabel="Matches"
      tags={chosen.map((name) => ({ key: name, label: name }))}
      onRemove={(key) => setChosen((c) => c.filter((n) => n !== key))}
      options={all.filter((name) => !chosen.includes(name))}
      onSubmit={(text, picked) => {
        onSubmit(text, picked);
        setChosen((c) => [...c, text]);
      }}
      max={max}
    />
  );
}

test('picking an option adds a tag, and the count follows', () => {
  const onSubmit = vi.fn();
  render(<Harness onSubmit={onSubmit} />);
  fireEvent.change(screen.getByLabelText('Add a skill'), { target: { value: 'Re' } });
  fireEvent.click(screen.getByRole('option', { name: 'Redis' }));
  expect(onSubmit).toHaveBeenCalledWith('Redis', true);
  expect(screen.getByText('1 / 2 selected')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Remove Redis' })).toBeInTheDocument();
});

test('typed text is added with Enter or the button, as typed', () => {
  const onSubmit = vi.fn();
  render(<Harness onSubmit={onSubmit} />);
  const input = screen.getByLabelText('Add a skill');
  fireEvent.change(input, { target: { value: 'Go' } });
  fireEvent.keyDown(input, { key: 'Enter' });
  expect(onSubmit).toHaveBeenLastCalledWith('Go', false);
  fireEvent.change(input, { target: { value: 'Zig' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add' }));
  expect(onSubmit).toHaveBeenLastCalledWith('Zig', false);
});

test('at the limit the field and button lock and the count says so', () => {
  render(<Harness max={1} />);
  fireEvent.change(screen.getByLabelText('Add a skill'), { target: { value: 'Go' } });
  fireEvent.click(screen.getByRole('button', { name: 'Add' }));
  expect(screen.getByLabelText('Add a skill')).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Add' })).toBeDisabled();
  expect(screen.getByText(/1 \/ 1 selected\. That is the most/)).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Remove Go' }));
  expect(screen.getByLabelText('Add a skill')).toBeEnabled();
});
