import { describe, expect, test } from 'bun:test';
import { fetchAllRows } from '../../src/utils/fetch-all-rows';

// Fake API that, like the real one, never returns more than `cap` rows per request.
const fakeTable = (total: number, cap = 1000) => {
  const all = Array.from({ length: total }, (_, i) => ({ id: `row-${i}` }));
  let requests = 0;
  const build = () => {
    const q: any = {
      order: () => q,
      range: (from: number, to: number) => {
        requests += 1;
        return Promise.resolve({ data: all.slice(from, Math.min(to + 1, from + cap)), error: null });
      },
    };
    return q;
  };
  return { build, requests: () => requests };
};

describe('fetchAllRows', () => {
  test('a shop with 1041 parts gets all 1041, not just the first 1000', async () => {
    const table = fakeTable(1041);
    const { data, error } = await fetchAllRows(table.build);
    expect(error).toBeNull();
    expect(data).toHaveLength(1041);
    expect(data?.[1040]).toEqual({ id: 'row-1040' });
  });

  test('small lists take a single request', async () => {
    const table = fakeTable(56);
    const { data } = await fetchAllRows(table.build);
    expect(data).toHaveLength(56);
    expect(table.requests()).toBe(1);
  });

  test('an error stops loading and is returned', async () => {
    const build = () => {
      const q: any = { order: () => q, range: () => Promise.resolve({ data: null, error: { message: 'boom' } }) };
      return q;
    };
    const { data, error } = await fetchAllRows(build);
    expect(data).toBeNull();
    expect(error.message).toBe('boom');
  });
});
