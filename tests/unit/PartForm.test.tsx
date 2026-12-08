import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import PartForm from '@/components/part/PartForm';

class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}
Object.assign(globalThis, { ResizeObserver: ResizeObserverMock });

vi.mock('@/context/data/DataContext', () => ({
  useDataContext: () => ({
    vendors: [],
    invoices: [],
    loadVendors: vi.fn(),
    loadInvoices: vi.fn(),
  }),
}));

vi.mock('@/hooks/useOrganizationSettings', () => ({
  useOrganizationSettings: () => ({ getCurrencySymbol: () => 'Rs' }),
}));

vi.mock('@/components/part/VendorDialog', () => ({ default: () => null }));

describe('PartForm saving', () => {
  it('saves with only a name and uses it as the description', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(<PartForm formId="part-form-test" onSubmit={onSubmit} onCancel={vi.fn()} submitLabel="Add Part" />);

    fireEvent.change(screen.getByLabelText('Part Name *'), { target: { value: 'Oil filter' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add Part' }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0][0]).toMatchObject({
      name: 'Oil filter',
      description: 'Oil filter',
      vendorId: '',
      price: 0,
      cost: 0,
      quantity: 0,
    });
  });

  it('does not submit without a name', async () => {
    const onSubmit = vi.fn();
    render(<PartForm formId="part-form-test" onSubmit={onSubmit} onCancel={vi.fn()} submitLabel="Add Part" />);

    fireEvent.click(screen.getByRole('button', { name: 'Add Part' }));

    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
