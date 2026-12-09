import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import ExpenseForm from '@/components/expense/ExpenseForm';

const state = vi.hoisted(() => ({ invoices: [] as any[], loadInvoices: vi.fn().mockResolvedValue(undefined), loadCustomers: vi.fn().mockResolvedValue(undefined) }));
vi.mock('@/context/data/DataContext', () => ({ useDataContext: () => ({
  invoices: state.invoices, customers: [{ id: 'customer', name: 'Alex Smith' }], vendors: [],
  loadInvoices: state.loadInvoices, loadCustomers: state.loadCustomers, loadVendors: vi.fn(),
}) }));
vi.mock('@/hooks/useOrganizationSettings', () => ({ useOrganizationSettings: () => ({ getCurrencySymbol: () => '$' }) }));
vi.mock('@/components/expense/VendorDialog', () => ({ default: () => null }));
class ResizeObserverMock { observe() {} unobserve() {} disconnect() {} }
Object.assign(globalThis, { ResizeObserver: ResizeObserverMock });
Object.assign(HTMLElement.prototype, { scrollIntoView: () => {}, hasPointerCapture: () => false, setPointerCapture: () => {}, releasePointerCapture: () => {} });

const defaults = { date: new Date(), category: 'Parts', amount: 50, description: 'Repair supplies', expenseType: 'invoice' as const, vendorId: 'none', invoiceId: '' };

describe('Expense work-order selection', () => {
  it('refreshes an incomplete list and saves a searched work order beyond 1000 entries', async () => {
    state.invoices = [];
    const onSubmit = vi.fn();
    const view = render(<ExpenseForm defaultValues={defaults} formId="expense-check" onSubmit={onSubmit} />);
    await waitFor(() => expect(state.loadInvoices).toHaveBeenCalled());
    expect(state.loadCustomers).toHaveBeenCalled();
    state.invoices = Array.from({ length: 1041 }, (_, index) => ({
      id: `order-${index}`, status: 'work_in_progress', customer_id: 'customer', vehicleInfo: { license_plate: `ABC-${index}` },
    }));
    view.rerender(<ExpenseForm defaultValues={defaults} formId="expense-check" onSubmit={onSubmit} />);
    fireEvent.click(screen.getByRole('combobox', { name: 'Work order *' }));
    fireEvent.change(await screen.findByPlaceholderText('Search number, customer or vehicle…'), { target: { value: 'ABC-1040' } });
    fireEvent.click(await screen.findByText('Work in progress · ABC-1040'));
    const form = document.getElementById('expense-check');
    if (!form) throw new Error('Expense form missing');
    fireEvent.submit(form);
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onSubmit.mock.calls[0][0]).toMatchObject({ invoiceId: 'order-1040', amount: 50 });
  });
});
