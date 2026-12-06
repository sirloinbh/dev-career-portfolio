/** An indexed read or optional value the test expects to exist; fails with a clear message instead of using `!`. */
export function must<T>(value: T | null | undefined, what = 'value'): T {
  if (value === null || value === undefined) throw new Error(`expected ${what} to be present`);
  return value;
}
