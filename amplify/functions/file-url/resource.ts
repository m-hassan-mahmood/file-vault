import { defineFunction } from '@aws-amplify/backend';

export const fileUrl = defineFunction({
  name: 'file-url',
  entry: './handler.ts',
  timeoutSeconds: 10,
  memoryMB: 256,
  environment: {
    URL_TTL_SECONDS: '300',
    MAX_BYTES: String(10 * 1024 * 1024),
    ALLOWED_ORIGINS: 'https://main.d27on6msjkk45h.amplifyapp.com,http://localhost:5173',
  },
});
