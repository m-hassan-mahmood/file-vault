import type { APIGatewayProxyEvent, APIGatewayProxyHandler, APIGatewayProxyResult } from 'aws-lambda';
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { randomUUID } from 'node:crypto';
import { env } from '$amplify/env/file-url';

const s3 = new S3Client();
const bucket = env.FILE_VAULT_FILES_BUCKET_NAME;
const ttl = Number(env.URL_TTL_SECONDS);
const maxBytes = Number(env.MAX_BYTES);
const allowedOrigins = env.ALLOWED_ORIGINS.split(',');

function respond(event: APIGatewayProxyEvent, statusCode: number, body: unknown): APIGatewayProxyResult {
  const origin = event.headers?.origin ?? event.headers?.Origin ?? '';
  return {
    statusCode,
    headers: {
      'Content-Type': 'application/json',
      'Access-Control-Allow-Origin': allowedOrigins.includes(origin) ? origin : allowedOrigins[0],
      Vary: 'Origin',
    },
    body: JSON.stringify(body),
  };
}

function safeName(name: string) {
  return name.replace(/[^\w.\- ]+/g, '_').slice(0, 120) || 'file';
}

export const handler: APIGatewayProxyHandler = async (event) => {
  // Identity comes from the Cognito authorizer, never from the request body.
  const claims = event.requestContext.authorizer?.claims ?? {};
  const sub: string | undefined = claims.sub;
  if (!sub) return respond(event, 401, { message: 'Unauthorized' });
  const groups = String(claims['cognito:groups'] ?? '');
  const isAdmin = groups.split(/[,\s[\]]+/).includes('Admins');
  const ownPrefix = `uploads/${sub}/`;

  let body: Record<string, unknown>;
  try {
    body = JSON.parse(event.body ?? '{}');
  } catch {
    return respond(event, 400, { message: 'Invalid JSON body' });
  }

  const action = event.resource.split('/').pop();
  try {
    if (action === 'upload-url') {
      const fileName = typeof body.fileName === 'string' ? body.fileName : '';
      const contentType = typeof body.contentType === 'string' ? body.contentType : 'application/octet-stream';
      const size = Number(body.size);
      if (!fileName) return respond(event, 400, { message: 'fileName is required' });
      if (!Number.isFinite(size) || size <= 0 || size > maxBytes) {
        return respond(event, 400, { message: `File size must be between 1 byte and ${maxBytes} bytes` });
      }
      const key = `${ownPrefix}${randomUUID()}-${safeName(fileName)}`;
      const uploadUrl = await getSignedUrl(
        s3,
        new PutObjectCommand({ Bucket: bucket, Key: key, ContentType: contentType, ContentLength: size }),
        { expiresIn: ttl },
      );
      console.log(JSON.stringify({ msg: 'upload url issued', sub, key, size }));
      return respond(event, 200, { uploadUrl, key });
    }

    const key = typeof body.key === 'string' ? body.key : '';
    if (!key.startsWith('uploads/') || key.includes('..')) return respond(event, 400, { message: 'Invalid key' });
    if (!key.startsWith(ownPrefix) && !isAdmin) {
      console.warn(JSON.stringify({ msg: 'forbidden key access', sub, key }));
      return respond(event, 403, { message: 'Forbidden' });
    }

    if (action === 'download-url') {
      const fileName =
        key
          .split('/')
          .pop()
          ?.replace(/^[0-9a-f-]{36}-/, '') ?? 'file';
      const downloadUrl = await getSignedUrl(
        s3,
        new GetObjectCommand({
          Bucket: bucket,
          Key: key,
          ResponseContentDisposition: `inline; filename="${fileName.replace(/"/g, '')}"`,
        }),
        { expiresIn: ttl },
      );
      return respond(event, 200, { downloadUrl });
    }

    if (action === 'delete') {
      await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
      console.log(JSON.stringify({ msg: 'object deleted', sub, key }));
      return respond(event, 200, { deleted: key });
    }

    return respond(event, 404, { message: 'Not found' });
  } catch (err) {
    console.error(JSON.stringify({ msg: 'request failed', action, error: (err as Error).message }));
    return respond(event, 500, { message: 'Internal error' });
  }
};
