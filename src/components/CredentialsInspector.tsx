import * as React from 'react';
import { Eye, EyeOff, FolderOpen, RefreshCw, RotateCw, Shuffle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/input';
import type { BuiltZipArtifact, OnboardingDraft } from '@/lib/types';
import {
  buildCredentialsTxtContent,
  generatePassword,
  normalizeTicket,
} from '@/lib/utils';

interface CredentialsInspectorProps {
  draft: OnboardingDraft;
  onChange: (patch: Partial<OnboardingDraft>) => void;
  onSyncJira: () => void;
  builtZip: BuiltZipArtifact | null;
  isZipStale: boolean;
  onRebuildAndReplaceZip: () => void;
  zipLocationName: string | null;
  onSelectZipLocation: () => void;
}

export function CredentialsInspector({
  draft,
  onChange,
  onSyncJira,
  builtZip,
  isZipStale,
  onRebuildAndReplaceZip,
  zipLocationName,
  onSelectZipLocation,
}: CredentialsInspectorProps) {
  const [showTempPass, setShowTempPass] = React.useState(true);
  const [showZipPass, setShowZipPass] = React.useState(true);

  const cleanTicket = normalizeTicket(draft.ticket);
  const txtPreview = buildCredentialsTxtContent(
    draft.userEmail || '<email>',
    draft.tempPassword || '<temp password>'
  );

  return (
    <Card>
      <CardContent className="p-5 space-y-4">
        {/* Top Action Row */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button variant="outline" size="sm" onClick={onSelectZipLocation}>
            <FolderOpen className="h-3.5 w-3.5" />
            <span className="max-w-[150px] truncate">
              {zipLocationName ? `ZIP Location: ${zipLocationName}` : 'Set ZIP Location'}
            </span>
          </Button>

          <Button variant="outline" size="sm" onClick={onSyncJira}>
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Sync Jira</span>
          </Button>
        </div>

        {/* Ticket & Reporter Email */}
        <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
          <div className="sm:col-span-4 space-y-2">
            <Label htmlFor="field-ticket">Ticket</Label>
            <Input
              id="field-ticket"
              placeholder="MSS-2148"
              value={draft.ticket}
              onChange={(e) => onChange({ ticket: e.target.value.toUpperCase() })}
              className="font-mono uppercase"
            />
          </div>

          <div className="sm:col-span-8 space-y-2">
            <Label htmlFor="field-reporter-email">Reporter Email (used for Email and Teams)</Label>
            <Input
              id="field-reporter-email"
              type="email"
              placeholder="reporter@company.com"
              value={draft.reporterEmail}
              onChange={(e) => onChange({ reporterEmail: e.target.value })}
              className="font-mono"
            />
          </div>
        </div>

        <div className="space-y-2">
          <Label htmlFor="field-reporter-name">Reporter Name (used in Teams greeting)</Label>
          <Input
            id="field-reporter-name"
            placeholder="Reporter display name"
            value={draft.reporterName}
            onChange={(e) => onChange({ reporterName: e.target.value })}
          />
        </div>

        {/* User Email */}
        <div className="space-y-2">
          <Label htmlFor="field-user-email">User Email</Label>
          <Input
            id="field-user-email"
            type="email"
            placeholder="new.user@company.com"
            value={draft.userEmail}
            onChange={(e) => onChange({ userEmail: e.target.value })}
            className="font-mono"
          />
        </div>

        {/* Temporary Password & ZIP Password */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label htmlFor="field-temp-pass">Temporary Password</Label>
            <div className="flex items-center gap-1.5">
              <Input
                id="field-temp-pass"
                type={showTempPass ? 'text' : 'password'}
                placeholder="Temp password"
                value={draft.tempPassword}
                onChange={(e) => onChange({ tempPassword: e.target.value })}
                className="font-mono"
              />
              <Button
                variant="outline"
                size="icon"
                onClick={() => setShowTempPass((v) => !v)}
                title={showTempPass ? 'Hide' : 'Show'}
              >
                {showTempPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </Button>
              <Button
                variant="outline"
                size="icon"
                onClick={() => onChange({ tempPassword: generatePassword(14) })}
                title="Generate random password"
              >
                <Shuffle className="h-4 w-4" />
              </Button>
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="field-zip-pass">ZIP Password</Label>
            <div className="flex items-center gap-1.5">
              <Input
                id="field-zip-pass"
                type={showZipPass ? 'text' : 'password'}
                placeholder="ZIP password"
                value={draft.zipPassword}
                onChange={(e) => onChange({ zipPassword: e.target.value })}
                className="font-mono"
              />
              <Button
                variant="outline"
                size="icon"
                onClick={() => setShowZipPass((v) => !v)}
                title={showZipPass ? 'Hide' : 'Show'}
              >
                {showZipPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </Button>
              <Button
                variant="outline"
                size="icon"
                onClick={() => onChange({ zipPassword: generatePassword(16) })}
                title="Generate random ZIP password"
              >
                <Shuffle className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </div>

        {/* Minimal .txt Preview */}
        <div className="rounded-lg border border-border bg-secondary/40 px-3.5 py-3 space-y-1.5">
          <div className="flex items-center justify-between text-[11px] font-mono text-muted-foreground">
            <span>{cleanTicket || '<TICKET>'}.txt</span>
            <span>{builtZip ? builtZip.desktopPathLabel : `${cleanTicket || '<TICKET>'}.zip`}</span>
          </div>
          <pre className="overflow-x-auto whitespace-pre-wrap break-all font-mono text-xs leading-relaxed text-foreground">
            {txtPreview}
          </pre>
        </div>

        {/* Instant Replace ZIP Bar if any value changed */}
        {isZipStale && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-foreground bg-secondary/60 px-3.5 py-3">
            <span className="text-xs font-medium">
              Values changed — replace {builtZip?.fileName || 'old ZIP'} before sending.
            </span>
            <Button
              size="sm"
              onClick={onRebuildAndReplaceZip}
              className="shrink-0 w-full sm:w-auto"
            >
              <RotateCw className="h-3.5 w-3.5" />
              <span>Replace ZIP</span>
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
