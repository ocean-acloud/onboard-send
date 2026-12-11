export type ThemeMode = 'system' | 'light' | 'dark';

export type ZipEncryptionMode = 'zipcrypto' | 'aes256';

export interface EmailTemplate {
  id: string;
  name: string;
  subject: string;
  bodyHtml: string;
  updatedAt: number;
}

export interface TeamsTemplate {
  id: string;
  name: string;
  bodyText: string;
  updatedAt: number;
}

export interface AppSettings {
  webhookUrl: string;
  theme: ThemeMode;
  zipEncryption: ZipEncryptionMode;
  threadIndexWaitSeconds: number;
  mentionDisplayMode: 'name_and_email' | 'name_only' | 'email_only';
  teamsEnabled: boolean;
  email1Template: EmailTemplate;
  email2Template: EmailTemplate;
  teamsTemplate: TeamsTemplate;
  reporterCache: Record<string, string>; // Jira accountId or displayName -> verified email
}

export interface JiraScrapedInfo {
  ticket: string;
  summary: string;
  reporterName: string;
  reporterEmail: string;
  reporterAccountId: string;
  sourceUrl: string;
  emailSource: 'jira_session' | 'dom' | 'cache' | 'missing';
}

export interface BuiltZipArtifact {
  ticket: string;
  fileName: string;
  txtFileName: string;
  txtContent: string;
  base64: string;
  bytes: Uint8Array;
  sizeBytes: number;
  fingerprint: string;
  savedToDesktop: boolean;
  desktopPathLabel: string;
  builtAt: number;
  encryption: ZipEncryptionMode;
}

export interface OnboardingDraft {
  ticket: string;
  reporterName: string;
  reporterEmail: string;
  reporterAccountId: string;
  userEmail: string;
  tempPassword: string;
  zipPassword: string;
}

export interface GraphMentionItem {
  id: number;
  mentionText: string;
  mentioned: {
    name: string;
    address: string;
  };
}

export interface FlowEmail1Payload {
  action: 'send_email_1';
  correlationId: string;
  ticket: string;
  reporterEmail: string;
  reporterName: string;
  subject: string;
  htmlBody: string;
  hasMention: boolean;
  mentionText: string;
  mentions: GraphMentionItem[];
  zipFileName: string;
  zipBase64: string;
}

export interface FlowEmail2Payload {
  action: 'send_email_2';
  correlationId: string;
  ticket: string;
  reporterEmail: string;
  reporterName: string;
  subject: string;
  htmlBody: string;
  hasMention: boolean;
  mentionText: string;
  mentions: GraphMentionItem[];
}

export type FlowPayload = FlowEmail1Payload | FlowEmail2Payload;
