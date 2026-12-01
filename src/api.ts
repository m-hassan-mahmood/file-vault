import { fetchAuthSession } from 'aws-amplify/auth';
import outputs from '../amplify_outputs.json';

const custom = (outputs as { custom?: { restApiUrl?: string } }).custom;
const baseUrl = (custom?.restApiUrl ?? '').replace(/\/$/, '');

async function call<T>(path: string, body: unknown): Promise<T> {
  const session = await fetchAuthSession();
  const token = session.tokens?.idToken?.toString();
  if (!token) throw new Error('Not signed in');
  const res = await fetch(`${baseUrl}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: token },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message ?? `Request failed (${res.status})`);
  return data as T;
}

export const getUploadUrl = (fileName: string, contentType: string, size: number) =>
  call<{ uploadUrl: string; key: string }>('/files/upload-url', { fileName, contentType, size });

export const getDownloadUrl = (key: string) => call<{ downloadUrl: string }>('/files/download-url', { key });

export const deleteObject = (key: string) => call<{ deleted: string }>('/files/delete', { key });

export async function currentGroups(): Promise<string[]> {
  const session = await fetchAuthSession();
  const groups = session.tokens?.idToken?.payload['cognito:groups'];
  return Array.isArray(groups) ? (groups as string[]) : [];
}
