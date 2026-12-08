import type { Expense, Part, Vendor } from '@/types';

export const buildPartPurchaseExpense = (part: Part, vendor?: Vendor | null, invoiceId?: string): Expense => ({
  id: crypto.randomUUID(),
  category: 'parts',
  description: `Parts purchase: ${part.quantity} × ${part.name}${vendor?.name ? ` from ${vendor.name}` : ''}`,
  amount: (part.cost || 0) * part.quantity,
  date: new Date().toISOString(),
  vendor_id: vendor?.id,
  vendor_name: vendor?.name,
  payment_status: 'unpaid',
  invoice_id: invoiceId,
  part_id: part.id,
  quantity: part.quantity,
  unit_cost: part.cost || 0,
});
