import { beforeEach, describe, expect, mock, test } from 'bun:test';
import type { Part } from '../../src/types';

const invoiceId = '11111111-1111-4111-8111-111111111111';
const part: Part = {
  id: '22222222-2222-4222-8222-222222222222',
  name: 'Brake pad',
  price: 2500,
  cost: 1500,
  quantity: 5,
  invoice_ids: [],
};

const state = {
  invoiceStatus: 'approved',
  existingItem: null as { id: string } | null,
  inserted: [] as any[],
  partUpdates: [] as any[],
  currentPart: { ...part },
};

mock.module('@/integrations/supabase/client', () => ({
  supabase: {
    from(table: string) {
      let operation = 'select';
      let payload: any;
      const query: any = {
        select: () => query,
        eq: () => query,
        limit: () => query,
        single: async () => {
          if (table === 'invoices') return { data: { id: invoiceId, status: state.invoiceStatus }, error: null };
          if (table === 'parts') return { data: state.currentPart, error: null };
          return { data: null, error: null };
        },
        maybeSingle: async () => {
          if (table === 'invoice_items' && operation === 'select') return { data: state.existingItem, error: null };
          if (table === 'parts' && operation === 'update') {
            return { data: { ...state.currentPart, ...payload }, error: null };
          }
          return { data: null, error: null };
        },
        insert: async (value: any) => {
          operation = 'insert';
          state.inserted.push({ table, value });
          return { error: null };
        },
        update: (value: any) => {
          operation = 'update';
          payload = value;
          state.partUpdates.push({ table, value });
          return query;
        },
        delete: () => query,
      };
      return query;
    },
  },
}));

const { assignPartToWorkOrder } = await import('../../src/services/part-assignment-service');

describe('part assignment persistence', () => {
  beforeEach(() => {
    state.invoiceStatus = 'approved';
    state.existingItem = null;
    state.inserted = [];
    state.partUpdates = [];
    state.currentPart = { ...part, quantity: 5, invoice_ids: [] };
  });

  test('creates the work-order line and reduces stock once without passing organization_id', async () => {
    const result = await assignPartToWorkOrder(part, invoiceId, 2);
    expect(result.alreadyAssigned).toBe(false);
    expect(state.inserted).toHaveLength(1);
    expect(state.inserted[0].value.invoice_id).toBe(invoiceId);
    expect(state.inserted[0].value.part_id).toBe(part.id);
    expect(state.inserted[0].value.quantity).toBe(2);
    expect(state.inserted[0].value.organization_id).toBeUndefined();
    expect(state.partUpdates).toHaveLength(1);
    expect(state.partUpdates[0].value.quantity).toBe(3);
    expect(state.partUpdates[0].value.invoice_ids).toEqual([invoiceId]);
  });

  test('an existing line is not inserted and stock is not reduced again', async () => {
    state.existingItem = { id: 'existing-line' };
    const result = await assignPartToWorkOrder(part, invoiceId, 2);
    expect(result.alreadyAssigned).toBe(true);
    expect(result.itemId).toBe('existing-line');
    expect(state.inserted).toHaveLength(0);
    expect(state.partUpdates).toHaveLength(0);
  });

  test('a zero-stock part can be assigned and remains at zero', async () => {
    state.currentPart = { ...part, quantity: 0 };
    await assignPartToWorkOrder({ ...part, quantity: 0 }, invoiceId, 2);
    expect(state.inserted).toHaveLength(1);
    expect(state.partUpdates[0].value.quantity).toBe(0);
  });

  test('an invoice-stage record rejects the line before any write', async () => {
    state.invoiceStatus = 'payment_completed';
    await expect(assignPartToWorkOrder(part, invoiceId, 1)).rejects.toThrow('editable work orders');
    expect(state.inserted).toHaveLength(0);
    expect(state.partUpdates).toHaveLength(0);
  });
});
