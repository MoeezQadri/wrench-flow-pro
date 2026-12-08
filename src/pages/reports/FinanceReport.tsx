
import React, { useState, useEffect } from 'react';
import { statusLabel } from '@/utils/invoice-status';
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ChevronLeft, Download, Filter } from "lucide-react";
import { Link } from "react-router-dom";
import { DateRangePicker } from "@/components/dashboard/DateRangePicker";
import { subDays } from 'date-fns';
import { resolvePromiseAndSetState } from '@/utils/async-helpers';
import { supabase } from '@/integrations/supabase/client';
import { fetchAllRows } from '@/utils/fetch-all-rows';
import { toast } from 'sonner';
import { exportToCSV } from '@/utils/csv-export';
import { useOrganizationSettings } from '@/hooks/useOrganizationSettings';
import { calculateInvoiceBreakdown, calculateProfitAndLoss, isInventoryOrJobCostExpense, isRecognizedRevenue, revenueDate } from '@/utils/invoice-calculations';
import { isNonBillable } from '@/utils/invoice-status';
import { totalDrawings, retainedInBusiness } from '@/utils/owner-drawings';
import { formatOrgDate, isOrgDayWithinRange, selectedCalendarDay } from '@/utils/datetime';

// Interface for expenses matching Supabase schema
interface DatabaseExpense {
  id: string;
  date: string;
  amount: number;
  category: string;
  description?: string;
  payment_method: 'cash' | 'card' | 'bank-transfer' | 'check' | 'other';
  vendor_name?: string;
  vendor_id?: string;
  created_at?: string;
  updated_at?: string;
  payment_status?: string;
}

// Functions to fetch data from Supabase
const getExpenses = async (): Promise<DatabaseExpense[]> => {
  const { data, error } = await fetchAllRows<DatabaseExpense>(() => supabase
    .from('expenses')
    .select('*')
    .order('date', { ascending: false }));
  
  if (error) {
    console.error('Error fetching expenses:', error);
    throw error;
  }
  
  return data || [];
};

const getRevenueData = async (): Promise<any[]> => {
  const { data, error } = await fetchAllRows<any>(() => supabase
    .from('invoices')
    .select(`
      id, 
      date, 
      completed_at,
      status, 
      tax_rate,
      discount_type,
      discount_value,
      invoice_items(price, cost, quantity, type),
      payments(amount)
    `));
  
  if (error) {
    console.error('Error fetching revenue data:', error);
    throw error;
  }
  
  // Map invoice_items to items to match expected interface
  return (data || []).map(invoice => ({
    ...invoice,
    items: invoice.invoice_items
  }));
};

const FinanceReport = () => {
  const [startDate, setStartDate] = useState<Date>(subDays(new Date(), 30));
  const [endDate, setEndDate] = useState<Date>(new Date());
  const [expenses, setExpenses] = useState<DatabaseExpense[]>([]);
  const [revenue, setRevenue] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const { formatCurrency } = useOrganizationSettings();
  
  useEffect(() => {
    const loadFinanceData = async () => {
      setLoading(true);
      
      try {
        // Load expenses and revenue data using the utility function
        await resolvePromiseAndSetState(getExpenses(), setExpenses);
        await resolvePromiseAndSetState(getRevenueData(), setRevenue);
      } catch (error) {
        console.error('Error loading finance data:', error);
        toast.error('Failed to load financial reports');
      } finally {
        setLoading(false);
      }
    };
    
    loadFinanceData();
  }, []);

  const [drawings, setDrawings] = useState<{ date: string; amount: number }[]>([]);
  useEffect(() => {
    (supabase as any).from('owner_drawings').select('date, amount').then(({ data }: any) => setDrawings(data || []));
  }, []);

  // Filter data based on date range
  const filteredExpenses = expenses.filter(expense => {
    try {
      return isOrgDayWithinRange(expense.date, startDate, endDate);
    } catch (e) {
      return false;
    }
  });

  const filteredRevenue = revenue.filter(invoice => {
    try {
      // Revenue counts when the work is completed, on the completion date
      return isRecognizedRevenue(invoice) && isOrgDayWithinRange(revenueDate(invoice as any), startDate, endDate);
    } catch (e) {
      return false;
    }
  });

  // Profit and loss: revenue before tax, less cost of parts sold, less overhead.
  // Part purchases are inventory, so they are not counted again as overhead.
  const pnl = calculateProfitAndLoss(filteredRevenue as any, filteredExpenses);
  const totalRevenue = pnl.revenueExTax;
  const partsCost = pnl.partsCost;
  const grossProfit = pnl.grossProfit;
  const operatingExpenses = pnl.operatingExpenses;
  const netProfit = pnl.netProfit;
  // Owner drawings never change profit; shown after it as money taken out.
  const periodDrawings = totalDrawings(drawings.filter(d => isOrgDayWithinRange(d.date, startDate, endDate)));
  const retained = retainedInBusiness(netProfit, periodDrawings);
  const inventoryPurchases = filteredExpenses
    .filter(expense => isInventoryOrJobCostExpense(expense))
    .reduce((sum, expense) => sum + Number(expense.amount || 0), 0);
  const profitMargin = pnl.netMargin.toFixed(1);
  const grossMargin = pnl.grossMargin.toFixed(1);


  const handleDateRangeChange = (newStartDate: Date, newEndDate: Date) => {
    setStartDate(newStartDate);
    setEndDate(newEndDate);
  };

  const handleExportRevenue = () => {
    const exportData = filteredRevenue.map(invoice => {
      // Calculate invoice total including taxes and discounts
      const invoiceBreakdown = calculateInvoiceBreakdown(invoice);
      
      return {
        invoice_id: invoice.id?.slice(0, 8),
        completed_on: formatOrgDate(revenueDate(invoice)),
        amount: formatCurrency(invoiceBreakdown.total),
        revenue_before_tax: formatCurrency(invoiceBreakdown.revenueExTax),
        extra_paid: formatCurrency(invoiceBreakdown.overpaymentIncome),
        parts_cost: formatCurrency(invoiceBreakdown.partsCost),
        gross_profit: formatCurrency(invoiceBreakdown.grossProfit),
        gross_margin: `${invoiceBreakdown.grossMargin.toFixed(1)}%`,
        status: invoice.status,
        items_count: invoice.invoice_items?.length || 0
      };
    });

    const filename = `revenue-report-${selectedCalendarDay(startDate)}-to-${selectedCalendarDay(endDate)}.csv`;
    exportToCSV(exportData, filename);
  };

  const handleExportExpenses = () => {
    const exportData = filteredExpenses.map(expense => ({
      date: formatOrgDate(expense.date),
      category: expense.category,
      description: expense.description || '',
      amount: formatCurrency(expense.amount),
      payment_method: expense.payment_method,
      vendor_name: expense.vendor_name || '',
      payment_status: expense.payment_status || ''
    }));

    const filename = `expenses-report-${selectedCalendarDay(startDate)}-to-${selectedCalendarDay(endDate)}.csv`;
    exportToCSV(exportData, filename);
  };
  
  if (loading) {
    return <div className="p-4 text-center">Loading financial data...</div>;
  }
  
  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center">
        <div className="flex items-center gap-4">
          <Button variant="outline" size="sm" asChild>
            <Link to="/reports">
              <ChevronLeft className="h-4 w-4 mr-1" />
              Back to Reports
            </Link>
          </Button>
          <h1 className="text-3xl font-bold tracking-tight">Financial Report</h1>
        </div>
        <div className="mt-4 sm:mt-0">
          <DateRangePicker
            startDate={startDate}
            endDate={endDate}
            onRangeChange={handleDateRangeChange}
          />
        </div>
      </div>

      {/* Profit and loss summary */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-5">
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-sm">Revenue (before tax)</CardTitle></CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-green-600">{formatCurrency(totalRevenue)}</div>
            <p className="text-xs text-muted-foreground">Plus {formatCurrency(pnl.taxCollected)} tax collected</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-sm">Cost of parts sold</CardTitle></CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{formatCurrency(partsCost)}</div>
            <p className="text-xs text-muted-foreground">Parts billed on invoices</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-sm">Gross Profit</CardTitle></CardHeader>
          <CardContent>
            <div className={`text-2xl font-bold ${grossProfit >= 0 ? 'text-green-600' : 'text-red-600'}`}>{formatCurrency(grossProfit)}</div>
            <p className="text-xs text-muted-foreground">{grossMargin}% margin before running costs</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-sm">Running costs</CardTitle></CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-red-600">{formatCurrency(operatingExpenses)}</div>
            <p className="text-xs text-muted-foreground">
              Excludes {formatCurrency(inventoryPurchases)} of parts and job purchases
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-sm">Net Profit</CardTitle></CardHeader>
          <CardContent>
            <div className={`text-2xl font-bold ${netProfit >= 0 ? 'text-green-600' : 'text-red-600'}`}>{formatCurrency(netProfit)}</div>
            <p className="text-xs text-muted-foreground">{profitMargin}% of revenue</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardContent className="pt-4 grid gap-2 text-sm sm:grid-cols-3">
          <div><p className="text-muted-foreground">Net profit</p><p className="text-lg font-semibold">{formatCurrency(netProfit)}</p></div>
          <div><p className="text-muted-foreground">Owner drawings</p><p className="text-lg font-semibold">− {formatCurrency(periodDrawings)}</p></div>
          <div><p className="text-muted-foreground">Retained in business</p><p className="text-lg font-semibold">{formatCurrency(retained)}</p></div>
        </CardContent>
      </Card>

      {pnl.partLinesMissingCost > 0 && (
        <Card className="border-yellow-500/50 bg-yellow-500/5">
          <CardContent className="pt-4 text-sm">
            Cost of parts sold is incomplete: {pnl.partLinesMissingCost} part lines have no cost recorded.
            Gross and net profit are higher than reality until those costs are entered.
          </CardContent>
        </Card>
      )}

      
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <div className="flex justify-between items-center">
              <CardTitle>Revenue Breakdown</CardTitle>
              <Button variant="outline" size="sm" onClick={handleExportRevenue}>
                <Download className="h-4 w-4 mr-2" />
                Export
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {filteredRevenue.length === 0 ? (
              <p className="text-gray-500 text-center py-4">No revenue data available for selected period</p>
            ) : (
              <div className="space-y-4">
                {filteredRevenue.slice(0, 10).map((invoice, index) => {
                  const invoiceBreakdown = calculateInvoiceBreakdown(invoice);
                  
                  return (
                    <div key={invoice.id || index} className="flex justify-between items-center py-2 border-b">
                      <div>
                        <p className="font-medium">Invoice #{invoice.id?.slice(0, 8)}</p>
                        <p className="text-sm text-muted-foreground">
                          {formatOrgDate(revenueDate(invoice))}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="font-medium">{formatCurrency(invoiceBreakdown.total)}</p>
                        <p className={`text-xs ${
                          invoice.status === 'payment_completed' ? 'text-green-600' : 
                          invoice.status === 'overdue' ? 'text-red-600' : 'text-yellow-600'
                        }`}>
                          {statusLabel(invoice.status)}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
        
        <Card>
          <CardHeader>
            <div className="flex justify-between items-center">
              <CardTitle>Expense Breakdown</CardTitle>
              <Button variant="outline" size="sm" onClick={handleExportExpenses}>
                <Download className="h-4 w-4 mr-2" />
                Export
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            {filteredExpenses.length === 0 ? (
              <p className="text-gray-500 text-center py-4">No expense data available for selected period</p>
            ) : (
              <div className="space-y-4">
                {filteredExpenses.slice(0, 10).map((expense) => (
                  <div key={expense.id} className="flex justify-between items-center py-2 border-b">
                    <div>
                      <p className="font-medium">{expense.category}</p>
                      <p className="text-sm text-muted-foreground">
                        {formatOrgDate(expense.date)}
                      </p>
                      {expense.description && (
                        <p className="text-xs text-muted-foreground">{expense.description}</p>
                      )}
                    </div>
                    <div className="text-right">
                      <p className="font-medium">{formatCurrency(expense.amount)}</p>
                      <p className="text-xs text-muted-foreground">{expense.payment_method}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
};

export default FinanceReport;
