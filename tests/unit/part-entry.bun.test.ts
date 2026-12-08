import { describe, expect, test } from 'bun:test';
import { partSchema } from '../../src/utils/part-validation';
import { assignmentLineValues, canAssignPartToStatus, stockAfterAssignment } from '../../src/utils/part-assignment';
import { buildPartPurchaseExpense } from '../../src/utils/part-purchase';
import type { Part } from '../../src/types';

const validPart = {
  name: 'Oil filter',
  price: 1200,
  cost: 800,
  quantity: 2,
  invoiceIds: [],
  assignmentQuantity: 1,
};

const savedPart: Part = {
  id: '7d40b227-1f19-49f0-a448-e4a2f03e672a',
  name: 'Oil filter',
  price: 1200,
  cost: 800,
  quantity: 2,
};

describe('part entry rules', () => {
  test('description and vendor are optional', () => {
    const result = partSchema.safeParse(validPart);
    expect(result.success).toBe(true);
  });

  test('part name is required', () => {
    expect(partSchema.safeParse({ ...validPart, name: '' }).success).toBe(false);
  });

  test('zero-stock parts can be billed without negative stock', () => {
    expect(stockAfterAssignment(0, 1, 'approved')).toBe(0);
    expect(stockAfterAssignment(2, 3, 'work_in_progress')).toBe(0);
  });

  test('estimates do not consume stock', () => {
    expect(stockAfterAssignment(2, 1, 'estimate')).toBe(2);
  });

  test('invoice stages reject direct part assignment', () => {
    expect(canAssignPartToStatus('work_completed')).toBe(true);
    expect(canAssignPartToStatus('payment_pending')).toBe(false);
    expect(canAssignPartToStatus('payment_completed')).toBe(false);
  });

  test('assignment creates a real priced line linked to the saved part', () => {
    const line = assignmentLineValues(savedPart, 2);
    expect(line.part_id).toBe(savedPart.id);
    expect(line.quantity).toBe(2);
    expect(line.price).toBe(1200);
    expect(line.cost).toBe(800);
  });

  test('purchase bill uses the saved part UUID and works without a vendor', () => {
    const bill = buildPartPurchaseExpense(savedPart);
    expect(bill.part_id).toBe(savedPart.id);
    expect(bill.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
    expect(bill.vendor_id).toBeUndefined();
    expect(bill.amount).toBe(1600);
  });
});
