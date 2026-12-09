
import { SearchPicker } from "@/components/ui/search-picker";
import React, { useState, useEffect , useMemo } from "react";
import { z } from "zod";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { CalendarIcon, Plus } from "lucide-react";
import { format } from "date-fns";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { Vendor } from "@/types";
import VendorDialog from "./VendorDialog";
import { useDataContext } from "@/context/data/DataContext";
import { useOrganizationSettings } from "@/hooks/useOrganizationSettings";
import { STATUS_LABELS } from "@/utils/invoice-status";
import { toast } from "sonner";

const expenseSchema = z.object({
  date: z.date({ invalid_type_error: "Pick a date", required_error: "Pick a date" }),
  category: z.string().min(1, { message: "Category is required" }),
  amount: z.coerce.number({ invalid_type_error: "Enter an amount" }).min(0.01, { message: "Enter an amount greater than zero" }),
  description: z.string().min(1, { message: "Description is required" }),
  expenseType: z.enum(["invoice", "workshop"]),
  vendorId: z.string().optional(),
  invoiceId: z.string().optional(),
}).refine((data) => {
  // If expense type is invoice, require invoiceId
  if (data.expenseType === "invoice" && !data.invoiceId) {
    return false;
  }
  return true;
}, {
  message: "Invoice must be selected for invoice expenses",
  path: ["expenseType"]
});

export type ExpenseFormValues = z.infer<typeof expenseSchema>;

interface ExpenseFormProps {
  defaultValues?: Partial<ExpenseFormValues>;
  onSubmit: (data: ExpenseFormValues) => void;
  formId: string;
}

const ExpenseForm = ({ defaultValues, onSubmit, formId }: ExpenseFormProps) => {
  const { vendors, invoices: invoices_, customers, loadInvoices, loadCustomers } = useDataContext();
  const [loadingInvoices, setLoadingInvoices] = useState(true);
  const [invoiceLoadFailed, setInvoiceLoadFailed] = useState(false);
  const { getCurrencySymbol } = useOrganizationSettings();
  const [isVendorDialogOpen, setIsVendorDialogOpen] = useState(false);
  // Vendors may still be loading when the form opens, so derive the list
  // instead of copying it once; newly added vendors are kept alongside.
  const [addedVendors, setAddedVendors] = useState<Vendor[]>([]);
  const vendorsList = useMemo(() => {
    const base = (vendors as Vendor[]) || [];
    return [...base, ...addedVendors.filter(a => !base.some(v => v.id === a.id))];
  }, [vendors, addedVendors]);
  const { loadVendors } = useDataContext() as any;
  useEffect(() => {
    if ((!vendors || vendors.length === 0) && typeof loadVendors === 'function') loadVendors();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    let mounted = true;
    const refresh = async () => {
      try {
        await Promise.all([loadInvoices(), loadCustomers()]);
      } catch {
        if (mounted) setInvoiceLoadFailed(true);
        toast.error("Unable to refresh work orders. Close and reopen this expense to retry.");
      } finally {
        if (mounted) setLoadingInvoices(false);
      }
    };
    void refresh();
    return () => { mounted = false; };
    // Refresh once per opening, not whenever context callbacks change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const activeInvoiceOptions = useMemo(() => invoices_
    .filter(invoice => ['approved', 'work_in_progress', 'work_completed'].includes(invoice.status)
      || invoice.id === defaultValues?.invoiceId)
    .map(invoice => {
      const customer = customers.find(c => c.id === invoice.customer_id);
      const vehicle = invoice.vehicleInfo;
      return {
        value: invoice.id,
        label: `#${invoice.id.slice(0, 8)} · ${customer?.name || "Unknown customer"}`,
        sublabel: [STATUS_LABELS[invoice.status], vehicle?.license_plate, vehicle?.make, vehicle?.model].filter(Boolean).join(' · '),
        keywords: [invoice.id, customer?.name || '', vehicle?.license_plate || '', vehicle?.make || '', vehicle?.model || ''],
      };
    }), [invoices_, customers, defaultValues?.invoiceId]);

  const form = useForm<ExpenseFormValues>({
    resolver: zodResolver(expenseSchema),
    defaultValues: defaultValues || {
      date: new Date(),
      category: "",
      amount: 0,
      description: "",
      expenseType: "workshop",
      vendorId: "none",
      invoiceId: "",
    },
  });

  const watchExpenseType = form.watch("expenseType");

  // When expense type changes, clear invoice selection if switching to workshop
  useEffect(() => {
    if (watchExpenseType === "workshop") {
      form.setValue("invoiceId", "");
    }
  }, [watchExpenseType, form]);

  // List of common expense categories
  const expenseCategories = [
    "Parts",
    "Supplies",
    "Tools",
    "Rent",
    "Utilities",
    "Salaries",
    "Insurance",
    "Advertising",
    "Maintenance",
    "Office Supplies",
    "Travel",
    "Other"
  ];

  // Handler for when a new vendor is added
  const handleVendorAdded = (vendor: Vendor) => {
    setAddedVendors((prev) => [...prev, vendor]);
    // Optionally select the new vendor
    form.setValue("vendorId", vendor.id);
  };

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} id={formId} className="space-y-4">
        <FormField
          control={form.control}
          name="date"
          render={({ field }) => (
            <FormItem className="flex flex-col">
              <FormLabel>Date</FormLabel>
              <Popover>
                <PopoverTrigger asChild>
                  <FormControl>
                    <Button
                      type="button"
                      variant={"outline"}
                      className={cn(
                        "pl-3 text-left font-normal",
                        !field.value && "text-muted-foreground"
                      )}
                    >
                      {field.value ? (
                        format(field.value, "PPP")
                      ) : (
                        <span>Pick a date</span>
                      )}
                      <CalendarIcon className="ml-auto h-4 w-4 opacity-50" />
                    </Button>
                  </FormControl>
                </PopoverTrigger>
                <PopoverContent className="w-auto p-0" align="start">
                  <Calendar
                    mode="single"
                    selected={field.value}
                    onSelect={field.onChange}
                    disabled={(date) =>
                      date > new Date() || date < new Date("1900-01-01")
                    }
                    initialFocus
                    className={cn("p-3 pointer-events-auto")}
                  />
                </PopoverContent>

              </Popover>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="expenseType"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Expense Type</FormLabel>
              <FormControl>
                <RadioGroup
                  value={field.value}
                  onValueChange={field.onChange}
                  className="flex flex-row space-x-6"
                >
                  <div className="flex items-center space-x-2">
                    <RadioGroupItem value="invoice" id="invoice-expense" />
                    <Label htmlFor="invoice-expense">Invoice Expense</Label>
                  </div>
                  <div className="flex items-center space-x-2">
                    <RadioGroupItem value="workshop" id="workshop-expense" />
                    <Label htmlFor="workshop-expense">Workshop Expense</Label>
                  </div>
                </RadioGroup>
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        {watchExpenseType === "invoice" && (
          <FormField
            control={form.control}
            name="invoiceId"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Work order *</FormLabel>
                <FormControl>
                  <SearchPicker
                    value={field.value}
                    onChange={field.onChange}
                    options={activeInvoiceOptions}
                    placeholder={loadingInvoices ? "Loading work orders…" : "Select a work order"}
                    searchPlaceholder="Search number, customer or vehicle…"
                    emptyText={loadingInvoices ? "Loading work orders…" : invoiceLoadFailed ? "Unable to refresh work orders." : "No matching editable work orders."}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <FormField
            control={form.control}
            name="category"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Category</FormLabel>
                <Select
                  onValueChange={field.onChange}
                  defaultValue={field.value}
                  value={field.value}
                >
                  <FormControl>
                    <SelectTrigger>
                      <SelectValue placeholder="Select a category" />
                    </SelectTrigger>
                  </FormControl>
                  <SelectContent>
                    {expenseCategories.map((category) => (
                      <SelectItem key={category} value={category}>
                        {category}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="amount"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Amount ({getCurrencySymbol()})</FormLabel>
                <FormControl>
                  <Input
                    type="number"
                    min="0.01"
                    step="0.01"
                    placeholder="100.00"
                    {...field}
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>

        <FormField
          control={form.control}
          name="description"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Description</FormLabel>
              <FormControl>
                <Textarea placeholder="Expense description" {...field} rows={2} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <div className="grid grid-cols-1 gap-4">



          <div className="space-y-2">
            <FormField
              control={form.control}
              name="vendorId"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Vendor</FormLabel>
                  <div className="flex space-x-2">
                    <FormControl>
                      <SearchPicker
                        className="flex-1"
                        value={field.value || "none"}
                        onChange={field.onChange}
                        placeholder="Select a vendor"
                        searchPlaceholder="Search vendors…"
                        emptyText="No matching vendors."
                        options={[{ value: "none", label: "None" }, ...vendorsList.map((v) => ({ value: v.id, label: v.name }))]}
                        footerAction={{ label: "Add new vendor", onSelect: () => setIsVendorDialogOpen(true) }}
                      />
                    </FormControl>
                    <Button
                      type="button"
                      size="icon"
                      onClick={() => setIsVendorDialogOpen(true)}
                    >
                      <Plus className="h-4 w-4" />
                    </Button>
                  </div>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>
        </div>

        {watchExpenseType === "workshop" && (
          <div className="p-3 bg-blue-50 rounded-lg border border-blue-200">
            <p className="text-sm text-blue-700">
              <strong>Workshop Expense:</strong> This expense will be categorized as a general workshop expense for business operations.
            </p>
          </div>
        )}

        <div className="p-3 rounded-lg border bg-muted/50">
          <p className="text-sm text-muted-foreground">
            This expense is recorded as an unpaid bill. Record the payment and how it was paid from
            Payable Management, or with “Mark as Paid” on the expense list.
          </p>
        </div>


        <VendorDialog
          open={isVendorDialogOpen}
          onOpenChange={setIsVendorDialogOpen}
          onVendorAdded={handleVendorAdded}
        />
      </form>
    </Form>
  );
};

export default ExpenseForm;
