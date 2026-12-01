import { defineStorage } from '@aws-amplify/backend';
import { fileUrl } from '../functions/file-url/resource';

/**
 * Private S3 bucket. Browsers never get bucket permissions directly:
 * the file-url Lambda issues short-lived presigned URLs instead.
 */
export const storage = defineStorage({
  name: 'fileVaultFiles',
  access: (allow) => ({
    'uploads/*': [allow.resource(fileUrl).to(['read', 'write', 'delete'])],
  }),
});
