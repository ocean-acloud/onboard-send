import * as React from 'react';
import { FlowSetupGuide } from '@/components/FlowSetupGuide';
import { HtmlTemplateEditor } from '@/components/HtmlTemplateEditor';
import { TeamsTemplateEditor } from '@/components/TeamsTemplateEditor';
import { BlockingFrame } from '@/components/ui/blocking-frame';
import { Toaster, toast } from '@/components/ui/toast';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/input';
import {
  DEFAULT_EMAIL_1_TEMPLATE,
  DEFAULT_EMAIL_2_TEMPLATE,
  DEFAULT_TEAMS_TEMPLATE,
  DEFAULT_SETTINGS,
  loadSettings,
  saveSettings,
  subscribeSettings,
} from '@/lib/storage';
import { useAutoTheme } from '@/lib/theme';
import type {
  AppSettings,
  EmailTemplate,
  TeamsTemplate,
  ThemeMode,
  ZipEncryptionMode,
} from '@/lib/types';
import { cn } from '@/lib/utils';

type TabKey = 'templates' | 'settings';

export function OptionsApp() {
  const [settings, setSettings] = React.useState<AppSettings>(DEFAULT_SETTINGS);
  const [activeTab, setActiveTab] = React.useState<TabKey>(() => {
    const hash = window.location.hash.replace('#', '');
    return hash === 'flow' || hash === 'settings' ? 'settings' : 'templates';
  });
  const [selectedSlot, setSelectedSlot] = React.useState<'email1' | 'email2' | 'teams'>('email1');
  const [busyStatus, setBusyStatus] = React.useState<string | null>(null);
  const setBanner = React.useCallback(
    (b: { isError?: boolean; text: string } | null) => {
      if (b) (b.isError ? toast.error : toast.success)(b.text);
    },
    []
  );

  useAutoTheme(settings.theme);

  React.useEffect(() => {
    let mounted = true;
    loadSettings().then((loaded) => {
      if (mounted) setSettings(loaded);
    });
    const unsub = subscribeSettings((next) => {
      if (mounted) setSettings(next);
    });
    return () => {
      mounted = false;
      unsub();
    };
  }, []);

  const runBlocking = React.useCallback(
    async (label: string, fn: () => Promise<void>) => {
      setBusyStatus(label);
      setBanner(null);
      await new Promise((r) => setTimeout(r, 25));
      try {
        await fn();
      } catch (err: unknown) {
        setBanner({
          isError: true,
          text: err instanceof Error ? err.message : 'Action failed.',
        });
      } finally {
        setBusyStatus(null);
      }
    },
    []
  );

  const persistPatch = (label: string, next: AppSettings, successMsg: string) =>
    runBlocking(label, async () => {
      await saveSettings(next);
      setSettings(next);
      setBanner({ text: successMsg });
    });

  const handleSaveTemplate = (updated: EmailTemplate) => {
    const next: AppSettings =
      selectedSlot === 'email1'
        ? { ...settings, email1Template: updated }
        : { ...settings, email2Template: updated };
    persistPatch('Saving template...', next, 'Template saved.');
  };

  const handleSaveTeamsTemplate = (updated: TeamsTemplate) => {
    persistPatch(
      'Saving Teams template...',
      { ...settings, teamsTemplate: updated },
      'Teams template saved.'
    );
  };

  const handleResetTemplate = () => {
    if (selectedSlot === 'teams') {
      const fallback = { ...DEFAULT_TEAMS_TEMPLATE, updatedAt: Date.now() };
      persistPatch(
        'Resetting Teams template...',
        { ...settings, teamsTemplate: fallback },
        'Restored default Teams template.'
      );
      return;
    }
    const fallback =
      selectedSlot === 'email1'
        ? { ...DEFAULT_EMAIL_1_TEMPLATE, updatedAt: Date.now() }
        : { ...DEFAULT_EMAIL_2_TEMPLATE, updatedAt: Date.now() };
    const next: AppSettings =
      selectedSlot === 'email1'
        ? { ...settings, email1Template: fallback }
        : { ...settings, email2Template: fallback };
    persistPatch('Resetting template...', next, 'Restored default template.');
  };

  return (
    <>
    <BlockingFrame locked={Boolean(busyStatus)} statusLabel={busyStatus}>
      <div className="min-h-screen bg-background text-foreground">
        {/* Minimal Header */}
        <header className="sticky top-0 z-20 border-b border-border bg-background/95 backdrop-blur">
          <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-5 py-4 sm:px-8">
            <h1 className="text-base font-semibold tracking-tight">Onboard Send</h1>

            <nav className="inline-flex rounded-lg border border-border bg-secondary/40 p-1">
              {(
                [
                  { id: 'templates', label: 'Templates' },
                  { id: 'settings', label: 'Settings' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(tab.id);
                    window.history.replaceState(null, '', `#${tab.id}`);
                  }}
                  className={cn(
                    'rounded-md px-4 py-1.5 text-xs font-medium transition-colors',
                    activeTab === tab.id
                      ? 'bg-foreground text-background'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </nav>
          </div>
        </header>

        {/* Main Content */}
        <main className="mx-auto max-w-5xl space-y-6 px-5 py-8 sm:px-8">
          {activeTab === 'templates' && (
            <div className="space-y-6">
              <div className="inline-flex rounded-lg border border-border bg-secondary/35 p-1">
                <button
                  type="button"
                  onClick={() => setSelectedSlot('email1')}
                  className={cn(
                    'rounded-md px-4 py-1.5 text-xs font-medium transition-colors',
                    selectedSlot === 'email1'
                      ? 'bg-foreground text-background'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  Email 1 — Credentials ZIP
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedSlot('email2')}
                  className={cn(
                    'rounded-md px-4 py-1.5 text-xs font-medium transition-colors',
                    selectedSlot === 'email2'
                      ? 'bg-foreground text-background'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  Email 2 — Password Reply
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedSlot('teams')}
                  className={cn(
                    'rounded-md px-4 py-1.5 text-xs font-medium transition-colors',
                    selectedSlot === 'teams'
                      ? 'bg-foreground text-background'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  Teams — Reporter Update
                </button>
              </div>

              {selectedSlot === 'teams' ? (
                <TeamsTemplateEditor
                  template={settings.teamsTemplate}
                  onSaveTemplate={handleSaveTeamsTemplate}
                  onResetDefault={handleResetTemplate}
                />
              ) : (
                <HtmlTemplateEditor
                  template={
                    selectedSlot === 'email1'
                      ? settings.email1Template
                      : settings.email2Template
                  }
                  email1Subject={settings.email1Template.subject}
                  isReplyTemplate={selectedSlot === 'email2'}
                  onSaveTemplate={handleSaveTemplate}
                  onResetDefault={handleResetTemplate}
                />
              )}
            </div>
          )}

          {activeTab === 'settings' && (
            <div className="space-y-6">
              <FlowSetupGuide
                webhookUrl={settings.webhookUrl}
                onSaveWebhookUrl={(url) =>
                  persistPatch(
                    'Saving webhook URL...',
                    { ...settings, webhookUrl: url },
                    'Saved webhook URL.'
                  )
                }
                runBlocking={runBlocking}
                onTestResult={(text, isError) => setBanner({ text, isError })}
              />

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <Card>
                  <CardHeader className="pb-4">
                    <CardTitle>Theme</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    <Label>Appearance</Label>
                    <div className="grid grid-cols-3 gap-2">
                      {(
                        [
                          { mode: 'system', label: 'Auto' },
                          { mode: 'light', label: 'Light' },
                          { mode: 'dark', label: 'Dark' },
                        ] as { mode: ThemeMode; label: string }[]
                      ).map((opt) => (
                        <button
                          key={opt.mode}
                          type="button"
                          onClick={() =>
                            persistPatch(
                              'Updating theme...',
                              { ...settings, theme: opt.mode },
                              `Theme set to ${opt.label}.`
                            )
                          }
                          className={cn(
                            'rounded-md border px-3 py-2 text-xs font-medium transition-colors',
                            settings.theme === opt.mode
                              ? 'border-foreground bg-foreground text-background'
                              : 'border-border bg-background hover:bg-accent'
                          )}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader className="pb-4">
                    <CardTitle>ZIP Encryption</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    <Label>Format</Label>
                    <div className="grid grid-cols-2 gap-2">
                      {(
                        [
                          { mode: 'zipcrypto', label: 'ZipCrypto (Windows)' },
                          { mode: 'aes256', label: 'AES-256 (7-Zip)' },
                        ] as { mode: ZipEncryptionMode; label: string }[]
                      ).map((opt) => (
                        <button
                          key={opt.mode}
                          type="button"
                          onClick={() =>
                            persistPatch(
                              'Updating encryption...',
                              { ...settings, zipEncryption: opt.mode },
                              `Encryption set to ${opt.label}.`
                            )
                          }
                          className={cn(
                            'rounded-md border px-3 py-2 text-xs font-medium transition-colors',
                            settings.zipEncryption === opt.mode
                              ? 'border-foreground bg-foreground text-background'
                              : 'border-border bg-background hover:bg-accent'
                          )}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader className="pb-4">
                    <CardTitle>Microsoft Teams</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <Label>Reporter message</Label>
                    <button
                      type="button"
                      onClick={() =>
                        persistPatch(
                          'Updating Teams handoff...',
                          { ...settings, teamsEnabled: !settings.teamsEnabled },
                          settings.teamsEnabled ? 'Teams handoff disabled.' : 'Teams handoff enabled.'
                        )
                      }
                      className={cn(
                        'flex w-full items-center justify-between rounded-md border px-3 py-2.5 text-xs font-medium transition-colors',
                        settings.teamsEnabled
                          ? 'border-foreground bg-foreground text-background'
                          : 'border-border bg-background hover:bg-accent'
                      )}
                    >
                      <span>{settings.teamsEnabled ? 'Enabled' : 'Disabled'}</span>
                      <span>{settings.teamsEnabled ? 'On' : 'Off'}</span>
                    </button>
                    <p className="text-xs text-muted-foreground leading-relaxed">
                      After the password reply, opens the Teams desktop app to a chat draft addressed to the Reporter Email with your template prefilled. Apply bold formatting in Teams before sending; the draft link cannot pre-format text or create an @mention.
                    </p>
                  </CardContent>
                </Card>
              </div>
            </div>
          )}
        </main>
      </div>
    </BlockingFrame>
    <Toaster />
    </>
  );
}
