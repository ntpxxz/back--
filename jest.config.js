module.exports = {
  testEnvironment: 'node',
  collectCoverageFrom: [
    'server.js',
    'routes/**/*.js'
  ],
  testMatch: ['**/__tests__/**/*.test.js'],
  verbose: true
};
