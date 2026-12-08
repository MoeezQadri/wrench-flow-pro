import React, { useEffect, useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Part } from '@/types';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { X, FileText } from 'lucide-react';
import { useOrganizationSettings } from '@/hooks/useOrganizationSettings';
import { assignPartToWorkOrder } from '@/services/part-assignment-service';

interface AssignToInvoiceDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  part: Part | null;
  onAssignmentComplete: () => void;
}

const AssignToInvoiceDialog: React.FC<AssignToInvoiceDialogProps> = ({ open, onOpenChange, part, onAssignmentComplete }) => {
  const { formatCurrency } = useOrganizationSettings();
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [isAssigning, setIsAssigning] = useState(false);

  useEffect(() => {
    if (open) {
      setInvoiceNumber('');
      setQuantity(1);
    }
  }, [open]);

  const handleAssignToInvoice = async () => {
    if (!part || !invoiceNumber.trim()) {
      toast.error('Please enter a work order ID');
      return;
    }
    if (quantity <= 0) {
      toast.error('Quantity must be greater than 0');
      return;
    }

    setIsAssigning(true);
    try {
      const result = await assignPartToWorkOrder(part, invoiceNumber.trim(), quantity);
      if (result.alreadyAssigned) {
        toast.error('This part is already on that work order. Edit its line there instead.');
        return;
      }
      toast.success(`${quantity} × “${part.name}” added to work order #${invoiceNumber.trim().substring(0, 8)}`);
      onAssignmentComplete();
      onOpenChange(false);
    } catch (error) {
      console.error('Error assigning part:', error);
      toast.error(error instanceof Error ? error.message : 'Failed to assign part to work order');
    } finally {
      setIsAssigning(false);
    }
  };

  const handleRemoveAssignment = async (invoiceId: string) => {
    if (!part) return;
    setIsAssigning(true);
    try {
      const { data: invoice, error: invoiceError } = await supabase
        .from('invoices')
        .select('status')
        .eq('id', invoiceId)
        .single();
      if (invoiceError) throw invoiceError;
      if (!['estimate', 'approved', 'work_in_progress', 'work_completed'].includes(invoice.status)) {
        throw new Error('Reopen this invoice to a work order before changing its parts.');
      }

      const { data: invoiceItem, error: itemError } = await supabase
        .from('invoice_items')
        .select('quantity')
        .eq('invoice_id', invoiceId)
        .eq('part_id', part.id)
        .limit(1)
        .maybeSingle();
      if (itemError) throw itemError;

      const quantityToRestore = invoice.status === 'estimate' ? 0 : (invoiceItem?.quantity || 0);
      if (invoiceItem) {
        const { error: deleteItemError } = await supabase
          .from('invoice_items')
          .delete()
          .eq('invoice_id', invoiceId)
          .eq('part_id', part.id);
        if (deleteItemError) throw deleteItemError;
      }

      const updatedInvoiceIds = (part.invoice_ids || []).filter(id => id !== invoiceId);
      const { error: updateError } = await supabase
        .from('parts')
        .update({
          quantity: part.quantity + quantityToRestore,
          invoice_ids: updatedInvoiceIds,
          updated_at: new Date().toISOString(),
        } as any)
        .eq('id', part.id);
      if (updateError) throw updateError;

      toast.success(`Part removed from work order #${invoiceId.substring(0, 8)}${quantityToRestore > 0 ? ` and ${quantityToRestore} restored to stock` : ''}`);
      onAssignmentComplete();
    } catch (error) {
      console.error('Error removing part assignment:', error);
      toast.error(error instanceof Error ? error.message : 'Failed to remove part assignment');
    } finally {
      setIsAssigning(false);
    }
  };

  if (!part) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><FileText className="h-5 w-5" />Manage Work-order Assignments</DialogTitle>
          <DialogDescription>
            Add “{part.name}” as a real line on an editable work order or estimate.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {part.invoice_ids && part.invoice_ids.length > 0 && (
            <div>
              <Label className="text-sm font-medium">Current Assignments:</Label>
              <div className="mt-2 flex flex-wrap gap-2">
                {part.invoice_ids.map(invoiceId => (
                  <Badge key={invoiceId} variant="secondary" className="flex items-center gap-1">
                    #{invoiceId.substring(0, 8)}
                    <button type="button" aria-label={`Remove assignment ${invoiceId.substring(0, 8)}`} onClick={() => handleRemoveAssignment(invoiceId)} disabled={isAssigning} className="hover:text-destructive">
                      <X className="h-3 w-3" />
                    </button>
                  </Badge>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-3">
            <Label htmlFor="invoiceNumber">Work order or estimate ID:</Label>
            <Input id="invoiceNumber" placeholder="Enter the full ID…" value={invoiceNumber} onChange={event => setInvoiceNumber(event.target.value)} disabled={isAssigning} />

            <div className="space-y-2">
              <Label htmlFor="quantity">Quantity to Add:</Label>
              <div className="flex items-center gap-3">
                <Input id="quantity" type="number" min={1} value={quantity} onChange={event => setQuantity(Math.max(1, parseInt(event.target.value) || 1))} disabled={isAssigning} className="w-24" />
                <span className="text-sm text-muted-foreground">Available: <span className="font-medium">{part.quantity}</span> {part.unit || 'pieces'}</span>
              </div>
              <p className="text-xs text-muted-foreground">
                After assignment: <span className="font-medium">{Math.max(0, part.quantity - quantity)}</span> {part.unit || 'pieces'} remaining
              </p>
              {quantity > part.quantity && (
                <p className="text-xs text-muted-foreground">You are billing more than current stock. Stock will stay at 0 so you can restock it later.</p>
              )}
            </div>

            <Button onClick={handleAssignToInvoice} disabled={!invoiceNumber.trim() || quantity <= 0 || isAssigning} className="w-full">
              {isAssigning ? 'Adding…' : `Add ${quantity} ${part.unit || 'pieces'} to Work Order`}
            </Button>
          </div>

          <div className="rounded-lg bg-muted p-3">
            <div className="text-sm"><strong>{part.name}</strong>{part.part_number && <span className="text-muted-foreground"> • Part #{part.part_number}</span>}</div>
            <div className="mt-1 text-xs text-muted-foreground">Stock: {part.quantity} • Price: {formatCurrency(part.price)}</div>
          </div>
        </div>

        <DialogFooter><Button variant="outline" onClick={() => onOpenChange(false)}>Close</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default AssignToInvoiceDialog;
