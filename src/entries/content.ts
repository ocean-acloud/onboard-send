import type { JiraScrapedInfo } from '../lib/types';

const EMAIL_IN_TEXT = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/;

function detectTicketFromUrlAndDom(): string {
  const url = window.location.href;
  const patterns = [
    /\/browse\/([A-Z][A-Z0-9_]*-\d+)/i,
    /[?&]selectedIssue=([A-Z][A-Z0-9_]*-\d+)/i,
    /\/queues\/[^/]+\/[^/]+\/([A-Z][A-Z0-9_]*-\d+)/i,
    /\/issues\/([A-Z][A-Z0-9_]*-\d+)/i,
  ];

  for (const regex of patterns) {
    const match = url.match(regex);
    if (match?.[1]) {
      return match[1].toUpperCase();
    }
  }

  // Fallback to Jira Cloud breadcrumb DOM
  const breadcrumbSelectors = [
    '[data-testid="issue.views.issue-base.foundation.breadcrumbs.current-issue.item"]',
    '[data-testid*="breadcrumb-current-issue"]',
    'a[data-testid*="current-issue"]',
  ];
  for (const sel of breadcrumbSelectors) {
    const el = document.querySelector(sel);
    const text = el?.textContent?.trim() ?? '';
    const keyMatch = text.match(/\b([A-Z][A-Z0-9_]*-\d+)\b/);
    if (keyMatch?.[1]) return keyMatch[1].toUpperCase();
  }

  const titleMatch = document.title.match(/\[?([A-Z][A-Z0-9_]*-\d+)\]?/);
  if (titleMatch?.[1]) return titleMatch[1].toUpperCase();

  return '';
}

function scrapeReporterFromDom(): {
  reporterName: string;
  reporterEmail: string;
  summary: string;
} {
  const summaryEl =
    document.querySelector('[data-testid="issue.views.issue-base.foundation.summary.heading"]') ??
    document.querySelector('h1');
  const summary = summaryEl?.textContent?.trim() ?? '';

  const reporterContainers = [
    document.querySelector('[data-testid="issue.views.field.user.reporter"]'),
    document.querySelector('[data-testid*="field.user.reporter"]'),
    document.querySelector('[data-field-id="reporter"]'),
  ].filter(Boolean) as Element[];

  let reporterName = '';
  let reporterEmail = '';

  for (const container of reporterContainers) {
    const mailto = container.querySelector('a[href^="mailto:"]');
    if (mailto) {
      const href = mailto.getAttribute('href') ?? '';
      reporterEmail = href.replace(/^mailto:/i, '').split('?')[0].trim();
    }

    const rawText = (container.textContent ?? '')
      .replace(/^Reporter\s*/i, '')
      .trim();

    if (!reporterEmail) {
      const match = rawText.match(EMAIL_IN_TEXT);
      if (match?.[0]) reporterEmail = match[0].trim();
    }

    if (rawText) {
      reporterName = rawText.replace(EMAIL_IN_TEXT, '').replace(/[<>()]/g, '').trim();
    }

    if (reporterName || reporterEmail) break;
  }

  // Also check any open Jira profile hovercard in portal
  if (!reporterEmail) {
    const portalMailto = document.querySelector(
      '[data-testid*="profilecard"] a[href^="mailto:"], [role="dialog"] a[href^="mailto:"]'
    );
    if (portalMailto) {
      const href = portalMailto.getAttribute('href') ?? '';
      reporterEmail = href.replace(/^mailto:/i, '').split('?')[0].trim();
    }
  }

  return { reporterName, reporterEmail, summary };
}

async function scrapeJiraIssue(): Promise<JiraScrapedInfo> {
  const ticket = detectTicketFromUrlAndDom();
  const domData = scrapeReporterFromDom();

  let summary = domData.summary;
  let reporterName = domData.reporterName;
  let reporterEmail = domData.reporterEmail;
  let reporterAccountId = '';
  let emailSource: JiraScrapedInfo['emailSource'] = reporterEmail ? 'dom' : 'missing';

  // Same-origin Jira Cloud session request (uses existing browser cookie, no API token needed)
  if (ticket && window.location.hostname.endsWith('.atlassian.net')) {
    try {
      const issueRes = await fetch(
        `/rest/api/3/issue/${encodeURIComponent(ticket)}?fields=summary,reporter`,
        {
          method: 'GET',
          credentials: 'same-origin',
          headers: { Accept: 'application/json' },
        }
      );
      if (issueRes.ok) {
        const data = (await issueRes.json()) as {
          fields?: {
            summary?: string;
            reporter?: {
              accountId?: string;
              displayName?: string;
              emailAddress?: string;
            };
          };
        };
        if (data.fields?.summary) {
          summary = data.fields.summary;
        }
        const rep = data.fields?.reporter;
        if (rep) {
          if (rep.displayName) reporterName = rep.displayName;
          if (rep.accountId) reporterAccountId = rep.accountId;
          if (rep.emailAddress) {
            reporterEmail = rep.emailAddress.trim();
            emailSource = 'jira_session';
          }
        }
      }

      // Secondary lookup on /rest/api/3/user if accountId exists and email wasn't inline
      if (!reporterEmail && reporterAccountId) {
        const userRes = await fetch(
          `/rest/api/3/user?accountId=${encodeURIComponent(reporterAccountId)}`,
          {
            method: 'GET',
            credentials: 'same-origin',
            headers: { Accept: 'application/json' },
          }
        );
        if (userRes.ok) {
          const userJson = (await userRes.json()) as {
            emailAddress?: string;
            displayName?: string;
          };
          if (userJson.displayName && !reporterName) {
            reporterName = userJson.displayName;
          }
          if (userJson.emailAddress) {
            reporterEmail = userJson.emailAddress.trim();
            emailSource = 'jira_session';
          }
        }
      }
    } catch {
      // Same-origin lookup blocked or offline; gracefully retain DOM values
    }
  }

  return {
    ticket,
    summary,
    reporterName,
    reporterEmail,
    reporterAccountId,
    sourceUrl: window.location.href,
    emailSource,
  };
}

const winGuard = window as unknown as { __onboardSendContentReady?: boolean };
if (!winGuard.__onboardSendContentReady) {
  winGuard.__onboardSendContentReady = true;
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === 'SCRAPE_JIRA_TAB') {
      scrapeJiraIssue()
        .then((info) => sendResponse({ ok: true, data: info }))
        .catch((err: unknown) =>
          sendResponse({
            ok: false,
            error: err instanceof Error ? err.message : 'Failed to inspect Jira tab.',
          })
        );
      return true; // keep message channel open for async response
    }
    return false;
  });
}
