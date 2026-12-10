import { defineConfig } from 'vitest/config';

// API tests run against a real, separate PostgreSQL database (wiped before each run):
// locally the docker compose one (database furtu_test, created if missing), in CI a service container.
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL ?? 'postgres://furtu:furtu@localhost:5435/furtu_test';

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
    globalSetup: ['src/tests/global-setup.ts'],
    // the API tests share one database, so files run one after another
    fileParallelism: false,
    env: {
      NODE_ENV: 'test',
      LOG_LEVEL: 'error',
      DATABASE_URL: TEST_DATABASE_URL,
      SESSION_SECRET: 'test-session-secret-test-session-secret-xx',
      PUBLIC_API_URL: 'http://localhost:4100',
      WEB_URL: 'http://localhost:3100',
      ADMIN_URL: 'http://localhost:5175',
      S3_ENDPOINT: 'http://localhost:9020',
      S3_BUCKET: 'test',
      S3_ACCESS_KEY_ID: 'test',
      S3_SECRET_ACCESS_KEY: 'test',
      S3_PUBLIC_URL: 'http://localhost:9020/test',
      REVALIDATE_SECRET: 'test-revalidate-secret-xxxxxxxx',
      // keep the developer's own .env (and SMTP settings) out of the tests
      SMTP_HOST: '',
    },
  },
});
