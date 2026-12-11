import * as React from 'react';
import { AtSign, Bold, Code, Italic, List, RotateCcw, Save } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label, Textarea } from '@/components/ui/input';
import {
  MENTION_TOKEN,
  TEMPLATE_VARIABLES,
  hydrateTemplateToEditorHtml,
  renderEmailTemplate,
  serializeEditorHtmlToTemplate,
} from '@/lib/template-engine';
import type { EmailTemplate, OnboardingDraft } from '@/lib/types';
import { cn } from '@/lib/utils';

interface HtmlTemplateEditorProps {
  template: EmailTemplate;
  email1Subject?: string;
  isReplyTemplate?: boolean;
  onSaveTemplate: (updated: EmailTemplate) => void;
  onResetDefault: () => void;
}

const SAMPLE_DRAFT: OnboardingDraft = {
  ticket: 'MSS-2148',
  reporterName: '',
  reporterEmail: 'reporter@company.com',
  reporterAccountId: '',
  userEmail: 'new.hire@company.com',
  tempPassword: 'Temp#Pass942!',
  zipPassword: 'Zip!Key8831#Secure',
};

export function HtmlTemplateEditor({
  template,
  email1Subject,
  isReplyTemplate = false,
  onSaveTemplate,
  onResetDefault,
}: HtmlTemplateEditorProps) {
  const [subject, setSubject] = React.useState(template.subject);
  const [bodyHtml, setBodyHtml] = React.useState(template.bodyHtml);
  const [editorMode, setEditorMode] = React.useState<'visual' | 'html'>('visual');

  const visualRef = React.useRef<HTMLDivElement | null>(null);
  const htmlTextareaRef = React.useRef<HTMLTextAreaElement | null>(null);
  const savedRangeRef = React.useRef<Range | null>(null);

  const chipLabel = `@${SAMPLE_DRAFT.reporterEmail}`;

  React.useEffect(() => {
    setSubject(template.subject);
    setBodyHtml(template.bodyHtml);
    if (visualRef.current) {
      visualRef.current.innerHTML = hydrateTemplateToEditorHtml(template.bodyHtml, chipLabel);
    }
  }, [template.id, template.updatedAt, template.subject, template.bodyHtml, chipLabel]);

  React.useEffect(() => {
    if (editorMode === 'visual' && visualRef.current) {
      visualRef.current.innerHTML = hydrateTemplateToEditorHtml(bodyHtml, chipLabel);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editorMode]);

  const captureVisualSelection = () => {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || !visualRef.current) return;
    const range = sel.getRangeAt(0);
    if (visualRef.current.contains(range.commonAncestorContainer)) {
      savedRangeRef.current = range.cloneRange();
    }
  };

  const syncFromVisualDom = () => {
    if (!visualRef.current) return;
    setBodyHtml(serializeEditorHtmlToTemplate(visualRef.current.innerHTML));
  };

  const insertTokenInBody = (token: string) => {
    if (editorMode === 'html') {
      const ta = htmlTextareaRef.current;
      if (!ta) {
        setBodyHtml((b) => `${b}${token}`);
        return;
      }
      const start = ta.selectionStart ?? bodyHtml.length;
      const end = ta.selectionEnd ?? bodyHtml.length;
      const next = bodyHtml.slice(0, start) + token + bodyHtml.slice(end);
      setBodyHtml(next);
      requestAnimationFrame(() => {
        ta.focus();
        const pos = start + token.length;
        ta.setSelectionRange(pos, pos);
      });
      return;
    }

    const editor = visualRef.current;
    if (!editor) return;
    editor.focus();

    const sel = window.getSelection();
    let range: Range | null = null;
    if (savedRangeRef.current && editor.contains(savedRangeRef.current.commonAncestorContainer)) {
      range = savedRangeRef.current;
    } else if (
      sel &&
      sel.rangeCount > 0 &&
      editor.contains(sel.getRangeAt(0).commonAncestorContainer)
    ) {
      range = sel.getRangeAt(0);
    }

    if (!range) {
      range = document.createRange();
      range.selectNodeContents(editor);
      range.collapse(false);
    }

    range.deleteContents();

    let insertedNode: Node;
    if (token === MENTION_TOKEN) {
      const span = document.createElement('span');
      span.setAttribute('data-mention-recipient', 'true');
      span.setAttribute('contenteditable', 'false');
      span.textContent = chipLabel;
      insertedNode = span;
    } else {
      insertedNode = document.createTextNode(token);
    }

    range.insertNode(insertedNode);

    const afterRange = document.createRange();
    afterRange.setStartAfter(insertedNode);
    afterRange.collapse(true);
    if (sel) {
      sel.removeAllRanges();
      sel.addRange(afterRange);
    }
    savedRangeRef.current = afterRange.cloneRange();
    syncFromVisualDom();
  };

  const execVisualFormat = (command: string) => {
    if (editorMode !== 'visual' || !visualRef.current) return;
    visualRef.current.focus();
    document.execCommand(command, false);
    syncFromVisualDom();
  };

  const livePreview = React.useMemo(
    () =>
      renderEmailTemplate({
        template: {
          ...template,
          subject: isReplyTemplate && email1Subject ? email1Subject : subject,
          bodyHtml,
        },
        draft: SAMPLE_DRAFT,
      }),
    [template, subject, email1Subject, isReplyTemplate, bodyHtml]
  );

  const handleSave = () => {
    onSaveTemplate({
      ...template,
      subject: subject.trim() || template.subject,
      bodyHtml,
      updatedAt: Date.now(),
    });
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Editor */}
      <Card className="lg:col-span-7">
        <CardContent className="p-8 sm:pt-8">
          {/* Subject */}
          {!isReplyTemplate ? (
            <div className="mb-7 pt-1">
              <Label htmlFor="tpl-subject" className="mb-3">Subject</Label>
              <Input
                id="tpl-subject"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="{{ticket}} | Onboarding {{userEmail}}"
                className="h-12 px-4 py-3 text-[15px] leading-6 tracking-normal"
              />
            </div>
          ) : (
            <div className="mb-7 space-y-1.5">
              <Label>Subject</Label>
              <p className="text-xs text-muted-foreground">
                Replies automatically on Email 1&apos;s thread (<span className="font-mono text-foreground">Re: {livePreview.subject}</span>).
              </p>
            </div>
          )}

          {/* Body */}
          <div className="mb-7 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <Label>Body</Label>
              <div className="inline-flex rounded-md border border-border p-0.5 bg-secondary/40">
                <button
                  type="button"
                  onClick={() => setEditorMode('visual')}
                  className={cn(
                    'rounded px-2.5 py-1 text-xs font-medium transition-colors',
                    editorMode === 'visual'
                      ? 'bg-foreground text-background'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  Visual
                </button>
                <button
                  type="button"
                  onClick={() => setEditorMode('html')}
                  className={cn(
                    'rounded px-2.5 py-1 text-xs font-medium transition-colors',
                    editorMode === 'html'
                      ? 'bg-foreground text-background'
                      : 'text-muted-foreground hover:text-foreground'
                  )}
                >
                  HTML
                </button>
              </div>
            </div>

            {/* Clean Single Toolbar */}
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                onClick={() => insertTokenInBody(MENTION_TOKEN)}
              >
                <AtSign className="h-3.5 w-3.5" />
                <span>Mention Recipient</span>
              </Button>

              {editorMode === 'visual' && (
                <div className="flex items-center gap-1">
                  <Button
                    variant="outline"
                    size="icon"
                    className="h-8 w-8"
                    onClick={() => execVisualFormat('bold')}
                    title="Bold"
                  >
                    <Bold className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    variant="outline"
                    size="icon"
                    className="h-8 w-8"
                    onClick={() => execVisualFormat('italic')}
                    title="Italic"
                  >
                    <Italic className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    variant="outline"
                    size="icon"
                    className="h-8 w-8"
                    onClick={() => execVisualFormat('insertUnorderedList')}
                    title="List"
                  >
                    <List className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    variant="outline"
                    size="icon"
                    className="h-8 w-8"
                    onClick={() => insertTokenInBody('<code>{{zipPassword}}</code>')}
                    title="Code"
                  >
                    <Code className="h-3.5 w-3.5" />
                  </Button>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-1.5">
                {TEMPLATE_VARIABLES.map((v) => (
                  <button
                    key={v.token}
                    type="button"
                    onClick={() => insertTokenInBody(v.token)}
                    className="h-8 rounded-md border border-border bg-background px-2.5 font-mono text-xs hover:bg-accent transition-colors"
                  >
                    {v.token}
                  </button>
                ))}
              </div>
            </div>

            {/* Editor Surface */}
            {editorMode === 'visual' ? (
              <div
                ref={visualRef}
                contentEditable
                suppressContentEditableWarning
                onInput={syncFromVisualDom}
                onKeyUp={captureVisualSelection}
                onMouseUp={captureVisualSelection}
                onBlur={captureVisualSelection}
                className="email-editor-surface min-h-[220px] w-full rounded-lg border border-input bg-background p-4 text-sm leading-relaxed shadow-sm focus:ring-1 focus:ring-ring overflow-x-auto"
              />
            ) : (
              <Textarea
                ref={htmlTextareaRef}
                value={bodyHtml}
                onChange={(e) => setBodyHtml(e.target.value)}
                rows={10}
                className="min-h-[220px] font-mono text-xs leading-relaxed"
              />
            )}

            {!livePreview.safetyValid && livePreview.safetyError && (
              <p className="text-xs font-medium text-foreground">
                {livePreview.safetyError}
              </p>
            )}
          </div>

          {/* Actions */}
          <div className="flex items-center justify-between gap-3 pt-5 border-t border-border">
            <Button variant="ghost" size="sm" onClick={onResetDefault}>
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset Default</span>
            </Button>
            <Button onClick={handleSave} disabled={!livePreview.safetyValid}>
              <Save className="h-4 w-4" />
              <span>Save Template</span>
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Clean Preview */}
      <Card className="lg:col-span-5">
        <CardHeader className="pb-4">
          <CardTitle>Preview</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="rounded-lg border border-border overflow-hidden">
            <div className="border-b border-border bg-secondary/40 px-4 py-3 space-y-1">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <span>To: {SAMPLE_DRAFT.reporterEmail}</span>
                {!isReplyTemplate && <span>{SAMPLE_DRAFT.ticket}.zip</span>}
              </div>
              <p className="text-sm font-medium break-words text-foreground">
                {isReplyTemplate ? `Re: ${livePreview.subject}` : livePreview.subject}
              </p>
            </div>
            <div
              className="email-preview-surface bg-background p-4 text-sm leading-relaxed overflow-x-auto"
              dangerouslySetInnerHTML={{ __html: livePreview.htmlBody }}
            />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
