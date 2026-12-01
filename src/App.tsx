import { useCallback, useEffect, useRef, useState } from 'react';
import { Authenticator } from '@aws-amplify/ui-react';
import { generateClient } from 'aws-amplify/data';
import type { Schema } from '../amplify/data/resource';
import { currentGroups, deleteObject, getDownloadUrl, getUploadUrl } from './api';

const client = generateClient<Schema>();
type FileRecord = Schema['FileRecord']['type'];

const MAX_BYTES = 10 * 1024 * 1024;

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function FileVault({ email, signOut }: { email: string; signOut: () => void }) {
  const [files, setFiles] = useState<FileRecord[]>([]);
  const [groups, setGroups] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const refresh = useCallback(async () => {
    const { data, errors } = await client.models.FileRecord.list({ limit: 500 });
    if (errors?.length) {
      setMessage({ kind: 'error', text: errors[0].message });
      return;
    }
    setFiles([...data].sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? '')));
  }, []);

  useEffect(() => {
    void refresh();
    void currentGroups().then(setGroups);
  }, [refresh]);

  const upload = async (file: File) => {
    if (file.size > MAX_BYTES) {
      setMessage({ kind: 'error', text: 'Files must be 10 MB or smaller.' });
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const contentType = file.type || 'application/octet-stream';
      const { uploadUrl, key } = await getUploadUrl(file.name, contentType, file.size);
      const put = await fetch(uploadUrl, { method: 'PUT', headers: { 'Content-Type': contentType }, body: file });
      if (!put.ok) throw new Error(`Upload to S3 failed (${put.status})`);
      const { errors } = await client.models.FileRecord.create({ name: file.name, key, size: file.size, contentType });
      if (errors?.length) throw new Error(errors[0].message);
      setMessage({ kind: 'ok', text: `Saved "${file.name}".` });
      await refresh();
    } catch (e) {
      setMessage({ kind: 'error', text: (e as Error).message });
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const download = async (f: FileRecord) => {
    try {
      const { downloadUrl } = await getDownloadUrl(f.key);
      window.open(downloadUrl, '_blank', 'noopener');
    } catch (e) {
      setMessage({ kind: 'error', text: (e as Error).message });
    }
  };

  const remove = async (f: FileRecord) => {
    setBusy(true);
    try {
      await deleteObject(f.key);
      await client.models.FileRecord.delete({ id: f.id });
      setMessage({ kind: 'ok', text: `Deleted "${f.name}".` });
      await refresh();
    } catch (e) {
      setMessage({ kind: 'error', text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const isAdmin = groups.includes('Admins');

  return (
    <div className="shell">
      <header className="top">
        <div>
          <h1>File Vault</h1>
          <p className="muted">
            {email} · {groups.length ? groups.join(', ') : 'no group yet'}
          </p>
        </div>
        <button className="ghost" onClick={signOut}>
          Sign out
        </button>
      </header>

      <section
        className={`drop ${busy ? 'busy' : ''}`}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          const f = e.dataTransfer.files[0];
          if (f && !busy) void upload(f);
        }}
      >
        <p>{busy ? 'Working…' : 'Drop a file here, or'}</p>
        <label className="primary">
          Choose file
          <input
            ref={inputRef}
            type="file"
            hidden
            disabled={busy}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void upload(f);
            }}
          />
        </label>
        <p className="muted small">Up to 10 MB. Files are stored privately in Amazon S3.</p>
      </section>

      {message && <p className={`msg ${message.kind}`}>{message.text}</p>}

      <section>
        <h2>{isAdmin ? 'All files (admin view)' : 'Your files'}</h2>
        {files.length === 0 ? (
          <p className="muted">No files saved yet.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Size</th>
                  <th>Saved</th>
                  {isAdmin && <th>Owner</th>}
                  <th />
                </tr>
              </thead>
              <tbody>
                {files.map((f) => (
                  <tr key={f.id}>
                    <td className="name">{f.name}</td>
                    <td>{formatSize(f.size)}</td>
                    <td>{f.createdAt ? new Date(f.createdAt).toLocaleString() : ''}</td>
                    {isAdmin && <td className="muted small">{f.owner?.split('::')[0]}</td>}
                    <td className="actions">
                      <button onClick={() => void download(f)}>Open</button>
                      <button className="danger" disabled={busy} onClick={() => void remove(f)}>
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

export default function App() {
  return (
    <Authenticator loginMechanisms={['email']} signUpAttributes={['email']}>
      {({ signOut, user }) => (
        <FileVault email={user?.signInDetails?.loginId ?? user?.username ?? ''} signOut={() => signOut?.()} />
      )}
    </Authenticator>
  );
}
