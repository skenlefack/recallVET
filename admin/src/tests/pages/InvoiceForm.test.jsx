import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import InvoiceForm from '../../pages/clinic/InvoiceForm';

const mockPost = vi.fn().mockResolvedValue({ success: true, data: { id: 1 } });
const catalogItems = [
  { item_type: 'service', id: 7, code: 'CONS', name: 'Consultation generale', category: 'consultation', unit_price: '10000.00', tax_rate: '19.25' },
  { item_type: 'product', id: 3, code: 'VR1', name: 'Vaccin rage', category: 'product', unit_price: '5000.00', tax_rate: '0.00', total_stock: 4 }
];

vi.mock('../../services/api', () => ({
  getToken: () => 't',
  api: {
    get: vi.fn(async (url) => {
      if (url === '/v1/tenant') return { success: true, data: { default_currency: 'XAF', effective_tax_rate: 19.25 } };
      return { success: true, data: url.includes('/catalog/items') ? catalogItems : [] };
    }),
    post: (...args) => mockPost(...args),
    put: vi.fn()
  }
}));

vi.mock('../../context/TenantContext', () => ({ useTenant: () => ({ can: () => true }) }));

describe('InvoiceForm', () => {
  it('proposes the clinic VAT rate (19.25 %), accepts it and rounds the totals to the franc', async () => {
    const { container } = render(<MemoryRouter><InvoiceForm /></MemoryRouter>);
    const [qty, price, , vat] = container.querySelectorAll('tbody input[type="number"]');
    fireEvent.change(container.querySelector('tbody input[type="text"]'), { target: { value: 'Consultation' } });
    fireEvent.change(price, { target: { value: '5000' } });
    // The clinic's VAT rate (here Cameroon's) is proposed on the line
    await waitFor(() => expect(vat.value).toBe('19.25'));

    // The browser would block the form if a field refused 19.25
    expect(vat.checkValidity()).toBe(true);
    expect(qty.checkValidity()).toBe(true);
    // 5 000 + 962.5 of VAT, rounded to 963
    expect(screen.getAllByText(/5\s963/).length).toBeGreaterThan(0);

    fireEvent.submit(container.querySelector('form'));
    await waitFor(() => expect(mockPost).toHaveBeenCalled());
    expect(mockPost.mock.calls[0][1].lines[0]).toMatchObject({ unit_price: 5000, tax_rate: 19.25, quantity: 1 });
  });

  it('fills a line from a catalogue service, and keeps free text possible', async () => {
    mockPost.mockClear();
    const { container } = render(<MemoryRouter><InvoiceForm /></MemoryRouter>);
    fireEvent.change(container.querySelector('tbody input[type="text"]'), { target: { value: 'cons' } });
    const option = await screen.findByText('Consultation generale');
    fireEvent.mouseDown(option);

    const [, price, , vat] = container.querySelectorAll('tbody input[type="number"]');
    expect(price.value).toBe('10000');
    expect(vat.value).toBe('19.25');
    expect(screen.getByText('Prestation du catalogue')).toBeInTheDocument();

    fireEvent.submit(container.querySelector('form'));
    await waitFor(() => expect(mockPost).toHaveBeenCalled());
    expect(mockPost.mock.calls[0][1].lines[0]).toMatchObject({ description: 'Consultation generale', reference_type: 'consultation', reference_id: 7 });
  });
});
