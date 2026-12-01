// Tests against a real, migrated MySQL database (npm run test:db). Never point this at production.
module.exports = {
  testEnvironment: 'node',
  testMatch: ['**/tests/db/**/*.dbtest.js'],
  setupFiles: ['./tests/db/setup.js'],
  testTimeout: 30000,
  maxWorkers: 1,
  silent: true
};
