process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-key-that-is-long-enough-32chars';
process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'test-jwt-refresh-secret-key-long-enough-32';
process.env.STRIPE_SECRET_KEY = process.env.STRIPE_SECRET_KEY || 'sk_test_fake';
process.env.INTEGRATIONS_ENCRYPTION_KEY = process.env.INTEGRATIONS_ENCRYPTION_KEY || 'db-test-integrations-key-0123456789abcdef';
process.env.DB_NAME = process.env.DB_NAME || 'recallvet_test';

if (!/test/i.test(process.env.DB_NAME)) {
  throw new Error(`Refusing to run DB tests against "${process.env.DB_NAME}": the database name must contain "test"`);
}

jest.mock('../../services/logger', () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn(), debug: jest.fn() }));
