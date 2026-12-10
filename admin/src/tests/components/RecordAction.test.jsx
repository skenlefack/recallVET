import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import RecordAction, { ActiveToggle } from '../../components/RecordAction';
import { api } from '../../services/api';

// An administrator may delete records, a pharmacist may not
let granted = { deleteRecords: true, manageStock: true };
vi.mock('../../context/TenantContext', () => ({ useTenant: () => ({ can: (p) => !!granted[p] }) }));
vi.mock('../../services/api', () => ({
  getToken: () => 'token',
  api: { delete: vi.fn(), post: vi.fn(), put: vi.fn() }
}));

beforeEach(() => {
  vi.clearAllMocks();
  granted = { deleteRecords: true, manageStock: true };
});

describe('RecordAction', () => {
  it('asks before deleting, then reports success', async () => {
    api.delete.mockResolvedValue({ success: true });
    const onDone = vi.fn();
    render(<RecordAction endpoint="/v1/clinic/vaccinations/3" label="Supprimer" title="Supprimer ?" message="Définitif" onDone={onDone} />);

    fireEvent.click(screen.getByRole('button', { name: /Supprimer/ }));
    expect(api.delete).not.toHaveBeenCalled();
    fireEvent.click((await screen.findAllByRole('button', { name: /Supprimer/ })).at(-1));

    await waitFor(() => expect(onDone).toHaveBeenCalled());
    expect(api.delete).toHaveBeenCalledWith('/v1/clinic/vaccinations/3', 'token');
  });

  it('shows the server refusal', async () => {
    api.delete.mockResolvedValue({ success: false, message: 'Used by other records' });
    render(<RecordAction endpoint="/v1/clinic/encounters/1" label="Supprimer" message="?" />);

    fireEvent.click(screen.getByRole('button', { name: /Supprimer/ }));
    fireEvent.click((await screen.findAllByRole('button', { name: /Supprimer/ })).at(-1));

    expect(await screen.findByText('Used by other records')).toBeInTheDocument();
  });

  it('is hidden from roles without the permission', () => {
    granted = {};
    render(<RecordAction endpoint="/v1/clinic/animals/1" label="Archiver" />);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('reactivates through PUT is_active', async () => {
    api.put.mockResolvedValue({ success: true });
    const onChange = vi.fn();
    render(<ActiveToggle endpoint="/v1/pharmacy/products/5" active={false} name="Amoxicilline" perm="manageStock" onChange={onChange} />);

    fireEvent.click(screen.getByRole('button', { name: /Réactiver/ }));
    fireEvent.click((await screen.findAllByRole('button', { name: /Réactiver/ })).at(-1));

    await waitFor(() => expect(onChange).toHaveBeenCalledWith(true));
    expect(api.put).toHaveBeenCalledWith('/v1/pharmacy/products/5', { is_active: true }, 'token');
  });
});
