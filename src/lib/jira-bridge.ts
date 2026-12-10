import type { AppSettings, JiraScrapedInfo } from './types';

export async function scrapeActiveJiraTab(
  reporterCache: AppSettings['reporterCache']
): Promise<JiraScrapedInfo> {
  if (typeof chrome === 'undefined' || !chrome.tabs?.query) {
    throw new Error('Browser extension tabs API is only available when loaded in Chrome or Edge.');
  }

  const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
  const activeTab = tabs[0];
  if (!activeTab?.id) {
    throw new Error('No active browser tab found.');
  }

  const url = activeTab.url ?? '';
  if (!url.includes('.atlassian.net')) {
    throw new Error('Active tab is not a Jira Cloud (*.atlassian.net) page.');
  }

  let response: { ok: boolean; data?: JiraScrapedInfo; error?: string } | undefined;

  try {
    response = await chrome.tabs.sendMessage(activeTab.id, { type: 'SCRAPE_JIRA_TAB' });
  } catch {
    // Content script not injected yet (e.g. tab opened before extension reload) -> inject once
    if (chrome.scripting?.executeScript) {
      await chrome.scripting.executeScript({
        target: { tabId: activeTab.id },
        files: ['content.js'],
      });
      response = await chrome.tabs.sendMessage(activeTab.id, { type: 'SCRAPE_JIRA_TAB' });
    }
  }

  if (!response?.ok || !response.data) {
    throw new Error(response?.error ?? 'Could not read ticket fields from Jira Cloud tab.');
  }

  const info = { ...response.data };

  // Check local verified cache if Jira Cloud privacy hid the reporter email
  if (!info.reporterEmail) {
    const byId = info.reporterAccountId ? reporterCache[info.reporterAccountId] : undefined;
    const byName = info.reporterName
      ? reporterCache[`name:${info.reporterName.toLowerCase()}`]
      : undefined;
    const cachedEmail = byId || byName;
    if (cachedEmail) {
      info.reporterEmail = cachedEmail;
      info.emailSource = 'cache';
    }
  }

  return info;
}
