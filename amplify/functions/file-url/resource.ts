import { defineFunction } from '@aws-amplify/backend';
import { ALLOWED_ORIGINS } from '../../origins';

export const fileUrl = defineFunction({
  name: 'file-url',
  entry: './handler.ts',
  timeoutSeconds: 10,
  memoryMB: 256,
  environment: {
    URL_TTL_SECONDS: '300',
    MAX_BYTES: String(10 * 1024 * 1024),
    ALLOWED_ORIGINS: ALLOWED_ORIGINS.join(','),
  },
});
