import React, { useEffect, useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { toast } from 'sonner';
import { Part, Vendor } from '@/types';
import PartForm, { PartFormValues } from './PartForm';
import { useDataContext } from '@/context/data/DataContext';
import { supabase } from '@/integrations/supabase/client';
import { buildPartPurchaseExpense } from '@/utils/part-purchase';
import { assignPartToWorkOrder } from '@/services/part-assignment-service';

interface PartDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (part: Part) => Promise<Part | void>;
  part?: Part;
  invoiceId?: string;
}

const PartDialog = ({ open, onOpenChange, onSave, part, invoiceId }: PartDialogProps) => {
  const isEditing = !!part;
  const formId = 'part-form';
  const [invoice, setInvoice] = useState<any>(null);
  const [loading, setLoading] = useState(!!invoiceId);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { getInvoiceById, vendors, addExpense, loadParts, loadInvoices } = useDataContext();

  useEffect(() => {
    if (!invoiceId) {
      setInvoice(null);
      setLoading(false);
      return;
    }

    const fetchInvoice = async () => {
      try {
        setLoading(true);
        setInvoice(await getInvoiceById(invoiceId));
      } catch (error) {
        console.error('Error fetching work order:', error);
      } finally {
        setLoading(false);
      }
    };
    void fetchInvoice();
  }, [invoiceId]);

  const createPurchaseBill = async (savedPart: Part, vendorId?: string) => {
    if (isEditing || (savedPart.cost || 0) * savedPart.quantity <= 0) return;

    // A retry after a later step failed must not create a second bill for this part.
    const { data: existing, error: lookupError } = await supabase
      .from('expenses')
      .select('id')
      .eq('part_id', savedPart.id)
      .limit(1)
      .maybeSingle();
    if (lookupError) throw lookupError;
    if (existing) return;

    const vendor = vendors.find((item: Vendor) => item.id === vendorId);
    await addExpense(buildPartPurchaseExpense(savedPart, vendor, invoiceId));
  };

  const handleSubmit = async (data: PartFormValues) => {
    if (isSubmitting) return;
    setIsSubmitting(true);

    try {
      const newPart: Part = {
        id: part?.id || crypto.randomUUID(),
        name: data.name,
        price: data.price,
        cost: data.cost,
        quantity: data.quantity,
        description: data.description?.trim() || data.name,
        vendor_id: data.vendorId || undefined,
        part_number: data.partNumber || undefined,
        // Real assignment lines create these links; never leave tag-only assignments.
        invoice_ids: isEditing ? (part?.invoice_ids || []) : [],
      };

      const savedPart = await onSave(newPart);
      if (!savedPart) throw new Error('The saved part could not be read back.');

      try {
        await createPurchaseBill(savedPart, data.vendorId);
      } catch (error) {
        console.error('Error creating purchase bill:', error);
        toast.error('Part saved, but its purchase bill could not be created.');
      }

      const previousInvoiceIds = new Set(part?.invoice_ids || []);
      const invoiceIdsToAssign = (data.invoiceIds || []).filter(id => !previousInvoiceIds.has(id));
      const assignmentErrors: string[] = [];
      let duplicateAssignments = 0;

      for (const selectedInvoiceId of invoiceIdsToAssign) {
        try {
          const result = await assignPartToWorkOrder(savedPart, selectedInvoiceId, data.assignmentQuantity);
          if (result.alreadyAssigned) duplicateAssignments += 1;
        } catch (error) {
          assignmentErrors.push(error instanceof Error ? error.message : 'Unknown assignment error');
          console.error('Error assigning part:', error);
        }
      }

      if (invoiceIdsToAssign.length > 0) {
        try {
          await Promise.all([loadParts(), loadInvoices()]);
        } catch (refreshError) {
          console.error('Part saved, but refreshing the lists failed:', refreshError);
        }
      }

      if (assignmentErrors.length > 0) {
        toast.error(`Part saved, but ${assignmentErrors.length} assignment${assignmentErrors.length === 1 ? '' : 's'} failed: ${assignmentErrors[0]} Use Assign to retry.`);
      } else if (duplicateAssignments > 0) {
        toast.success('Part saved. Existing work-order lines were left unchanged.');
      } else if (invoiceId && invoice) {
        const vehicleInfo = invoice.vehicleInfo;
        const customerName = vehicleInfo ? `${vehicleInfo.make} ${vehicleInfo.model}` : 'customer';
        toast.success(`Part ${isEditing ? 'updated' : 'added'} and linked to the work order for ${customerName}.`);
      } else {
        toast.success(`Part ${isEditing ? 'updated' : 'added'} successfully.`);
      }

      onOpenChange(false);
    } catch (error) {
      console.error('Error saving part:', error);
      toast.error(error instanceof Error ? `Failed to save part: ${error.message}` : 'Failed to save part. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (loading) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-[600px]">
        <DialogHeader>
          <DialogTitle>{isEditing ? 'Edit Part' : 'Add New Part'}</DialogTitle>
          <DialogDescription>
            {isEditing ? 'Update the part information below.' : invoice ? `Add a new part to work order #${invoiceId?.substring(0, 8)}.` : 'Only the part name is required. Vendor and description are optional.'}
          </DialogDescription>
        </DialogHeader>

        <PartForm
          defaultValues={part ? {
            name: part.name,
            price: part.price,
            cost: part.cost || 0,
            quantity: part.quantity,
            description: part.description || '',
            vendorId: part.vendor_id || '',
            partNumber: part.part_number || '',
            invoiceIds: part.invoice_ids || [],
            assignmentQuantity: 1,
          } : undefined}
          onSubmit={handleSubmit}
          formId={formId}
          invoice={invoice}
          invoiceId={invoiceId}
          part={part}
          isSubmitting={isSubmitting}
          onCancel={() => onOpenChange(false)}
          submitLabel={`${isEditing ? 'Update' : 'Add'} Part${invoice ? ' to Work Order' : ''}`}
        />
      </DialogContent>
    </Dialog>
  );
};

export default PartDialog;
