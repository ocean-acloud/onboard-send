import * as React from 'react';
import { RotateCcw, Save } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label, Textarea } from '@/components/ui/input';
import {
  TEMPLATE_VARIABLES,
  renderTeamsTemplate,
} from '@/lib/template-engine';
import type { OnboardingDraft, TeamsTemplate } from '@/lib/types';

const SAMPLE_DRAFT: OnboardingDraft = {
  ticket: 'MSS-2148',
  reporterName: 'Alex Morgan',
  reporterEmail: 'reporter@company.com',
  reporterAccountId: '',
  userEmail: 'new.hire@company.com',
  tempPassword: 'Temp#Pass942!',
  zipPassword: 'Zip!Key8831#Secure',
};

interface TeamsTemplateEditorProps {
  template: TeamsTemplate;
  onSaveTemplate: (updated: TeamsTemplate) => void;
  onResetDefault: () => void;
}

export function TeamsTemplateEditor({
  template,
  onSaveTemplate,
  onResetDefault,
}: TeamsTemplateEditorProps) {
  const [bodyText, setBodyText] = React.useState(template.bodyText);

  React.useEffect(() => {
    setBodyText(template.bodyText);
  }, [template.id, template.updatedAt, template.bodyText]);

  const preview = renderTeamsTemplate({ bodyText, draft: SAMPLE_DRAFT });

  const insertToken = (token: string) => {
    setBodyText((current) => `${current}${current && !current.endsWith('\n') ? ' ' : ''}${token}`);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <Card className="lg:col-span-7">
        <CardContent className="p-8 sm:pt-8 space-y-5">
          <div className="space-y-2">
            <Label htmlFor="teams-template-body">Teams Message</Label>
            <p className="text-xs text-muted-foreground">
              The chat draft link supports plain text only. Use Teams&apos; formatting controls to
              bold text after the chat opens.
            </p>
            <div className="flex flex-wrap items-center gap-1.5">
              {TEMPLATE_VARIABLES.map((v) => (
                <button
                  key={v.token}
                  type="button"
                  onClick={() => insertToken(v.token)}
                  className="h-8 rounded-md border border-border bg-background px-2.5 font-mono text-xs hover:bg-accent transition-colors"
                >
                  {v.token}
                </button>
              ))}
            </div>
            <Textarea
              id="teams-template-body"
              value={bodyText}
              onChange={(e) => setBodyText(e.target.value)}
              rows={12}
              className="min-h-[220px] leading-6"
            />
          </div>

          <div className="flex items-center justify-between gap-3 pt-2 border-t border-border">
            <Button variant="ghost" size="sm" onClick={onResetDefault}>
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset Default</span>
            </Button>
            <Button
              onClick={() =>
                onSaveTemplate({
                  ...template,
                  bodyText: bodyText.trim(),
                  updatedAt: Date.now(),
                })
              }
              disabled={!bodyText.trim()}
            >
              <Save className="h-4 w-4" />
              <span>Save Template</span>
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card className="lg:col-span-5">
        <CardHeader className="pb-4">
          <CardTitle>Preview</CardTitle>
        </CardHeader>
        <CardContent className="p-6 sm:pt-6">
          <div className="rounded-lg border border-border overflow-hidden">
            <div className="border-b border-border bg-secondary/40 px-4 py-3">
              <p className="text-xs text-muted-foreground">
                To: <span className="text-foreground font-medium">{SAMPLE_DRAFT.reporterName}</span> ({SAMPLE_DRAFT.reporterEmail})
              </p>
            </div>
            <p className="whitespace-pre-wrap p-4 text-sm leading-6">{preview}</p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
