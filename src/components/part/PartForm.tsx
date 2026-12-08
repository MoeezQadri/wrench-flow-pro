import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { X } from 'lucide-react';
import { SearchPicker } from '@/components/ui/search-picker';
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { DialogFooter } from '@/components/ui/dialog';
import VendorDialog from '@/components/part/VendorDialog';
import { Invoice, Part, Vendor } from '@/types';
import { useOrganizationSettings } from '@/hooks/useOrganizationSettings';
import { useDataContext } from '@/context/data/DataContext';
import { partSchema, type PartFormValues } from '@/utils/part-validation';
import { PART_ASSIGNABLE_STATUSES } from '@/utils/part-assignment';
import { statusLabel } from '@/utils/invoice-status';

export type { PartFormValues } from '@/utils/part-validation';

interface PartFormProps {
  defaultValues?: PartFormValues;
  onSubmit: (data: PartFormValues) => void | Promise<void>;
  formId: string;
  invoice?: Invoice | null;
  invoiceId?: string;
  part?: Part;
  isSubmitting?: boolean;
  onCancel: () => void;
  submitLabel: string;
}

const PartForm = ({
  defaultValues,
  onSubmit,
  formId,
  invoice,
  invoiceId,
  part,
  isSubmitting = false,
  onCancel,
  submitLabel,
}: PartFormProps) => {
  const [assignmentType, setAssignmentType] = useState<'workshop' | 'invoice'>('workshop');
  const [selectedInvoiceIds, setSelectedInvoiceIds] = useState<string[]>([]);
  const [isVendorDialogOpen, setIsVendorDialogOpen] = useState(false);
  const vendorLoadAttempted = useRef(false);
  const invoiceLoadAttempted = useRef(false);
  const { vendors, invoices, loadVendors, loadInvoices } = useDataContext();
  const { getCurrencySymbol } = useOrganizationSettings();

  const form = useForm<PartFormValues>({
    resolver: zodResolver(partSchema),
    defaultValues: defaultValues || {
      name: '',
      price: 0,
      cost: 0,
      quantity: 0,
      description: '',
      vendorId: '',
      partNumber: '',
      invoiceIds: [],
      assignmentQuantity: 1,
    },
  });

  useEffect(() => {
    if (!vendorLoadAttempted.current && vendors.length === 0) {
      vendorLoadAttempted.current = true;
      void loadVendors();
    }
    if (!invoiceLoadAttempted.current && invoices.length === 0) {
      invoiceLoadAttempted.current = true;
      void loadInvoices();
    }
  }, [loadVendors, loadInvoices, vendors.length, invoices.length]);

  const availableInvoices = useMemo(
    () => (invoices || []).filter(inv => (PART_ASSIGNABLE_STATUSES as readonly string[]).includes(inv.status)),
    [invoices],
  );

  useEffect(() => {
    if (part?.invoice_ids?.length) {
      setAssignmentType('invoice');
      setSelectedInvoiceIds(part.invoice_ids);
      form.setValue('invoiceIds', part.invoice_ids);
    }
    if (invoiceId) {
      setAssignmentType('invoice');
      setSelectedInvoiceIds(prev => prev.includes(invoiceId) ? prev : [...prev, invoiceId]);
    }
  }, [part, invoiceId, form]);

  useEffect(() => {
    if (assignmentType === 'workshop') {
      // Do not replace an already-empty array on every render: that loops forever.
      if (selectedInvoiceIds.length > 0) setSelectedInvoiceIds([]);
      if (form.getValues('invoiceIds')?.length) form.setValue('invoiceIds', []);
      form.clearErrors('invoiceIds');
    } else {
      form.setValue('invoiceIds', selectedInvoiceIds);
    }
  }, [assignmentType, selectedInvoiceIds, form]);

  const handleInvoiceSelect = (selectedId: string) => {
    setSelectedInvoiceIds(prev => prev.includes(selectedId) ? prev : [...prev, selectedId]);
    form.clearErrors('invoiceIds');
  };

  const handleFormSubmit = async (data: PartFormValues) => {
    if (isSubmitting) return;
    if (assignmentType === 'invoice' && selectedInvoiceIds.length === 0) {
      form.setError('invoiceIds', { type: 'manual', message: 'Select at least one work order or estimate.' });
      return;
    }

    const name = data.name.trim();
    await onSubmit({
      ...data,
      name,
      description: data.description?.trim() || name,
      vendorId: data.vendorId || '',
      invoiceIds: assignmentType === 'invoice' ? selectedInvoiceIds : [],
    });
  };

  const getInvoiceDetails = (id: string) => {
    const selectedInvoice = invoices.find(inv => inv.id === id);
    const vehicleInfo = selectedInvoice?.vehicleInfo;
    if (!vehicleInfo) return `#${id.substring(0, 8)}${selectedInvoice ? ` · ${statusLabel(selectedInvoice.status)}` : ''}`;
    return `${vehicleInfo.make} ${vehicleInfo.model} (${vehicleInfo.license_plate})`;
  };

  const saving = isSubmitting || form.formState.isSubmitting;
  const errorMessages = Object.values(form.formState.errors)
    .map(error => error?.message)
    .filter((message): message is string => typeof message === 'string');

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(handleFormSubmit)} id={formId} className="space-y-4" noValidate>
        {form.formState.isSubmitted && errorMessages.length > 0 && (
          <div role="alert" className="rounded-md border border-destructive/50 bg-destructive/10 p-3 text-sm text-destructive">
            <p className="font-medium">Please fix the following before saving:</p>
            <ul className="mt-1 list-disc pl-5">
              {[...new Set(errorMessages)].map(message => <li key={message}>{message}</li>)}
            </ul>
          </div>
        )}

        <fieldset disabled={saving} className="space-y-4">
          {invoice && (
            <div className="rounded-md bg-muted p-3">
              <p className="text-sm font-medium">Adding part to work order:</p>
              <p className="text-sm">
                Vehicle: {invoice.vehicleInfo?.make} {invoice.vehicleInfo?.model} ({invoice.vehicleInfo?.year})
              </p>
              <p className="text-sm">License Plate: {invoice.vehicleInfo?.license_plate}</p>
            </div>
          )}

          <FormField control={form.control} name="name" render={({ field }) => (
            <FormItem>
              <FormLabel>Part Name *</FormLabel>
              <FormControl><Input placeholder="Oil Filter" {...field} /></FormControl>
              <FormMessage />
            </FormItem>
          )} />

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <FormField control={form.control} name="cost" render={({ field }) => (
              <FormItem>
                <FormLabel>Purchase Cost ({getCurrencySymbol()})</FormLabel>
                <FormControl><Input type="number" min="0" step="0.01" placeholder="7.50" {...field} /></FormControl>
                <FormDescription>What you pay per unit.</FormDescription>
                <FormMessage />
              </FormItem>
            )} />
            <FormField control={form.control} name="price" render={({ field }) => (
              <FormItem>
                <FormLabel>Selling Price ({getCurrencySymbol()})</FormLabel>
                <FormControl><Input type="number" min="0" step="0.01" placeholder="10.99" {...field} /></FormControl>
                <FormMessage />
              </FormItem>
            )} />
            <FormField control={form.control} name="quantity" render={({ field }) => (
              <FormItem>
                <FormLabel>Quantity in Stock</FormLabel>
                <FormControl><Input type="number" min="0" step="1" placeholder="100" {...field} /></FormControl>
                <FormMessage />
              </FormItem>
            )} />
          </div>

          <FormField control={form.control} name="description" render={({ field }) => (
            <FormItem>
              <FormLabel>Description (Optional)</FormLabel>
              <FormControl><Textarea placeholder="Part description" {...field} rows={3} /></FormControl>
              <FormDescription>If blank, the part name is used.</FormDescription>
              <FormMessage />
            </FormItem>
          )} />

          <FormField control={form.control} name="vendorId" render={({ field }) => (
            <FormItem>
              <FormLabel>Vendor (Optional)</FormLabel>
              <FormControl>
                <SearchPicker
                  value={field.value}
                  onChange={field.onChange}
                  placeholder="Select a vendor"
                  searchPlaceholder="Search vendors…"
                  emptyText="No matching vendors."
                  options={vendors.map(vendor => ({ value: vendor.id, label: vendor.name }))}
                  footerAction={{ label: 'Add new vendor', onSelect: () => setIsVendorDialogOpen(true) }}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )} />

          <FormField control={form.control} name="partNumber" render={({ field }) => (
            <FormItem>
              <FormLabel>Part Number (Optional)</FormLabel>
              <FormControl><Input placeholder="Part number" {...field} value={field.value || ''} /></FormControl>
              <FormMessage />
            </FormItem>
          )} />

          <div className="mt-6 rounded-md border p-4">
            <FormLabel className="text-base font-medium">Part Assignment</FormLabel>
            <FormDescription className="mb-4">
              Keep the part in workshop inventory or add a real line to selected work orders or estimates.
            </FormDescription>
            <RadioGroup value={assignmentType} onValueChange={(value: 'workshop' | 'invoice') => setAssignmentType(value)} className="mb-4">
              <div className="flex items-center space-x-2">
                <RadioGroupItem value="workshop" id="workshop" />
                <Label htmlFor="workshop" className="cursor-pointer">Add to Workshop Inventory</Label>
              </div>
              <div className="flex items-center space-x-2">
                <RadioGroupItem value="invoice" id="invoice" />
                <Label htmlFor="invoice" className="cursor-pointer">Assign to Work Order(s) or Estimate(s)</Label>
              </div>
            </RadioGroup>

            {assignmentType === 'workshop' && (
              <div className="rounded-md bg-muted p-3 text-sm text-muted-foreground">
                This part will be available to add to work orders later.
              </div>
            )}

            {assignmentType === 'invoice' && (
              <div className="space-y-4">
                <div>
                  <FormLabel>Select Work Orders or Estimates</FormLabel>
                  <Select onValueChange={handleInvoiceSelect}>
                    <FormControl><SelectTrigger><SelectValue placeholder="Select a work order or estimate" /></SelectTrigger></FormControl>
                    <SelectContent>
                      {availableInvoices.length === 0 ? (
                        <SelectItem value="none-available" disabled>No editable work orders found</SelectItem>
                      ) : availableInvoices.map(inv => (
                        <SelectItem key={inv.id} value={inv.id}>{getInvoiceDetails(inv.id)} · {statusLabel(inv.status)}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {form.formState.errors.invoiceIds && (
                    <p className="mt-2 text-sm font-medium text-destructive">{form.formState.errors.invoiceIds.message}</p>
                  )}
                </div>

                <FormField control={form.control} name="assignmentQuantity" render={({ field }) => (
                  <FormItem>
                    <FormLabel>Quantity to Add to Each Selection</FormLabel>
                    <FormControl><Input type="number" min="1" step="1" {...field} /></FormControl>
                    <FormDescription>Stock is reduced on work orders, never below zero. Estimates do not use stock.</FormDescription>
                    <FormMessage />
                  </FormItem>
                )} />

                <div>
                  <FormLabel>Selected</FormLabel>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {selectedInvoiceIds.length > 0 ? selectedInvoiceIds.map(id => (
                      <Badge key={id} variant="outline" className="flex items-center gap-1 pr-1">
                        <span className="max-w-[220px] truncate">{getInvoiceDetails(id)}</span>
                        <button
                          type="button"
                          aria-label={`Remove ${getInvoiceDetails(id)}`}
                          onClick={() => setSelectedInvoiceIds(prev => prev.filter(selectedId => selectedId !== id))}
                          className="rounded-full p-0.5 hover:bg-muted"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </Badge>
                    )) : <p className="text-sm text-muted-foreground">No work orders selected</p>}
                  </div>
                </div>
              </div>
            )}
          </div>
        </fieldset>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onCancel} disabled={saving}>Cancel</Button>
          <Button type="submit" disabled={saving}>{saving ? 'Saving…' : submitLabel}</Button>
        </DialogFooter>
      </form>

      <VendorDialog
        open={isVendorDialogOpen}
        onOpenChange={setIsVendorDialogOpen}
        onVendorAdded={(vendor: Vendor) => form.setValue('vendorId', vendor.id, { shouldValidate: true })}
      />
    </Form>
  );
};

export default PartForm;
