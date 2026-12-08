import { supabase } from '@/integrations/supabase/client';
import type { Part } from '@/types';
import { assignmentLineValues, canAssignPartToStatus, stockAfterAssignment } from '@/utils/part-assignment';

export interface PartAssignmentResult {
  itemId: string;
  alreadyAssigned: boolean;
  part: Part;
}

/**
 * Adds one real part line to an estimate/work order and updates its stock/link once.
 * organization_id is intentionally omitted: the existing row trigger owns tenancy.
 */
export const assignPartToWorkOrder = async (
  part: Part,
  invoiceId: string,
  quantity: number,
): Promise<PartAssignmentResult> => {
  if (!part?.id || !invoiceId) throw new Error('Choose a part and a work order.');
  if (!Number.isFinite(quantity) || quantity <= 0) throw new Error('Quantity must be greater than 0.');

  const [invoiceResponse, partResponse, existingResponse] = await Promise.all([
    supabase.from('invoices').select('id, status').eq('id', invoiceId).single(),
    supabase.from('parts').select('*').eq('id', part.id).single(),
    supabase.from('invoice_items').select('id').eq('invoice_id', invoiceId).eq('part_id', part.id).limit(1).maybeSingle(),
  ]);

  if (invoiceResponse.error || !invoiceResponse.data) throw new Error('Work order not found. Please check the ID.');
  if (!canAssignPartToStatus(invoiceResponse.data.status)) {
    throw new Error('Parts can only be added to estimates and editable work orders.');
  }
  if (partResponse.error || !partResponse.data) throw new Error('Part not found. Refresh inventory and try again.');
  if (existingResponse.error) throw new Error(existingResponse.error.message);

  const currentPart = { ...part, ...partResponse.data } as Part;
  if (existingResponse.data) {
    return { itemId: existingResponse.data.id, alreadyAssigned: true, part: currentPart };
  }

  const itemId = crypto.randomUUID();
  const { error: itemError } = await supabase
    .from('invoice_items')
    .insert({ id: itemId, invoice_id: invoiceId, ...assignmentLineValues(currentPart, quantity) } as any);

  if (itemError) throw new Error(`Failed to add the work-order line: ${itemError.message}`);

  const currentQuantity = Number(currentPart.quantity) || 0;
  const invoiceIds = currentPart.invoice_ids || [];
  const nextInvoiceIds = invoiceIds.includes(invoiceId) ? invoiceIds : [...invoiceIds, invoiceId];
  const { data: updatedPart, error: partError } = await supabase
    .from('parts')
    .update({
      quantity: stockAfterAssignment(currentQuantity, quantity, invoiceResponse.data.status),
      invoice_ids: nextInvoiceIds,
      updated_at: new Date().toISOString(),
    } as any)
    .eq('id', part.id)
    // Do not overwrite a stock change made by somebody else after our read.
    .eq('quantity', currentQuantity)
    .select()
    .maybeSingle();

  if (partError || !updatedPart) {
    await supabase.from('invoice_items').delete().eq('id', itemId);
    throw new Error(partError?.message || 'Stock changed elsewhere. Refresh and try the assignment again.');
  }

  return { itemId, alreadyAssigned: false, part: updatedPart as Part };
};
