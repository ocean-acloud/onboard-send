import { isValidEmail } from './utils';

export function createTeamsChatDraftUrl(reporterEmail: string, message: string): string {
  const email = reporterEmail.trim().toLowerCase();
  if (!isValidEmail(email)) {
    throw new Error('Enter a valid reporter email before opening Teams.');
  }
  if (!message.trim()) {
    throw new Error('Teams message cannot be empty.');
  }

  const query = new URLSearchParams({
    users: email,
    message,
  });
  return `msteams://teams.microsoft.com/l/chat/0/0?${query.toString()}`;
}

export async function openTeamsChatDraft(reporterEmail: string, message: string): Promise<void> {
  const url = createTeamsChatDraftUrl(reporterEmail, message);

  if (typeof chrome !== 'undefined' && chrome.tabs?.create) {
    await chrome.tabs.create({ url });
    return;
  }

  const teamsTab = window.open(url, '_blank');
  if (!teamsTab) {
    throw new Error('Your browser blocked the Teams tab. Allow pop-ups and try again.');
  }
  teamsTab.opener = null;
}
