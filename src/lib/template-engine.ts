import type {
  EmailTemplate,
  GraphMentionItem,
  OnboardingDraft,
} from './types';
import { escapeHtml, generateHexGuid32, isValidEmail, normalizeTicket } from './utils';

export const MENTION_TOKEN = '{{mentionRecipient}}';

export interface TemplateVariableSpec {
  token: string;
  label: string;
}

export const TEMPLATE_VARIABLES: TemplateVariableSpec[] = [
  { token: '{{ticket}}', label: 'Ticket' },
  { token: '{{userEmail}}', label: 'User Email' },
  { token: '{{zipPassword}}', label: 'ZIP Password' },
  { token: '{{zipFileName}}', label: 'ZIP File' },
  { token: '{{reporterName}}', label: 'Reporter Name' },
  { token: '{{reporterEmail}}', label: 'Reporter Email' },
];

/**
 * Converts visual editor HTML (which displays non-editable [data-mention-recipient] chips)
 * back into clean stored template HTML containing {{mentionRecipient}}.
 */
export function serializeEditorHtmlToTemplate(editorHtml: string): string {
  if (!editorHtml) return '';
  const parser = new DOMParser();
  const doc = parser.parseFromString(editorHtml, 'text/html');
  const chips = doc.querySelectorAll('[data-mention-recipient]');
  chips.forEach((chip) => {
    const textNode = doc.createTextNode(MENTION_TOKEN);
    chip.replaceWith(textNode);
  });
  return doc.body.innerHTML;
}

/**
 * Converts stored template HTML containing {{mentionRecipient}} into visual editor HTML
 * with a clean @recipient chip.
 */
export function hydrateTemplateToEditorHtml(
  templateHtml: string,
  previewLabel = '@reporter@company.com'
): string {
  const chipHtml = `<span data-mention-recipient="true" contenteditable="false">${escapeHtml(
    previewLabel
  )}</span>`;
  return templateHtml.split(MENTION_TOKEN).join(chipHtml);
}

export interface RenderedEmailResult {
  subject: string;
  htmlBody: string;
  hasMention: boolean;
  mentionText: string;
  mentions: GraphMentionItem[];
  safetyValid: boolean;
  safetyError: string | null;
}

export function renderTeamsTemplate(params: {
  bodyText: string;
  draft: OnboardingDraft;
}): string {
  const { bodyText, draft } = params;
  const exactReporterEmail = draft.reporterEmail.trim().toLowerCase();
  const cleanTicket = normalizeTicket(draft.ticket);
  const scalarMap: Record<string, string> = {
    '{{ticket}}': cleanTicket,
    '{{userEmail}}': draft.userEmail.trim(),
    '{{tempPassword}}': draft.tempPassword,
    '{{zipPassword}}': draft.zipPassword,
    '{{zipFileName}}': `${cleanTicket}.zip`,
    '{{reporterName}}': draft.reporterName.trim() || exactReporterEmail,
    '{{reporterEmail}}': exactReporterEmail,
  };

  let message = bodyText;
  for (const [token, val] of Object.entries(scalarMap)) {
    message = message.split(token).join(val);
  }
  return message.trim();
}

export function renderEmailTemplate(params: {
  template: EmailTemplate;
  draft: OnboardingDraft;
}): RenderedEmailResult {
  const { template, draft } = params;
  const cleanTicket = normalizeTicket(draft.ticket) || 'MSS-2148';
  const exactReporterEmail = draft.reporterEmail.trim().toLowerCase();
  const zipFileName = `${cleanTicket}.zip`;

  const scalarMap: Record<string, string> = {
    '{{ticket}}': cleanTicket,
    '{{userEmail}}': draft.userEmail.trim(),
    '{{tempPassword}}': draft.tempPassword,
    '{{zipPassword}}': draft.zipPassword,
    '{{zipFileName}}': zipFileName,
    '{{reporterName}}': draft.reporterName.trim() || exactReporterEmail,
    '{{reporterEmail}}': exactReporterEmail,
  };

  let subject = template.subject;
  for (const [token, val] of Object.entries(scalarMap)) {
    subject = subject.split(token).join(val);
  }
  subject = subject.split(MENTION_TOKEN).join(exactReporterEmail);

  let body = serializeEditorHtmlToTemplate(template.bodyHtml);
  for (const [token, val] of Object.entries(scalarMap)) {
    body = body.split(token).join(escapeHtml(val));
  }

  // Strictly bind @mention by exact email address only — never ambiguous display names
  const mentionLabel = exactReporterEmail || 'reporter@company.com';
  const mentionDisplayWithAt = `@${mentionLabel}`;
  const mentions: GraphMentionItem[] = [];
  let hasMention = false;

  if (body.includes(MENTION_TOKEN)) {
    hasMention = true;
    let mentionIndex = 0;
    body = body.replace(/\{\{mentionRecipient\}\}/g, () => {
      const owaId = `OWAAM${generateHexGuid32()}Z`;
      mentions.push({
        id: mentionIndex,
        mentionText: mentionDisplayWithAt,
        mentioned: {
          name: mentionLabel,
          address: exactReporterEmail,
        },
      });
      mentionIndex += 1;
      return `<a id="${owaId}" href="mailto:${escapeHtml(exactReporterEmail)}">${escapeHtml(
        mentionDisplayWithAt
      )}</a>`;
    });
  }

  const compactBody = body.replace(/\r?\n/g, '');
  const wrappedHtml = `<html><body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; font-size: 14px; line-height: 1.6; color: #111111;">${compactBody}</body></html>`;

  const safety = verifyExactMentionSafety(wrappedHtml, exactReporterEmail, mentions);

  return {
    subject: subject.trim(),
    htmlBody: wrappedHtml,
    hasMention,
    mentionText: hasMention ? mentionDisplayWithAt : '',
    mentions,
    safetyValid: safety.valid,
    safetyError: safety.error,
  };
}

export function verifyExactMentionSafety(
  renderedHtml: string,
  expectedReporterEmail: string,
  mentions: GraphMentionItem[]
): { valid: boolean; error: string | null } {
  const target = expectedReporterEmail.trim().toLowerCase();
  if (!isValidEmail(target)) {
    return {
      valid: false,
      error: 'Valid reporter email is required.',
    };
  }

  const parser = new DOMParser();
  const doc = parser.parseFromString(renderedHtml, 'text/html');
  const anchors = Array.from(doc.querySelectorAll('a'));

  for (const anchor of anchors) {
    const id = anchor.getAttribute('id') ?? '';
    const href = (anchor.getAttribute('href') ?? '').trim();
    const text = (anchor.textContent ?? '').trim();
    const isMentionAnchor = id.startsWith('OWAAM') || text.startsWith('@');

    if (isMentionAnchor) {
      if (!href.toLowerCase().startsWith('mailto:')) {
        return {
          valid: false,
          error: `Mention "${text}" is missing mailto binding.`,
        };
      }
      const boundAddress = href.slice('mailto:'.length).split('?')[0].trim().toLowerCase();
      if (boundAddress !== target) {
        return {
          valid: false,
          error: `Mention points to "${boundAddress}" instead of "${target}".`,
        };
      }
    }
  }

  for (const item of mentions) {
    if (item.mentioned.address.trim().toLowerCase() !== target) {
      return {
        valid: false,
        error: `Mention metadata "${item.mentioned.address}" does not match "${target}".`,
      };
    }
  }

  return { valid: true, error: null };
}
