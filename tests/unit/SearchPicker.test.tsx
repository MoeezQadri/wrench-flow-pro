import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { SearchPicker } from '@/components/ui/search-picker';

class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}

Object.assign(globalThis, { ResizeObserver: ResizeObserverMock });
Object.assign(HTMLElement.prototype, {
  scrollIntoView: () => {},
  hasPointerCapture: () => false,
  setPointerCapture: () => {},
  releasePointerCapture: () => {},
});

describe('SearchPicker in a dialog', () => {
  it('searches and selects an option', async () => {
    const onChange = vi.fn();
    render(
      <Dialog open>
        <DialogContent>
          <DialogTitle>Choose part</DialogTitle>
          <DialogDescription>Search inventory</DialogDescription>
          <SearchPicker
            value=""
            onChange={onChange}
            options={[
              { value: 'p1', label: 'Brake pad' },
              { value: 'p2', label: 'Oil filter' },
            ]}
          />
        </DialogContent>
      </Dialog>,
    );

    fireEvent.click(screen.getByRole('combobox'));
    const search = await screen.findByPlaceholderText('Search…');
    fireEvent.change(search, { target: { value: 'Brake' } });
    fireEvent.click(await screen.findByText('Brake pad'));

    expect(onChange).toHaveBeenCalledWith('p1');
  });
});
