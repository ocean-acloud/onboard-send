import * as React from 'react';
import { Check, ChevronDown, ChevronUp, Copy, Save, Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input, Label } from '@/components/ui/input';
import { dispatchToPowerAutomate, validateWebhookUrl } from '@/lib/flow-client';

export const PARSE_JSON_SCHEMA = `{
  "type": "object",
  "properties": {
    "action": { "type": "string" },
    "correlationId": { "type": "string" },
    "ticket": { "type": "string" },
    "reporterEmail": { "type": "string" },
    "reporterName": { "type": "string" },
    "subject": { "type": "string" },
    "htmlBody": { "type": "string" },
    "hasMention": { "type": "boolean" },
    "mentionText": { "type": "string" },
    "mentions": { "type": "array" },
    "zipFileName": { "type": "string" },
    "zipBase64": { "type": "string" }
  },
  "required": ["action", "reporterEmail"]
}`;

const COMPOSE_DRAFT_1 = `addProperty(addProperty(addProperty(addProperty(json('{}'),'subject',body('Parse_JSON')?['subject']),'body',addProperty(json('{"contentType":"HTML"}'),'content',body('Parse_JSON')?['htmlBody'])),'toRecipients',json(concat('[{"emailAddress":{"address":"',body('Parse_JSON')?['reporterEmail'],'"}}]'))),'attachments',json(concat('[{"@odata.type":"#microsoft.graph.fileAttachment","name":"',body('Parse_JSON')?['zipFileName'],'","contentType":"application/zip","contentBytes":"',body('Parse_JSON')?['zipBase64'],'"}]')))`;

const COMPOSE_REPLY_PATCH = `addProperty(addProperty(json('{}'),'toRecipients',json(concat('[{"emailAddress":{"address":"',body('Parse_JSON')?['reporterEmail'],'"}}]'))),'body',addProperty(json('{"contentType":"HTML"}'),'content',concat(body('Parse_JSON')?['htmlBody'],'<hr />',body('Create_Reply_Draft')?['body']?['content'])))`;

interface FlowAction {
  name: string;
  connector: string;
  fields: { label: string; value: string }[];
}

const OUTLOOK = 'Office 365 Outlook: Send an HTTP request';
const JSON_CT = 'application/json';

const BRANCH_YES: FlowAction[] = [
  {
    name: 'Compose_Draft_1',
    connector: 'Data Operations: Compose',
    fields: [{ label: 'Inputs (Expression tab)', value: COMPOSE_DRAFT_1 }],
  },
  {
    name: 'Create_Draft_1',
    connector: OUTLOOK,
    fields: [
      { label: 'URI', value: 'https://graph.microsoft.com/beta/me/messages' },
      { label: 'Method', value: 'POST' },
      { label: 'Body (Expression)', value: `string(outputs('Compose_Draft_1'))` },
      { label: 'Content-Type', value: JSON_CT },
    ],
  },
  {
    name: 'Send_Draft_1',
    connector: OUTLOOK,
    fields: [
      {
        label: 'URI (Expression)',
        value: `concat('https://graph.microsoft.com/v1.0/me/messages/', body('Create_Draft_1')?['id'], '/send')`,
      },
      { label: 'Method', value: 'POST' },
      { label: 'Body', value: '{}' },
      { label: 'Content-Type', value: JSON_CT },
    ],
  },
];

const BRANCH_NO: FlowAction[] = [
  {
    name: 'Get_Sent_Messages',
    connector: OUTLOOK,
    fields: [
      {
        label: 'URI',
        value:
          'https://graph.microsoft.com/v1.0/me/mailFolders/SentItems/messages?$top=15&$select=id,subject,conversationId',
      },
      { label: 'Method', value: 'GET' },
    ],
  },
  {
    name: 'Filter_array',
    connector: 'Data Operations: Filter array',
    fields: [
      { label: 'From (Expression)', value: `body('Get_Sent_Messages')?['value']` },
      { label: 'Left (Expression)', value: `item()?['subject']` },
      { label: 'Operator', value: 'is equal to' },
      { label: 'Right (Expression)', value: `body('Parse_JSON')?['subject']` },
    ],
  },
  {
    name: 'Create_Reply_Draft',
    connector: OUTLOOK,
    fields: [
      {
        label: 'URI (Expression)',
        value: `concat('https://graph.microsoft.com/beta/me/messages/', first(body('Filter_array'))?['id'], '/createReply')`,
      },
      { label: 'Method', value: 'POST' },
      { label: 'Body', value: '{}' },
      { label: 'Content-Type', value: JSON_CT },
    ],
  },
  {
    name: 'Compose_Reply_Patch',
    connector: 'Data Operations: Compose',
    fields: [{ label: 'Inputs (Expression tab)', value: COMPOSE_REPLY_PATCH }],
  },
  {
    name: 'Patch_Reply_Draft',
    connector: OUTLOOK,
    fields: [
      {
        label: 'URI (Expression)',
        value: `concat('https://graph.microsoft.com/beta/me/messages/', body('Create_Reply_Draft')?['id'])`,
      },
      { label: 'Method', value: 'PATCH' },
      { label: 'Body (Expression)', value: `string(outputs('Compose_Reply_Patch'))` },
      { label: 'Content-Type', value: JSON_CT },
    ],
  },
  {
    name: 'Send_Reply_Draft',
    connector: OUTLOOK,
    fields: [
      {
        label: 'URI (Expression)',
        value: `concat('https://graph.microsoft.com/v1.0/me/messages/', body('Create_Reply_Draft')?['id'], '/send')`,
      },
      { label: 'Method', value: 'POST' },
      { label: 'Body', value: '{}' },
      { label: 'Content-Type', value: JSON_CT },
    ],
  },
];

function CopyValue({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = React.useState(false);
  const long = value.length > 70;

  const handleCopy = async () => {
    await navigator.clipboard.writeText(value);
    setCopied(true);
    setTimeout(() => setCopied(false), 1400);
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-muted-foreground">{label}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
        >
          {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <pre
        className={`rounded-md border border-border bg-secondary/40 px-3 py-2 font-mono text-xs leading-relaxed whitespace-pre-wrap break-all ${
          long ? 'max-h-40 overflow-auto' : ''
        }`}
      >
        {value}
      </pre>
    </div>
  );
}

function ActionCard({ index, action }: { index: number; action: FlowAction }) {
  return (
    <div className="rounded-lg border border-border p-4 space-y-3">
      <div className="space-y-0.5">
        <p className="text-sm font-semibold font-mono">
          {index}. {action.name}
        </p>
        <p className="text-xs text-muted-foreground">{action.connector}</p>
      </div>
      {action.fields.map((f) => (
        <CopyValue key={f.label} label={f.label} value={f.value} />
      ))}
    </div>
  );
}

interface FlowSetupGuideProps {
  webhookUrl: string;
  onSaveWebhookUrl: (url: string) => void;
  runBlocking: (label: string, fn: () => Promise<void>) => Promise<void>;
  onTestResult: (msg: string, isError?: boolean) => void;
}

export function FlowSetupGuide({
  webhookUrl,
  onSaveWebhookUrl,
  runBlocking,
  onTestResult,
}: FlowSetupGuideProps) {
  const [urlInput, setUrlInput] = React.useState(webhookUrl);
  const [testEmail, setTestEmail] = React.useState('');
  const [showGuide, setShowGuide] = React.useState(!webhookUrl);

  React.useEffect(() => {
    setUrlInput(webhookUrl);
  }, [webhookUrl]);

  const urlValidationError = urlInput.trim() ? validateWebhookUrl(urlInput) : null;

  const handleTestPing = () =>
    runBlocking('Sending test email...', async () => {
      const targetEmail = testEmail.trim().toLowerCase();
      if (!targetEmail) {
        throw new Error('Enter a test recipient email first.');
      }
      await dispatchToPowerAutomate(urlInput.trim(), {
        action: 'send_email_1',
        correlationId: `TEST-${Date.now()}`,
        ticket: 'MSS-2148',
        reporterEmail: targetEmail,
        reporterName: targetEmail,
        subject: 'MSS-2148 | Onboarding test@company.com',
        htmlBody: '<html><body><p>Power Automate webhook connection verified.</p></body></html>',
        hasMention: false,
        mentionText: '',
        mentions: [],
        zipFileName: 'MSS-2148.txt',
        zipBase64: btoa('Email: test@company.com\r\nPassword: TestPassword123!'),
      });
      onTestResult(`Test sent to ${targetEmail}.`);
    });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Power Automate Webhook</CardTitle>
      </CardHeader>

      <CardContent className="space-y-5">
        <div className="space-y-2">
          <Label htmlFor="flow-webhook-url">Webhook URL</Label>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <Input
              id="flow-webhook-url"
              type="url"
              placeholder="https://prod-xx.westus.logic.azure.com:443/workflows/..."
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              className="font-mono flex-1"
            />
            <Button
              onClick={() => onSaveWebhookUrl(urlInput.trim())}
              disabled={Boolean(urlValidationError)}
              className="shrink-0"
            >
              <Save className="h-4 w-4" />
              <span>Save URL</span>
            </Button>
          </div>
          {urlValidationError && (
            <p className="text-xs font-medium text-foreground">{urlValidationError}</p>
          )}
        </div>

        <div className="flex flex-col sm:flex-row sm:items-end gap-2.5">
          <div className="flex-1 space-y-2">
            <Label htmlFor="test-recipient">Test Connection (Optional)</Label>
            <Input
              id="test-recipient"
              type="email"
              placeholder="your.email@company.com"
              value={testEmail}
              onChange={(e) => setTestEmail(e.target.value)}
              className="font-mono"
            />
          </div>
          <Button
            variant="outline"
            onClick={handleTestPing}
            disabled={!urlInput.trim() || Boolean(urlValidationError)}
            className="shrink-0"
          >
            <Send className="h-4 w-4" />
            <span>Send Test</span>
          </Button>
        </div>

        <div className="pt-2 border-t border-border">
          <button
            type="button"
            onClick={() => setShowGuide((v) => !v)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            {showGuide ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            <span>{showGuide ? 'Hide flow setup' : 'Show flow setup (action names and settings)'}</span>
          </button>

          {showGuide && (
            <div className="mt-5 space-y-6">
              <div className="space-y-3">
                <p className="text-sm font-semibold">Start</p>
                <div className="rounded-lg border border-border p-4 space-y-3">
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    <span className="font-semibold text-foreground">Trigger:</span> Microsoft
                    Teams, <em>When a Teams webhook request is received</em>. Who can trigger:{' '}
                    <strong>Anyone</strong>. Use the Office 365 Outlook connector for every Send
                    an HTTP request action. Rename each action exactly as shown, because the
                    expressions refer to these names.
                  </p>
                </div>

                <div className="rounded-lg border border-border p-4 space-y-3">
                  <div className="space-y-0.5">
                    <p className="text-sm font-semibold font-mono">Parse_JSON</p>
                    <p className="text-xs text-muted-foreground">Data Operations: Parse JSON</p>
                  </div>
                  <CopyValue label="Content (Expression)" value="triggerBody()" />
                  <CopyValue label="Schema" value={PARSE_JSON_SCHEMA} />
                </div>

                <div className="rounded-lg border border-border p-4 space-y-3">
                  <div className="space-y-0.5">
                    <p className="text-sm font-semibold font-mono">Condition</p>
                    <p className="text-xs text-muted-foreground">Control: Condition</p>
                  </div>
                  <CopyValue label="Left (Expression)" value={`body('Parse_JSON')?['action']`} />
                  <CopyValue label="Operator" value="is equal to" />
                  <CopyValue label="Right" value="send_email_1" />
                </div>

                <div className="rounded-lg border border-border p-4 space-y-3">
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    This flow handles only <span className="font-mono">send_email_1</span> and
                    <span className="font-mono"> send_email_2</span>. Put Email 1 actions in this
                    Condition&apos;s <strong>If yes</strong> branch and Email 2 reply actions in
                    its <strong>If no</strong> branch. If you added the old Teams branch, first
                    move the Email 2 actions out of the nested Condition and directly into the
                    original <strong>If no</strong> branch; then remove the nested Condition and
                    Teams actions. Update <span className="font-mono">Parse_JSON</span> to the
                    schema shown above (no <span className="font-mono">message</span> property).
                    Teams is opened by the extension after the email reply and is not sent by this
                    flow.
                  </p>
                </div>
              </div>

              <div className="space-y-3">
                <p className="text-sm font-semibold">If yes (Email 1 with ZIP)</p>
                {BRANCH_YES.map((a, i) => (
                  <ActionCard key={a.name} index={i + 1} action={a} />
                ))}
              </div>

              <div className="space-y-3">
                <p className="text-sm font-semibold">If no (Email 2, reply on same thread)</p>
                {BRANCH_NO.map((a, i) => (
                  <ActionCard key={a.name} index={i + 1} action={a} />
                ))}
              </div>

            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
