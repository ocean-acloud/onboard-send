# Onboard Send

Browser extension (Chrome / Edge) for fast user onboarding from a Jira Cloud ticket.

It reads the ticket and reporter, packs the new credentials into an encrypted ZIP, emails the ZIP to the reporter, then replies on the same thread with the ZIP password. Sending runs through a free (Standard connectors only) Power Automate flow.

## What it does

1. Reads the ticket number and reporter email from the open Jira Cloud tab.
2. Saves `Email: <email>` and `Password: <temp password>` into `<ticket>.txt`.
3. Zips it as `<ticket>.zip` with a password, in the folder you choose.
4. Sends Email 1 to the reporter with the ZIP attached.
5. Sends Email 2 as a reply on the same thread with the ZIP password.

Every step shows a preview first. You can edit any value at any time, and the old ZIP is replaced. All inputs are locked while a step is running.

## Requirements

- Chrome or Edge (with Side Panel support)
- Jira Cloud (`*.atlassian.net`)
- Microsoft 365 work account with Outlook and Power Automate
- No Power Automate Premium needed

## Setup

### 1. Install the extension

1. Download `onboard-send-extension-vX.Y.Z.zip` from [Releases](../../releases) and unzip it to a permanent folder.
2. Open `chrome://extensions` (or `edge://extensions`) and turn on **Developer mode**.
3. Click **Load unpacked** and select the unzipped folder.
4. Pin **Onboard Send** to the toolbar.

### 2. Import the flow

1. Download `onboard-send-flow-vX.Y.Z.zip` from [Releases](../../releases). Do not unzip it.
2. Go to [make.powerautomate.com](https://make.powerautomate.com) > **My flows** > **Import** > **Import Package (Legacy)**.
3. Upload the zip.
4. Under **Related resources**, click **Select during import** on each Office 365 Outlook connection and choose your own connection (create one if needed). The flow has one connection per Send an HTTP request action, so repeat for each.
5. Click **Import**.
6. Open the imported flow and turn it **On**.
7. Open the trigger **When a Teams webhook request is received** and copy the **HTTP POST URL**.

### 3. Connect the extension

1. Click the extension icon, then **Templates**, then **Settings**.
2. Paste the URL into **Webhook URL** and click **Save URL**.
3. Optional: enter your own email and click **Send Test** to check the connection.

Treat the webhook URL like a password. Anyone with it can trigger your flow.

## How to use

1. Open the Jira ticket in the browser and click the extension icon.
2. Click **Sync Jira**. Ticket and reporter email are filled in. If Jira hides the email, type it once.
3. Click **Set ZIP Location** and pick the folder where ZIPs are saved (for example Desktop). Only needed once.
4. Fill in **User Email** and **Temporary Password**. The **ZIP Password** is generated and can be changed.
5. Step 1: click **Create Encrypted ZIP**.
6. Step 2: check the file, then click **Review Email 1**.
7. Step 3: check recipient, subject, attachment and message, then click **Send Email 1**.
8. Step 4: check the reply, then click **Send Password Reply**.
9. After the password reply, the extension opens a Teams chat draft for the reporter. If the composer is empty for a first-time external chat, use **Copy Message** in the extension and paste it into Teams. Apply bold with Teams' formatting controls, then send. Click **New Ticket** for the next one.

Changed a value after creating the ZIP? A **Replace ZIP** bar appears. Click it to overwrite the old file. If you change it after Email 1 was sent, resend Email 1 before the reply.

## Email templates

Open **Templates** in the extension.

- Email 1 and Email 2 each have a subject and an HTML body.
- Subject default: `{{ticket}} | Onboarding {{userEmail}}`. Email 2 always replies on Email 1's thread.
- Click **Mention Recipient** to insert an @mention of the reporter. It is bound to the exact reporter email, never to a name.
- Variables: `{{ticket}}`, `{{userEmail}}`, `{{zipPassword}}`, `{{zipFileName}}`, `{{reporterEmail}}`.
- Signature and sign-off are not in the templates. Outlook adds your own signature.

## Microsoft Teams update

- A separate Teams template is prefilled in a direct chat draft after the email flow, opening the Teams desktop app rather than the web launcher.
- The Teams recipient defaults to the Reporter Email fetched from Jira and can be changed in the side panel.
- Reporter Name is synced from Jira and editable; changing an already populated reporter email clears the old name to avoid greeting or tagging the wrong person.
- Power Automate handles email only. After Email 2, the extension opens a Teams chat draft addressed by the reporter email and fills in the Teams template.
- The Teams draft link only prefills plain text. To bold the reporter name and created account email, select each in Teams and use the formatting toolbar or Ctrl+B before sending. This is not a real @mention and does not notify the reporter. You send the message yourself in Teams; the extension does not send it. The Teams desktop app must be installed and associated with the `msteams://` protocol.
- The recipient must be reachable through your Teams external access/federation policy. Enable or disable this handoff under **Templates > Settings**.

## ZIP encryption

- **ZipCrypto** (default): opens in Windows File Explorer without extra software.
- **AES-256**: stronger, but needs 7-Zip, WinRAR or similar to open.

Change it in **Templates > Settings**.

## Troubleshooting

| Problem | Fix |
|---|---|
| `Empty Content-Type provided` | On every POST, PATCH action set Body to `{}` (or the real body) and Content-Type to `application/json`. |
| `Method 'PATCH/MERGE' not allowed for 'createReply'` | `Patch_Reply_Draft` URI must end at the message id, with no `/createReply`. |
| Reporter email empty | Jira hides it for some users. Type it once, the extension remembers it. |
| Reply does not thread | Subject must match Email 1 exactly. Wait a few seconds after Email 1, or raise the wait in settings. |
| ZIP goes to Downloads | Click **Set ZIP Location** and allow write access. |
| Imported flow fails | Check every Outlook action has a valid connection and the flow is On. |

## Security notes

- Credentials exist in the ZIP, in the extension while you work, and in the flow run history (the ZIP is sent as base64). Limit who can open the flow, and clear run history if your policy requires it.
- The ZIP password is sent in a second email on the same thread, as designed. This protects against casual exposure, not a compromised mailbox.
- Keep the webhook URL private. Do not commit it to Git.

## Development

```powershell
npm install
npm run build      # outputs dist/
npm run release    # builds and creates release/ zips
```

Stack: Vite, React, TypeScript, Tailwind, shadcn-style components, zip.js.

## Release

1. Update `version` in `package.json` and `public/manifest.json`.
2. Export the flow: **My flows > the flow > Export > Package (.zip)** (Legacy). Save it as `power-automate/OnboardSend-flow.zip`.
3. Run `npm run release`.
4. Create a GitHub Release and upload both files from `release/`:
   - `onboard-send-extension-vX.Y.Z.zip`
   - `onboard-send-flow-vX.Y.Z.zip`

## Flow reference

Every Send an HTTP request action uses the Office 365 Outlook connector. Action names and settings are in [power-automate/FREE_FLOW_SETUP.md](power-automate/FREE_FLOW_SETUP.md) and in the extension under **Templates > Settings > Show flow setup**.
