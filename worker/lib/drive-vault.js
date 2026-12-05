/* ============================================================================
   worker/lib/drive-vault.js: copy each executed partner MOU into the founder's private Google Drive vault.
   ============================================================================
   The vault is the Drive folder "RoamWise Legal Vault (PRIVATE)" (see the project doc legal-vault.md). The R2 copy
   stays the primary record; this is a second, human-readable copy and it never blocks a signing.

   ONE-TIME SETUP (founder):
     1. Google Cloud: enable the Google Drive API in the same project as the Firebase service account.
     2. In Drive, open the vault folder (or a sub-folder "07 Self-onboarded partners") > Share > add the service
        account's client_email as Editor.
     3. wrangler secret put VAULT_DRIVE_FOLDER_ID   (the folder id from its URL)
   Until both are done the functions return null and nothing else changes.

   Scope drive.file: the service account can only touch files it created itself, not the rest of Drive.
   Files are named by MOU id, role and date only; the partner's name is inside the file, not in the file name.
   ========================================================================= */
import { getServiceAccountAccessToken } from './service-account.js';

export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const API = 'https://www.googleapis.com';

export function vaultFileName({ mouId, role, signedAt, hash }) {
  return String(signedAt || '').slice(0, 10) + '_' + role + '_' + mouId + '_' + String(hash || '').slice(0, 8) + '.html';
}

/* Returns { id } on success, null when not configured or on any failure (the caller keeps going). */
export async function uploadToVault(env, meta, html, fetchImpl = fetch, tokenImpl = getServiceAccountAccessToken) {
  const folder = env && env.VAULT_DRIVE_FOLDER_ID;
  if (!folder || !/^[A-Za-z0-9_-]{10,80}$/.test(folder)) return null;
  try {
    const token = await tokenImpl(env, DRIVE_SCOPE);
    const boundary = 'rwvault' + Math.random().toString(36).slice(2);
    /* meta.name / meta.description: other records (shop invoices and credit notes, 5 Dec 2026) name themselves */
    const metadata = { name: meta.name ? String(meta.name).replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 120) : vaultFileName(meta), parents: [folder], mimeType: 'text/html',
      description: meta.description ? String(meta.description).slice(0, 300) : 'Executed partner MOU. SHA-256 ' + meta.hash + '. Role ' + meta.role + '.' };
    const body = '--' + boundary + '\r\ncontent-type: application/json; charset=UTF-8\r\n\r\n' + JSON.stringify(metadata) + '\r\n--' + boundary + '\r\ncontent-type: text/html; charset=UTF-8\r\n\r\n' + html + '\r\n--' + boundary + '--';
    const res = await fetchImpl(API + '/upload/drive/v3/files?uploadType=multipart&supportsAllDrives=true&fields=id', { method: 'POST', headers: { authorization: 'Bearer ' + token, 'content-type': 'multipart/related; boundary=' + boundary }, body });
    if (!res.ok) return null;
    const j = await res.json();
    return j && typeof j.id === 'string' ? { id: j.id } : null;
  } catch (_) { return null; }
}

/* Used only when the retention period ends. */
export async function deleteFromVault(env, fileId, fetchImpl = fetch, tokenImpl = getServiceAccountAccessToken) {
  if (!fileId || !/^[A-Za-z0-9_-]{10,80}$/.test(fileId) || !(env && env.VAULT_DRIVE_FOLDER_ID)) return false;
  try {
    const token = await tokenImpl(env, DRIVE_SCOPE);
    const res = await fetchImpl(API + '/drive/v3/files/' + fileId + '?supportsAllDrives=true', { method: 'DELETE', headers: { authorization: 'Bearer ' + token } });
    return res.ok || res.status === 404;
  } catch (_) { return false; }
}
