import { BlobWriter, TextReader, ZipWriter, configure } from '@zip.js/zip.js';
import type { BuiltZipArtifact, OnboardingDraft, ZipEncryptionMode } from './types';
import {
  buildCredentialsTxtContent,
  computeZipFingerprint,
  normalizeTicket,
} from './utils';

configure({
  useWebWorkers: false,
  useCompressionStream: true,
});

function uint8ArrayToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export async function createEncryptedOnboardingZip(
  draft: Pick<OnboardingDraft, 'ticket' | 'userEmail' | 'tempPassword' | 'zipPassword'>,
  encryption: ZipEncryptionMode
): Promise<Omit<BuiltZipArtifact, 'savedToDesktop' | 'desktopPathLabel'>> {
  const cleanTicket = normalizeTicket(draft.ticket);
  if (!cleanTicket) {
    throw new Error('Ticket number is required to build the archive.');
  }
  if (!draft.userEmail.trim()) {
    throw new Error('Created user email is required.');
  }
  if (!draft.tempPassword) {
    throw new Error('Temporary password is required.');
  }
  if (!draft.zipPassword) {
    throw new Error('ZIP encryption password is required.');
  }

  const txtFileName = `${cleanTicket}.txt`;
  const zipFileName = `${cleanTicket}.zip`;
  const txtContent = buildCredentialsTxtContent(draft.userEmail, draft.tempPassword);

  const blobWriter = new BlobWriter('application/zip');
  const zipWriter = new ZipWriter(blobWriter, {
    password: draft.zipPassword,
    zipCrypto: encryption === 'zipcrypto',
    encryptionStrength: 3,
  });

  await zipWriter.add(txtFileName, new TextReader(txtContent));
  const zipBlob = await zipWriter.close();

  const arrayBuffer = await zipBlob.arrayBuffer();
  const bytes = new Uint8Array(arrayBuffer);
  const base64 = uint8ArrayToBase64(bytes);

  return {
    ticket: cleanTicket,
    fileName: zipFileName,
    txtFileName,
    txtContent,
    base64,
    bytes,
    sizeBytes: bytes.byteLength,
    fingerprint: computeZipFingerprint(draft, encryption),
    builtAt: Date.now(),
    encryption,
  };
}
