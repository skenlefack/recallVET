import { render, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { MemoryRouter } from 'react-router-dom';

// Every page must render (empty API answers, list and edit routes) without throwing
const ok = { success: true, data: [], pagination: { total: 0 } };
vi.mock('../../services/api', () => {
  const api = {
    get: vi.fn(async () => ok), post: vi.fn(async () => ok), put: vi.fn(async () => ok),
    patch: vi.fn(async () => ok), delete: vi.fn(async () => ok), upload: vi.fn(async () => ok),
    download: vi.fn(async () => ({ success: true }))
  };
  return { api, default: api, getToken: () => 'token', getTenantId: () => '1', API_URL: '' };
});
vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({ user: { id: 1, first_name: 'Test', last_name: 'User', email: 't@t.cm', role: 'superadmin' }, tenants: [], isAuthenticated: true, logout: vi.fn(), login: vi.fn() })
}));
vi.mock('../../context/TenantContext', () => ({
  useTenant: () => ({ tenant: { id: 1, name: 'Clinique', currency: 'XAF', role: 'owner' }, can: () => true, switchTenant: vi.fn(), refreshTenant: vi.fn() })
}));
vi.mock('react-leaflet', () => {
  const Stub = ({ children }) => <div>{children}</div>;
  return { MapContainer: Stub, TileLayer: () => null, CircleMarker: Stub, Circle: () => null, Popup: Stub, useMap: () => ({ setView: vi.fn(), fitBounds: vi.fn(), getZoom: () => 6 }), useMapEvents: () => null };
});
vi.mock('../../context/ThemeContext', () => ({
  useTheme: () => ({ theme: 'light', toggleTheme: vi.fn() })
}));
vi.mock('@fullcalendar/react', () => ({ default: () => <div /> }));
vi.mock('recharts', async () => {
  const Stub = ({ children }) => <div>{children}</div>;
  return new Proxy({}, { get: () => Stub });
});

// Dashboards that need real API payload shapes (objects with totals/series) are left out
const NEEDS_REAL_DATA = ['dashboard/AnalyticsDashboard.jsx', 'dashboard/MultiClinicDashboard.jsx', 'superadmin/PlatformDashboard.jsx'];
const pages = Object.fromEntries(Object.entries(
  import.meta.glob('../../pages/{clinic,farm,pharmacy,settings,superadmin,dashboard,notifications}/*.jsx')
).filter(([p]) => !NEEDS_REAL_DATA.includes(p.replace('../../pages/', ''))));

afterEach(cleanup);

describe('pages render', () => {
  it.each(Object.keys(pages).map(p => [p.replace('../../pages/', '')]))('%s', async (name) => {
    const Page = (await pages[`../../pages/${name}`]()).default;
    const errors = [];
    const spy = vi.spyOn(console, 'error').mockImplementation((...args) => errors.push(args.join(' ')));
    expect(() => render(<MemoryRouter><Page show onClose={() => {}} /></MemoryRouter>)).not.toThrow();
    await new Promise(r => setTimeout(r, 30));
    spy.mockRestore();
    expect(errors.filter(e => /is not a function|Cannot read prop|is not defined|before initialization/.test(e))).toEqual([]);
  });
});
