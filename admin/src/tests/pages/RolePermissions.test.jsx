import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import RolePermissions from '../../pages/settings/RolePermissions';

const roles = ['owner', 'admin', 'vet', 'assistant', 'receptionist', 'pharmacist', 'farm_tech'];
const defaults = { clinicalCare: ['owner', 'admin', 'vet', 'assistant'], manageTenant: ['owner', 'admin'] };
const matrix = {
  roles,
  permissions: Object.entries(defaults).map(([name, d]) => ({ name, editable: name !== 'manageTenant', defaults: d })),
  grid: Object.fromEntries(roles.map(r => [r, Object.fromEntries(Object.entries(defaults).map(([p, d]) => [p, d.includes(r)]))]))
};
const mockPut = vi.fn(async () => ({ success: true, data: matrix }));
vi.mock('../../services/api', () => ({
  getToken: () => 't',
  api: { get: vi.fn(async () => ({ success: true, data: matrix })), put: (...a) => mockPut(...a) }
}));
const refreshPermissions = vi.fn();
vi.mock('../../context/TenantContext', () => ({ useTenant: () => ({ refreshPermissions }) }));

describe('RolePermissions', () => {
  it('lets a receptionist be allowed care, but not the owner or the settings to change', async () => {
    render(<MemoryRouter><RolePermissions /></MemoryRouter>);
    const box = await screen.findByLabelText('receptionist clinicalCare');
    expect(box).not.toBeChecked();
    expect(screen.getByLabelText('owner clinicalCare')).toBeDisabled();
    expect(screen.getByLabelText('vet manageTenant')).toBeDisabled();

    fireEvent.click(box);
    fireEvent.click(screen.getByText('Enregistrer'));
    await waitFor(() => expect(mockPut).toHaveBeenCalled());
    const sent = mockPut.mock.calls[0][1].grid;
    expect(sent.receptionist.clinicalCare).toBe(true);
    expect(sent.owner).toBeUndefined();
    expect(sent.vet.manageTenant).toBeUndefined();
    expect(refreshPermissions).toHaveBeenCalled();
  });
});
