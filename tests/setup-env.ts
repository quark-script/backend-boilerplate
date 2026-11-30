import { inject } from 'vitest';

Object.assign(process.env, {
  NODE_ENV: 'test',
  LOG_LEVEL: 'silent',
  DATABASE_URL: inject('databaseUrl'),
  AUTH_ENABLED: 'true',
  AUTH_SECRET: 'test-secret-that-is-at-least-32-characters-long',
  RATE_LIMIT_MAX: '10000',
  EMAIL_PROVIDER: 'console',
});
