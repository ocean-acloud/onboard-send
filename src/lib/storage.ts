import type { AppSettings, EmailTemplate, TeamsTemplate } from './types';

const STORAGE_KEY = 'onboard_send_settings_v2';
const LEGACY_KEY_V1 = 'onboard_send_settings_v1';

export const DEFAULT_EMAIL_1_TEMPLATE: EmailTemplate = {
  id: 'email-1-default',
  name: 'Email 1 — Credentials ZIP',
  subject: '{{ticket}} | Onboarding {{userEmail}}',
  bodyHtml: [
    '<p>Hi {{mentionRecipient}},</p>',
    '<p>The account for <strong>{{userEmail}}</strong> under ticket <strong>{{ticket}}</strong> is ready.</p>',
    '<p>Initial sign-in credentials are inside the attached encrypted file (<strong>{{zipFileName}}</strong>). The password to extract it will follow in a reply to this email.</p>',
  ].join('\n'),
  updatedAt: Date.now(),
};

export const DEFAULT_EMAIL_2_TEMPLATE: EmailTemplate = {
  id: 'email-2-default',
  name: 'Email 2 — Thread Reply (ZIP Password)',
  subject: '{{ticket}} | Onboarding {{userEmail}}',
  bodyHtml: [
    '<p>Hi {{mentionRecipient}},</p>',
    '<p>Password for <strong>{{zipFileName}}</strong>:</p>',
    '<p><code>{{zipPassword}}</code></p>',
  ].join('\n'),
  updatedAt: Date.now(),
};

export const DEFAULT_TEAMS_TEMPLATE: TeamsTemplate = {
  id: 'teams-default',
  name: 'Teams — Reporter Update',
  bodyText:
    'Hi {{reporterName}}!\n\nGood day. I’m reaching out from aCloud Support.\n\nI’d like to let you know that the credentials for the newly created account {{userEmail}} have been securely shared with you via email.\n\nPlease kindly check your email. Thank you.',
  updatedAt: Date.now(),
};

const LEGACY_DEFAULT_TEAMS_BODY =
  'Hi {{reporterName}},\n\nGood day. I’m reaching out from aCloud Support.\n\nI’d like to let you know that the credentials for the newly created account {{userEmail}} have been securely shared with you via email.\n\nPlease kindly check your email. Thank you.';
const PREVIOUS_DEFAULT_TEAMS_BODY =
  'Hi @{{reporterName}},\n\nGood day. I’m reaching out from aCloud Support.\n\nI’d like to let you know that the credentials for the newly created account {{userEmail}} have been securely shared with you via email.\n\nPlease kindly check your email. Thank you.';
const MARKDOWN_DEFAULT_TEAMS_BODY =
  'Hi *{{reporterName}}*!\n\nGood day. I’m reaching out from aCloud Support.\n\nI’d like to let you know that the credentials for the newly created account *{{userEmail}}* have been securely shared with you via email.\n\nPlease kindly check your email. Thank you.';

export const DEFAULT_SETTINGS: AppSettings = {
  webhookUrl: '',
  theme: 'system',
  zipEncryption: 'zipcrypto',
  threadIndexWaitSeconds: 5,
  mentionDisplayMode: 'email_only',
  teamsEnabled: true,
  email1Template: DEFAULT_EMAIL_1_TEMPLATE,
  email2Template: DEFAULT_EMAIL_2_TEMPLATE,
  teamsTemplate: DEFAULT_TEAMS_TEMPLATE,
  reporterCache: {},
};

function hasChromeStorage(): boolean {
  return typeof chrome !== 'undefined' && Boolean(chrome.storage?.local);
}

export async function loadSettings(): Promise<AppSettings> {
  if (hasChromeStorage()) {
    const res = await chrome.storage.local.get([STORAGE_KEY, LEGACY_KEY_V1]);
    const saved = res[STORAGE_KEY] as Partial<AppSettings> | undefined;
    if (saved) return mergeWithDefaults(saved);

    // Carry over webhookUrl & reporterCache from v1 while applying new clean v2 templates
    const legacy = res[LEGACY_KEY_V1] as Partial<AppSettings> | undefined;
    if (legacy) {
      const migrated = mergeWithDefaults({
        webhookUrl: legacy.webhookUrl,
        theme: legacy.theme,
        zipEncryption: legacy.zipEncryption,
        threadIndexWaitSeconds: legacy.threadIndexWaitSeconds,
        reporterCache: legacy.reporterCache,
      });
      await chrome.storage.local.set({ [STORAGE_KEY]: migrated });
      return migrated;
    }
    return DEFAULT_SETTINGS;
  }

  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return mergeWithDefaults(JSON.parse(raw) as Partial<AppSettings>);
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export async function saveSettings(next: AppSettings): Promise<void> {
  if (hasChromeStorage()) {
    await chrome.storage.local.set({ [STORAGE_KEY]: next });
    return;
  }
  localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  window.dispatchEvent(new CustomEvent('onboard-settings-updated', { detail: next }));
}

export function subscribeSettings(callback: (settings: AppSettings) => void): () => void {
  if (hasChromeStorage()) {
    const listener = (
      changes: { [key: string]: chrome.storage.StorageChange },
      areaName: string
    ) => {
      if (areaName === 'local' && changes[STORAGE_KEY]) {
        callback(mergeWithDefaults(changes[STORAGE_KEY].newValue as Partial<AppSettings>));
      }
    };
    chrome.storage.onChanged.addListener(listener);
    return () => chrome.storage.onChanged.removeListener(listener);
  }

  const domListener = (event: Event) => {
    const custom = event as CustomEvent<AppSettings>;
    if (custom.detail) callback(mergeWithDefaults(custom.detail));
  };
  const storageListener = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY && event.newValue) {
      try {
        callback(mergeWithDefaults(JSON.parse(event.newValue) as Partial<AppSettings>));
      } catch {
        // ignore invalid json
      }
    }
  };
  window.addEventListener('onboard-settings-updated', domListener);
  window.addEventListener('storage', storageListener);
  return () => {
    window.removeEventListener('onboard-settings-updated', domListener);
    window.removeEventListener('storage', storageListener);
  };
}

function mergeWithDefaults(saved?: Partial<AppSettings>): AppSettings {
  if (!saved) return DEFAULT_SETTINGS;
  const savedTeamsTemplate = saved.teamsTemplate;
  const isLegacyDefaultTeamsTemplate = [
    LEGACY_DEFAULT_TEAMS_BODY,
    PREVIOUS_DEFAULT_TEAMS_BODY,
    MARKDOWN_DEFAULT_TEAMS_BODY,
  ].includes(savedTeamsTemplate?.bodyText ?? '');
  const teamsTemplate = {
    ...DEFAULT_TEAMS_TEMPLATE,
    ...(savedTeamsTemplate ?? {}),
    bodyText: isLegacyDefaultTeamsTemplate
      ? DEFAULT_TEAMS_TEMPLATE.bodyText
      : savedTeamsTemplate?.bodyText ?? DEFAULT_TEAMS_TEMPLATE.bodyText,
    updatedAt: isLegacyDefaultTeamsTemplate
      ? DEFAULT_TEAMS_TEMPLATE.updatedAt
      : savedTeamsTemplate?.updatedAt ?? DEFAULT_TEAMS_TEMPLATE.updatedAt,
  };

  return {
    ...DEFAULT_SETTINGS,
    ...saved,
    mentionDisplayMode: 'email_only',
    email1Template: {
      ...DEFAULT_EMAIL_1_TEMPLATE,
      ...(saved.email1Template ?? {}),
    },
    email2Template: {
      ...DEFAULT_EMAIL_2_TEMPLATE,
      ...(saved.email2Template ?? {}),
    },
    teamsEnabled: saved.teamsEnabled ?? true,
    teamsTemplate,
    reporterCache: {
      ...(saved.reporterCache ?? {}),
    },
  };
}

export function openTemplatesWebInterface(hash = ''): void {
  const targetPath = `options.html${hash}`;
  if (typeof chrome !== 'undefined' && chrome.runtime?.getURL) {
    const url = chrome.runtime.getURL(targetPath);
    if (chrome.tabs?.create) {
      chrome.tabs.create({ url });
      return;
    }
    window.open(url, '_blank', 'noopener,noreferrer');
    return;
  }
  window.open(`/${targetPath}`, '_blank', 'noopener,noreferrer');
}
