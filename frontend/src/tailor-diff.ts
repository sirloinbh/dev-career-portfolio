// The difference between the base resume and a tailored variant (#461), line by line. Blank lines are ignored: Markdown
// spacing differences are not changes the owner needs to review.

export type DiffOp = { type: 'same' | 'add' | 'remove'; text: string };

/** One row of the review: an unchanged line, or a change with the base line on the left and the new line on the right. */
export type DiffRow =
  { kind: 'same'; text: string } | { kind: 'change'; left: string | null; right: string | null };

const lines = (text: string) =>
  text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.trimEnd())
    .filter((line) => line.trim() !== '');

/** Past this many lines on either side the LCS table gets too big; the texts are then shown as fully replaced. */
const maxLines = 3000;

/** The line difference between `base` and `next` (a longest-common-subsequence diff). */
export function diffLines(base: string, next: string): DiffOp[] {
  const a = lines(base);
  const b = lines(next);
  if (a.length > maxLines || b.length > maxLines) {
    return [
      ...a.map((text): DiffOp => ({ type: 'remove', text })),
      ...b.map((text): DiffOp => ({ type: 'add', text })),
    ];
  }
  const width = b.length + 1;
  // table[i * width + j] is the length of the common subsequence of a[i..] and b[j..].
  const table = new Uint32Array((a.length + 1) * width);
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) {
      table[i * width + j] =
        a[i] === b[j]
          ? (table[(i + 1) * width + j + 1] ?? 0) + 1
          : Math.max(table[(i + 1) * width + j] ?? 0, table[i * width + j + 1] ?? 0);
    }
  }
  const ops: DiffOp[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      ops.push({ type: 'same', text: a[i] as string });
      i += 1;
      j += 1;
    } else if ((table[(i + 1) * width + j] ?? 0) >= (table[i * width + j + 1] ?? 0)) {
      ops.push({ type: 'remove', text: a[i] as string });
      i += 1;
    } else {
      ops.push({ type: 'add', text: b[j] as string });
      j += 1;
    }
  }
  for (; i < a.length; i += 1) ops.push({ type: 'remove', text: a[i] as string });
  for (; j < b.length; j += 1) ops.push({ type: 'add', text: b[j] as string });
  return ops;
}

/** Rows for the screen: a run of removed and added lines is paired up, the first removed line beside the first added. */
export function diffRows(ops: readonly DiffOp[]): DiffRow[] {
  const rows: DiffRow[] = [];
  let removed: string[] = [];
  let added: string[] = [];
  const flush = () => {
    const count = Math.max(removed.length, added.length);
    for (let k = 0; k < count; k += 1) {
      rows.push({ kind: 'change', left: removed[k] ?? null, right: added[k] ?? null });
    }
    removed = [];
    added = [];
  };
  for (const op of ops) {
    if (op.type === 'same') {
      flush();
      rows.push({ kind: 'same', text: op.text });
    } else if (op.type === 'remove') removed.push(op.text);
    else added.push(op.text);
  }
  flush();
  return rows;
}

export function diffCounts(ops: readonly DiffOp[]) {
  return {
    added: ops.filter((op) => op.type === 'add').length,
    removed: ops.filter((op) => op.type === 'remove').length,
    same: ops.filter((op) => op.type === 'same').length,
  };
}
