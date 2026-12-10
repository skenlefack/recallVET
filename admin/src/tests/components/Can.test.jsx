import { render, screen } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';
import Can, { Forbidden } from '../../components/Can';
import { permissionFor } from '../../utils/permissions';

// A receptionist: front desk and billing, no medical records
const granted = { frontDesk: true, billing: true, clinicalCare: false, prescribe: false, farmWork: false };
vi.mock('../../context/TenantContext', () => ({ useTenant: () => ({ can: (p) => granted[p] !== false }) }));

describe('Can', () => {
  it('maps pages to the permission the server checks', () => {
    expect(permissionFor('/clinic/animals/new')).toBe('frontDesk');
    expect(permissionFor('/clinic/encounters/new')).toBe('clinicalCare');
    expect(permissionFor('/farm/visits/new')).toBe('farmWork');
    expect(permissionFor('/pharmacy/sales/new')).toBe('sell');
    expect(permissionFor('/home')).toBeNull();
  });

  it('shows only what the role allows', () => {
    render(<MemoryRouter>
      <Can to="/clinic/appointments/new"><span>book</span></Can>
      <Can to="/clinic/encounters/new"><span>consult</span></Can>
      <Can perm="prescribe" fallback={<span>no rx</span>}><span>rx</span></Can>
      <Can to="/home"><span>home</span></Can>
    </MemoryRouter>);
    expect(screen.getByText('book')).toBeInTheDocument();
    expect(screen.queryByText('consult')).toBeNull();
    expect(screen.getByText('no rx')).toBeInTheDocument();
    expect(screen.getByText('home')).toBeInTheDocument();
  });

  it('explains a refused page', () => {
    render(<MemoryRouter><Forbidden /></MemoryRouter>);
    expect(screen.getByText(/ne permet pas cette action/)).toBeInTheDocument();
  });
});
