import '@testing-library/jest-dom';

// Mock i18next: resolve keys from the French translations so tests see real labels
vi.mock('react-i18next', async () => {
  const { buildResources } = await import('../locales');
  const fr = buildResources().fr.translation;
  const t = (key, vars = {}) => {
    const value = key.split('.').reduce((node, part) => node?.[part], fr);
    if (typeof value !== 'string') return key;
    return value.replace(/{{\s*(\w+)\s*}}/g, (_, name) => vars[name] ?? '');
  };
  return {
  useTranslation: () => ({
    t,
    i18n: { changeLanguage: vi.fn(), language: 'fr', resolvedLanguage: 'fr', dir: () => 'ltr' }
  }),
  Trans: ({ children }) => children,
  initReactI18next: { type: '3rdParty', init: vi.fn() }
  };
});

// Mock react-router-dom navigation
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return {
    ...actual,
    useNavigate: () => vi.fn(),
    useParams: () => ({}),
    useSearchParams: () => [new URLSearchParams(), vi.fn()]
  };
});
