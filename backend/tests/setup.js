// Set test environment variables before anything loads (CI can override via env)
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-jwt-secret-key-that-is-long-enough-32chars';
process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'test-jwt-refresh-secret-key-long-enough-32';
process.env.DB_HOST = process.env.DB_HOST || 'localhost';
process.env.DB_USER = process.env.DB_USER || 'root';
process.env.DB_PASSWORD = process.env.DB_PASSWORD || '';
process.env.DB_NAME = process.env.DB_NAME || 'recallvet_test';
process.env.DB_PORT = process.env.DB_PORT || '3306';

// Clinics keep the default role matrix unless a test says otherwise (no database query per permission check)
jest.mock('../services/rolePermissionService', () => ({
  getOverrides: jest.fn().mockResolvedValue({}),
  saveOverrides: jest.fn().mockResolvedValue()
}));

// Suppress winston output in tests
jest.mock('../services/logger', () => ({
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
  debug: jest.fn()
}));
