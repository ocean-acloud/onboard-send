import * as React from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  FileArchive,
  Mail,
  MessageCircle,
  Reply,
  RotateCcw,
  Settings2,
} from 'lucide-react';
import { CredentialsInspector } from '@/components/CredentialsInspector';
import { BlockingFrame } from '@/components/ui/blocking-frame';
import { Toaster, toast } from '@/components/ui/toast';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/input';
import {
  ensureDesktopReadWrite,
  getStoredDesktopHandle,
  pickDesktopDirectory,
  triggerBrowserDownloadFallback,
  writeAndReplaceDesktopZip,
} from '@/lib/desktop-fs';
import { dispatchToPowerAutomate, validateWebhookUrl } from '@/lib/flow-client';
import { scrapeActiveJiraTab } from '@/lib/jira-bridge';
import { openTeamsChatDraft } from '@/lib/teams-chat';
import {
  DEFAULT_SETTINGS,
  loadSettings,
  openTemplatesWebInterface,
  saveSettings,
  subscribeSettings,
} from '@/lib/storage';
import {
  renderEmailTemplate,
  renderTeamsTemplate,
} from '@/lib/template-engine';
import { useAutoTheme } from '@/lib/theme';
import type { AppSettings, BuiltZipArtifact, OnboardingDraft } from '@/lib/types';
import {
  cn,
  computeZipFingerprint,
  formatBytes,
  generatePassword,
  isValidEmail,
  normalizeTicket,
} from '@/lib/utils';
import { createEncryptedOnboardingZip } from '@/lib/zip-engine';

type WorkflowStep = 1 | 2 | 3 | 4 | 5;

const STEP_META: { step: WorkflowStep; label: string }[] = [
  { step: 1, label: '1. Details' },
  { step: 2, label: '2. ZIP' },
  { step: 3, label: '3. Email 1' },
  { step: 4, label: '4. Reply' },
  { step: 5, label: '5. Teams' },
];

export function SidePanelApp() {
  const [settings, setSettings] = React.useState<AppSettings>(DEFAULT_SETTINGS);
  const [step, setStep] = React.useState<WorkflowStep>(1);
  const [draft, setDraft] = React.useState<OnboardingDraft>(() => ({
    ticket: '',
    reporterName: '',
    reporterEmail: '',
    reporterAccountId: '',
    userEmail: '',
    tempPassword: '',
    zipPassword: generatePassword(16),
  }));

  const [builtZip, setBuiltZip] = React.useState<BuiltZipArtifact | null>(null);
  const [zipLocationName, setZipLocationName] = React.useState<string | null>(null);
  const [customSubject, setCustomSubject] = React.useState<string | null>(null);

  const [sentEmail1State, setSentEmail1State] = React.useState<{
    correlationId: string;
    subject: string;
    reporterEmail: string;
    zipFingerprint: string;
  } | null>(null);
  const [email2Sent, setEmail2Sent] = React.useState(false);
  const [teamsChatOpened, setTeamsChatOpened] = React.useState(false);

  const [busyStatus, setBusyStatus] = React.useState<string | null>(null);
  const setNotice = React.useCallback(
    (n: { kind: 'info' | 'error' | 'success'; message: string } | null) => {
      if (n) toast[n.kind](n.message);
    },
    []
  );

  useAutoTheme(settings.theme);

  const runBlocking = React.useCallback(
    async (label: string, fn: () => Promise<void>) => {
      setBusyStatus(label);
      setNotice(null);
      await new Promise((r) => setTimeout(r, 25));
      try {
        await fn();
      } catch (err: unknown) {
        setNotice({
          kind: 'error',
          message: err instanceof Error ? err.message : 'Operation failed.',
        });
      } finally {
        setBusyStatus(null);
      }
    },
    []
  );

  React.useEffect(() => {
    let mounted = true;
    (async () => {
      const loaded = await loadSettings();
      if (!mounted) return;
      setSettings(loaded);

      const handle = await getStoredDesktopHandle();
      if (mounted && handle) {
        setZipLocationName(handle.name);
      }

      try {
        const jira = await scrapeActiveJiraTab(loaded.reporterCache);
        if (mounted && (jira.ticket || jira.reporterEmail)) {
          setDraft((prev) => ({
            ...prev,
            ticket: jira.ticket || prev.ticket,
            reporterName: jira.reporterName || prev.reporterName,
            reporterEmail: jira.reporterEmail || prev.reporterEmail,
            reporterAccountId: jira.reporterAccountId || prev.reporterAccountId,
          }));
        }
      } catch {
        // Ignore on startup if active tab is not Jira
      }
    })();

    const unsub = subscribeSettings((next) => {
      if (mounted) setSettings(next);
    });

    return () => {
      mounted = false;
      unsub();
    };
  }, []);

  const currentFingerprint = computeZipFingerprint(draft, settings.zipEncryption);
  const isZipStale = Boolean(builtZip && builtZip.fingerprint !== currentFingerprint);

  const updateDraft = (patch: Partial<OnboardingDraft>) => {
    setDraft((prev) => {
      const emailChanged =
        typeof patch.reporterEmail === 'string' &&
        prev.reporterEmail.trim().toLowerCase() !== patch.reporterEmail.trim().toLowerCase();
      const shouldClearName = emailChanged && Boolean(prev.reporterEmail.trim());
      return {
        ...prev,
        ...patch,
        ...(shouldClearName && !('reporterName' in patch) ? { reporterName: '' } : {}),
      };
    });
  };

  const persistReporterMappingIfValid = async (currentDraft: OnboardingDraft) => {
    const email = currentDraft.reporterEmail.trim().toLowerCase();
    if (!isValidEmail(email) || !currentDraft.reporterAccountId) return;

    const nextSettings: AppSettings = {
      ...settings,
      reporterCache: {
        ...settings.reporterCache,
        [currentDraft.reporterAccountId]: email,
      },
    };
    setSettings(nextSettings);
    await saveSettings(nextSettings);
  };

  const handleSyncJira = () =>
    runBlocking('Syncing Jira ticket...', async () => {
      const info = await scrapeActiveJiraTab(settings.reporterCache);
      setDraft((prev) => ({
        ...prev,
        ticket: info.ticket || prev.ticket,
        reporterName: info.reporterName || prev.reporterName,
        reporterEmail: info.reporterEmail || prev.reporterEmail,
        reporterAccountId: info.reporterAccountId || prev.reporterAccountId,
      }));

      if (!info.ticket) {
        setNotice({
          kind: 'error',
          message: 'No Jira issue key found on active tab.',
        });
      } else if (!info.reporterEmail) {
        setNotice({
          kind: 'info',
          message: `Synced ${info.ticket}. Reporter email is hidden by Jira privacy — enter it once.`,
        });
      } else {
        setNotice({ kind: 'success', message: `Synced ${info.ticket} and reporter email.` });
      }
    });

  const handleSelectZipLocation = () =>
    runBlocking('Selecting ZIP location...', async () => {
      const handle = await pickDesktopDirectory();
      setZipLocationName(handle.name);
      setNotice({ kind: 'success', message: `ZIP location set to ${handle.name}.` });
    });

  const handleBuildOrReplaceZip = (advanceToStep2 = false) =>
    runBlocking(
      builtZip
        ? `Replacing ${normalizeTicket(draft.ticket) || 'archive'}.zip...`
        : `Creating ${normalizeTicket(draft.ticket) || 'archive'}.zip...`,
      async () => {
        const cleanTicket = normalizeTicket(draft.ticket);
        if (!cleanTicket) throw new Error('Enter the Jira ticket number.');
        if (!isValidEmail(draft.userEmail)) throw new Error('Enter a valid user email.');
        if (!draft.tempPassword) throw new Error('Enter the temporary password.');
        if (!draft.zipPassword) throw new Error('Enter a ZIP password.');

        const archive = await createEncryptedOnboardingZip(draft, settings.zipEncryption);

        let savedToDesktop = false;
        let desktopPathLabel = archive.fileName;
        let replacedExisting = false;

        try {
          const dirHandle = await ensureDesktopReadWrite();
          setZipLocationName(dirHandle.name);
          const writeRes = await writeAndReplaceDesktopZip({
            handle: dirHandle,
            fileName: archive.fileName,
            bytes: archive.bytes,
            previousFileName: builtZip?.fileName ?? null,
          });
          savedToDesktop = true;
          desktopPathLabel = writeRes.pathLabel;
          replacedExisting = writeRes.replacedOldFile;
        } catch {
          triggerBrowserDownloadFallback(archive.fileName, archive.bytes);
          desktopPathLabel = `Downloads\\${archive.fileName}`;
        }

        setBuiltZip({
          ...archive,
          savedToDesktop,
          desktopPathLabel,
        });

        if (savedToDesktop) {
          setNotice({
            kind: 'success',
            message: replacedExisting
              ? `Replaced ${desktopPathLabel}.`
              : `Created ${desktopPathLabel}.`,
          });
        } else {
          setNotice({
            kind: 'info',
            message: `Could not write to the ZIP location. Downloaded ${archive.fileName} instead.`,
          });
        }

        if (advanceToStep2 && step === 1) {
          setStep(2);
        }
      }
    );

  const renderedEmail1 = React.useMemo(
    () =>
      renderEmailTemplate({
        template: settings.email1Template,
        draft,
      }),
    [settings.email1Template, draft]
  );

  const effectiveSubject = (customSubject !== null ? customSubject : renderedEmail1.subject).trim();

  const renderedEmail2 = React.useMemo(
    () =>
      renderEmailTemplate({
        template: settings.email2Template,
        draft,
      }),
    [settings.email2Template, draft]
  );

  const renderedTeamsMessage = React.useMemo(
    () =>
      renderTeamsTemplate({
        bodyText: settings.teamsTemplate.bodyText,
        draft,
      }),
    [settings.teamsTemplate.bodyText, draft]
  );

  const handleSendEmail1 = () =>
    runBlocking('Sending Email 1 with encrypted ZIP...', async () => {
      if (!builtZip) throw new Error('Create the ZIP archive first.');
      if (isZipStale) throw new Error('Click "Replace ZIP" first so the archive matches current values.');
      if (!isValidEmail(draft.reporterEmail)) throw new Error('Enter a valid reporter email.');
      if (!effectiveSubject) throw new Error('Subject cannot be empty.');
      if (!renderedEmail1.safetyValid) {
        throw new Error(renderedEmail1.safetyError || 'Invalid recipient mention.');
      }
      const webhookErr = validateWebhookUrl(settings.webhookUrl);
      if (webhookErr) {
        throw new Error('Flow webhook URL is not set. Open Templates & Settings to configure it.');
      }

      await persistReporterMappingIfValid(draft);

      const correlationId = `ONB-${builtZip.ticket}-${Date.now()}`;
      const exactReporter = draft.reporterEmail.trim().toLowerCase();

      await dispatchToPowerAutomate(settings.webhookUrl, {
        action: 'send_email_1',
        correlationId,
        ticket: builtZip.ticket,
        reporterEmail: exactReporter,
        reporterName: draft.reporterName.trim() || exactReporter,
        subject: effectiveSubject,
        htmlBody: renderedEmail1.htmlBody,
        hasMention: renderedEmail1.hasMention,
        mentionText: renderedEmail1.mentionText,
        mentions: renderedEmail1.mentions,
        zipFileName: builtZip.fileName,
        zipBase64: builtZip.base64,
      });

      const waitSec = Math.max(2, Math.min(20, settings.threadIndexWaitSeconds || 5));
      for (let remaining = waitSec; remaining > 0; remaining--) {
        setBusyStatus(`Indexing Email 1 thread (${remaining}s)...`);
        await new Promise((r) => setTimeout(r, 1000));
      }

      setSentEmail1State({
        correlationId,
        subject: effectiveSubject,
        reporterEmail: exactReporter,
        zipFingerprint: builtZip.fingerprint,
      });
      setEmail2Sent(false);
      setTeamsChatOpened(false);
      setStep(4);
      setNotice({ kind: 'success', message: `Email 1 sent to ${exactReporter}.` });
    });

  const handleSendEmail2 = () =>
    runBlocking('Sending password reply on same thread...', async () => {
      if (!sentEmail1State) throw new Error('Send Email 1 first.');
      if (!builtZip || isZipStale || sentEmail1State.zipFingerprint !== builtZip.fingerprint) {
        throw new Error('ZIP changed since Email 1. Replace ZIP and resend Email 1 first.');
      }
      if (!renderedEmail2.safetyValid) {
        throw new Error(renderedEmail2.safetyError || 'Invalid recipient mention.');
      }

      const exactReporter = draft.reporterEmail.trim().toLowerCase();
      if (exactReporter !== sentEmail1State.reporterEmail) {
        throw new Error('Reporter email changed. Resend Email 1 to start a thread with the new recipient.');
      }

      await dispatchToPowerAutomate(
        settings.webhookUrl,
        {
          action: 'send_email_2',
          correlationId: sentEmail1State.correlationId,
          ticket: builtZip.ticket,
          reporterEmail: exactReporter,
          reporterName: draft.reporterName.trim() || exactReporter,
          subject: sentEmail1State.subject,
          htmlBody: renderedEmail2.htmlBody,
          hasMention: renderedEmail2.hasMention,
          mentionText: renderedEmail2.mentionText,
          mentions: renderedEmail2.mentions,
        },
        1200
      );

      setEmail2Sent(true);
      if (settings.teamsEnabled) {
        setTeamsChatOpened(false);
        setStep(5);
        try {
          await openTeamsChatDraft(draft.reporterEmail, renderedTeamsMessage);
          setTeamsChatOpened(true);
          setNotice({
            kind: 'success',
            message: 'Password reply sent. Teams chat draft opened; apply formatting in Teams and send it there.',
          });
        } catch (error: unknown) {
          const reason = error instanceof Error ? error.message : 'Teams could not be opened.';
          setNotice({
            kind: 'error',
            message: `Password reply sent, but the Teams chat draft could not be opened: ${reason}`,
          });
        }
      } else {
        setNotice({ kind: 'success', message: 'Password reply sent on the same thread.' });
      }
    });

  const handleOpenTeamsChat = () =>
    runBlocking('Opening Teams chat draft...', async () => {
      if (!email2Sent) throw new Error('Send the password reply before opening the Teams chat.');
      await openTeamsChatDraft(draft.reporterEmail, renderedTeamsMessage);
      setTeamsChatOpened(true);
      setNotice({
        kind: 'success',
        message: 'Teams chat draft opened. Apply formatting in Teams, then send the message.',
      });
    });

  const handleCopyTeamsMessage = () =>
    runBlocking('Copying Teams message...', async () => {
      await navigator.clipboard.writeText(renderedTeamsMessage);
      setNotice({
        kind: 'success',
        message: 'Teams message copied. Paste it into the chat composer.',
      });
    });

  const handleReset = () =>
    runBlocking('Resetting...', async () => {
      setDraft({
        ticket: '',
        reporterName: '',
        reporterEmail: '',
        reporterAccountId: '',
        userEmail: '',
        tempPassword: '',
        zipPassword: generatePassword(16),
      });
      setBuiltZip(null);
      setCustomSubject(null);
      setSentEmail1State(null);
      setEmail2Sent(false);
      setTeamsChatOpened(false);
      setStep(1);
      setNotice({ kind: 'info', message: 'Ready for a new ticket.' });
    });

  return (
    <>
    <BlockingFrame locked={Boolean(busyStatus)} statusLabel={busyStatus}>
      <div className="mx-auto flex min-h-screen max-w-2xl flex-col bg-background text-foreground">
        {/* Minimal Header */}
        <header className="sticky top-0 z-20 border-b border-border bg-background/95 backdrop-blur px-4 py-3.5 sm:px-6 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h1 className="text-sm font-semibold tracking-tight">Onboard Send</h1>
            <div className="flex items-center gap-1.5">
              <Button
                variant="outline"
                size="sm"
                onClick={() => openTemplatesWebInterface()}
              >
                <Settings2 className="h-3.5 w-3.5" />
                <span>Templates</span>
              </Button>
              <Button variant="ghost" size="icon" className="h-8 w-8" onClick={handleReset} title="Reset">
                <RotateCcw className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>

          {/* Stepper */}
          <nav
            className={cn(
              'grid gap-1.5',
              settings.teamsEnabled ? 'grid-cols-5' : 'grid-cols-4'
            )}
            aria-label="Steps"
          >
            {STEP_META.filter((item) => settings.teamsEnabled || item.step !== 5).map((item) => {
              const active = step === item.step;
              const completed =
                (item.step === 1 && Boolean(builtZip)) ||
                (item.step === 2 && Boolean(builtZip) && step > 2) ||
                (item.step === 3 && Boolean(sentEmail1State)) ||
                (item.step === 4 && email2Sent) ||
                (item.step === 5 && teamsChatOpened);

              return (
                <button
                  key={item.step}
                  type="button"
                  onClick={() => setStep(item.step)}
                  className={cn(
                    'flex items-center justify-center gap-1 rounded-md border px-2 py-1.5 text-xs font-medium transition-colors min-w-0',
                    active
                      ? 'border-foreground bg-foreground text-background'
                      : completed
                      ? 'border-border bg-secondary text-foreground'
                      : 'border-border bg-background text-muted-foreground hover:text-foreground'
                  )}
                >
                  {completed && !active && <Check className="h-3 w-3 shrink-0" />}
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </header>

        {/* Main Content with Generous Spacing */}
        <main className="flex-1 space-y-5 p-4 sm:p-6">
          {/* Always-Editable Credentials Card */}
          <CredentialsInspector
            draft={draft}
            onChange={updateDraft}
            onSyncJira={handleSyncJira}
            builtZip={builtZip}
            isZipStale={isZipStale}
            onRebuildAndReplaceZip={() => handleBuildOrReplaceZip(false)}
            zipLocationName={zipLocationName}
            onSelectZipLocation={handleSelectZipLocation}
          />

          {/* Step 1 */}
          {step === 1 && (
            <div className="flex justify-end">
              <Button onClick={() => handleBuildOrReplaceZip(true)} className="w-full sm:w-auto">
                <FileArchive className="h-4 w-4" />
                <span>{builtZip ? 'Replace ZIP & Continue' : 'Create Encrypted ZIP'}</span>
              </Button>
            </div>
          )}

          {/* Step 2 */}
          {step === 2 && (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle>Confirm Archive</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {builtZip ? (
                  <div className="rounded-lg border border-border px-4 py-3 text-xs space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-muted-foreground">Saved File</span>
                      <span className="font-mono font-medium truncate">
                        {builtZip.desktopPathLabel} ({formatBytes(builtZip.sizeBytes)})
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-muted-foreground">ZIP Password</span>
                      <span className="font-mono">{draft.zipPassword}</span>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">No ZIP created yet.</p>
                )}

                <div className="flex flex-col-reverse sm:flex-row justify-between gap-2.5">
                  <Button variant="outline" onClick={() => setStep(1)}>
                    <ArrowLeft className="h-4 w-4" />
                    <span>Back</span>
                  </Button>
                  <Button
                    onClick={() => setStep(3)}
                    disabled={!builtZip || isZipStale}
                  >
                    <span>Review Email 1</span>
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Step 3: Email 1 Preview & Send */}
          {step === 3 && (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle>Email 1 Preview</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="rounded-lg border border-border px-4 py-3 text-xs space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">To</span>
                    <span className="font-mono font-medium">
                      {draft.reporterEmail.trim().toLowerCase() || '—'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">Attachment</span>
                    <span className="font-mono">
                      {builtZip ? builtZip.fileName : 'Missing'}
                    </span>
                  </div>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="email1-subject">Subject</Label>
                  <Input
                    id="email1-subject"
                    value={effectiveSubject}
                    onChange={(e) => setCustomSubject(e.target.value)}
                  />
                </div>

                <div className="space-y-2">
                  <Label>Message Preview</Label>
                  <div
                    className="email-preview-surface rounded-lg border border-border bg-background p-4 text-sm leading-relaxed overflow-x-auto"
                    dangerouslySetInnerHTML={{ __html: renderedEmail1.htmlBody }}
                  />
                </div>

                <div className="flex flex-col-reverse sm:flex-row justify-between gap-2.5 pt-1">
                  <Button variant="outline" onClick={() => setStep(2)}>
                    <ArrowLeft className="h-4 w-4" />
                    <span>Back</span>
                  </Button>
                  <Button
                    onClick={handleSendEmail1}
                    disabled={
                      !builtZip ||
                      isZipStale ||
                      !isValidEmail(draft.reporterEmail) ||
                      !renderedEmail1.safetyValid
                    }
                  >
                    <Mail className="h-4 w-4" />
                    <span>{sentEmail1State ? 'Resend Email 1' : 'Send Email 1'}</span>
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Step 4: Thread Reply Preview & Send */}
          {step === 4 && (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle>Thread Reply Preview</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {sentEmail1State ? (
                  <div className="rounded-lg border border-border px-4 py-3 text-xs space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-muted-foreground">To</span>
                      <span className="font-mono font-medium">
                        {sentEmail1State.reporterEmail}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-muted-foreground">Thread</span>
                      <span className="truncate font-medium">
                        Re: {sentEmail1State.subject}
                      </span>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">Send Email 1 first.</p>
                )}

                <div className="space-y-2">
                  <Label>Reply Preview</Label>
                  <div
                    className="email-preview-surface rounded-lg border border-border bg-background p-4 text-sm leading-relaxed overflow-x-auto"
                    dangerouslySetInnerHTML={{ __html: renderedEmail2.htmlBody }}
                  />
                </div>

                {email2Sent && (
                  <div className="flex items-center justify-between gap-3 rounded-lg border border-foreground bg-secondary/50 px-4 py-3 text-xs font-medium">
                    <span>Both emails sent on thread.</span>
                    <Button size="sm" onClick={handleReset}>
                      New Ticket
                    </Button>
                  </div>
                )}

                <div className="flex flex-col-reverse sm:flex-row justify-between gap-2.5 pt-1">
                  <Button variant="outline" onClick={() => setStep(3)}>
                    <ArrowLeft className="h-4 w-4" />
                    <span>Back</span>
                  </Button>
                  <Button
                    onClick={handleSendEmail2}
                    disabled={
                      !sentEmail1State ||
                      !builtZip ||
                      isZipStale ||
                      sentEmail1State.zipFingerprint !== builtZip.fingerprint ||
                      !renderedEmail2.safetyValid
                    }
                  >
                    <Reply className="h-4 w-4" />
                    <span>{email2Sent ? 'Resend Reply' : 'Send Password Reply'}</span>
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}
          {step === 5 && settings.teamsEnabled && (
            <Card>
              <CardHeader className="pb-3">
                <CardTitle>Teams Chat Draft</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="rounded-lg border border-border px-4 py-3 text-xs space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">To</span>
                    <span className="font-mono font-medium">
                      {draft.reporterEmail.trim().toLowerCase() || '—'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">Channel</span>
                    <span className="font-medium">Direct chat — addressed by email</span>
                  </div>
                </div>

                <div className="space-y-2">
                  <Label>Teams Message Preview</Label>
                  <div className="whitespace-pre-wrap rounded-lg border border-border bg-background p-4 text-sm leading-6">
                    {renderedTeamsMessage}
                  </div>
                </div>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  The chat draft link only fills plain text. To bold the reporter name and created
                  account email, select each in Teams and use the formatting toolbar or Ctrl+B,
                  then send. This is not an @mention and will not notify the reporter.
                </p>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  If a first-time external chat opens with an empty composer, copy the message here
                  and paste it into Teams.
                </p>

                {teamsChatOpened && (
                  <div className="flex items-center justify-between gap-3 rounded-lg border border-foreground bg-secondary/50 px-4 py-3 text-xs font-medium">
                    <span>Both emails sent. Teams draft opened; send it in Teams to finish.</span>
                    <Button size="sm" onClick={handleReset}>
                      New Ticket
                    </Button>
                  </div>
                )}

                <div className="flex flex-col-reverse sm:flex-row justify-between gap-2.5 pt-1">
                  <Button variant="outline" onClick={() => setStep(4)}>
                    <ArrowLeft className="h-4 w-4" />
                    <span>Back</span>
                  </Button>
                  <Button variant="outline" onClick={handleCopyTeamsMessage}>
                    <Copy className="h-4 w-4" />
                    <span>Copy Message</span>
                  </Button>
                  <Button
                    onClick={handleOpenTeamsChat}
                    disabled={
                      !sentEmail1State ||
                      !email2Sent ||
                      !isValidEmail(draft.reporterEmail) ||
                      draft.reporterEmail.trim().toLowerCase() !== sentEmail1State.reporterEmail
                    }
                  >
                    <MessageCircle className="h-4 w-4" />
                    <span>{teamsChatOpened ? 'Reopen Teams Chat' : 'Open Teams Chat'}</span>
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}
        </main>
      </div>
    </BlockingFrame>
    <Toaster />
    </>
  );
}
