import type { Part } from '@/types';

export const PART_ASSIGNABLE_STATUSES = ['estimate', 'approved', 'work_in_progress', 'work_completed'] as const;

export const canAssignPartToStatus = (status?: string | null): boolean =>
  !!status && (PART_ASSIGNABLE_STATUSES as readonly string[]).includes(status);

/** Estimates do not consume stock. Work orders may bill beyond stock, but stock never becomes negative. */
export const stockAfterAssignment = (currentQuantity: number, assignedQuantity: number, status: string): number => {
  const current = Math.max(0, Number(currentQuantity) || 0);
  if (status === 'estimate') return current;
  return Math.max(0, current - Math.max(0, Number(assignedQuantity) || 0));
};

export const assignmentLineValues = (part: Part, quantity: number) => ({
  description: part.name,
  type: 'part' as const,
  quantity,
  price: part.price,
  cost: part.cost || 0,
  part_id: part.id,
  unit_of_measure: part.unit || 'piece',
  is_auto_added: true,
  creates_inventory_part: false,
  creates_task: false,
});
