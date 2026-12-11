import type { FlowPayload } from './types';
import { isValidEmail } from './utils';

// Standard Power Automate "When a Teams webhook request is received" allows ~28 KB max payload.
const MAX_TEAMS_WEBHOOK_BYTES = 26500;

export function validateWebhookUrl(url: string): string | null {
  const trimmed = url.trim();
  if (!trimmed) {
    return 'Power Automate Webhook URL is not configured.';
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') {
      return 'Webhook URL must use HTTPS.';
    }
    return null;
  } catch {
    return 'Webhook URL is not a valid URL.';
  }
}

export async function dispatchToPowerAutomate(
  webhookUrl: string,
  payload: FlowPayload,
  waitAfterMs = 0
): Promise<{ status: number; byteSize: number }> {
  const urlErr = validateWebhookUrl(webhookUrl);
  if (urlErr) {
    throw new Error(urlErr);
  }

  if (!isValidEmail(payload.reporterEmail)) {
    throw new Error('Reporter email is invalid.');
  }

  // Double-check every mention entry matches reporterEmail right before network call
  const targetEmail = payload.reporterEmail.trim().toLowerCase();
  for (const m of 'mentions' in payload ? payload.mentions : []) {
    if (m.mentioned.address.trim().toLowerCase() !== targetEmail) {
      throw new Error(
        `Safety check blocked send: mention address "${m.mentioned.address}" does not match reporter "${targetEmail}".`
      );
    }
  }

  const serialized = JSON.stringify(payload);
  const byteSize = new Blob([serialized]).size;

  if (byteSize > MAX_TEAMS_WEBHOOK_BYTES) {
    throw new Error(
      `Payload size (${(byteSize / 1024).toFixed(
        1
      )} KB) exceeds the 26.5 KB free Teams Webhook limit. Shorten the HTML template or remove inline base64 images.`
    );
  }

  const response = await fetch(webhookUrl.trim(), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: serialized,
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(
      `Power Automate webhook returned HTTP ${response.status}${
        errText ? `: ${errText.slice(0, 180)}` : ''
      }`
    );
  }

  if (waitAfterMs > 0) {
    await new Promise((resolve) => setTimeout(resolve, waitAfterMs));
  }

  return {
    status: response.status,
    byteSize,
  };
}
