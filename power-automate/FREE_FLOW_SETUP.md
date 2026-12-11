# Email-only Power Automate flow

Power Automate sends the two Outlook emails only. The extension opens a Teams chat draft after
Email 2; no Teams connector or Teams action belongs in this flow.

Trigger: Microsoft Teams, **When a Teams webhook request is received** (Who can trigger: Anyone).
Use **Office 365 Outlook, Send an HTTP request** for every email HTTP action. Rename actions
exactly as shown. The same values are in the extension under **Templates > Settings > Show flow
setup**.

Every POST/PATCH needs Content-Type `application/json`. Empty POSTs need Body `{}`.

## Clean up the existing flow

If you added the previous Teams branch:

1. Keep the trigger, `Parse_JSON`, and the original `Condition` that checks whether
   `body('Parse_JSON')?['action']` is equal to `send_email_1`.
2. Keep the Email 1 actions in the original Condition's **If yes** branch.
3. Move the Email 2 actions out of the nested `send_email_2` Condition's **If yes** branch and
   directly into the original **If no** branch, keeping their order.
4. Delete the nested Condition and every Teams action from the original **If no** branch.
5. Replace the `Parse_JSON` schema with the current schema in the extension's setup guide; it
   should not have a `message` property.
6. Save the flow and leave it turned on. There should be no Teams connector actions or
   `send_teams_message` branch.

## Trigger and routing

1. `Parse_JSON` - Content: `triggerBody()`. Use the Parse JSON schema shown in the extension.
   The flow routes on `action`; required fields are `action` and `reporterEmail`.
2. `Condition` - Left (Expression): `body('Parse_JSON')?['action']`; Operator: `is equal to`;
   Right: `send_email_1`.

## Original Condition: If yes (Email 1 with ZIP)

1. `Compose_Draft_1` (Compose) - use the expression shown in the extension.
2. `Create_Draft_1` - POST `https://graph.microsoft.com/beta/me/messages`; Body:
   `string(outputs('Compose_Draft_1'))`.
3. `Send_Draft_1` - POST
   `concat('https://graph.microsoft.com/v1.0/me/messages/', body('Create_Draft_1')?['id'], '/send')`;
   Body `{}`.

## Original Condition: If no (Email 2 reply on same thread)

1. `Get_Sent_Messages` - GET
   `https://graph.microsoft.com/v1.0/me/mailFolders/SentItems/messages?$top=15&$select=id,subject,conversationId`
2. `Filter_array` - From `body('Get_Sent_Messages')?['value']`; filter
   `item()?['subject']` equal to `body('Parse_JSON')?['subject']`.
3. `Create_Reply_Draft` - POST
   `concat('https://graph.microsoft.com/beta/me/messages/', first(body('Filter_array'))?['id'], '/createReply')`;
   Body `{}`.
4. `Compose_Reply_Patch` (Compose) - use the expression shown in the extension.
5. `Patch_Reply_Draft` - PATCH
   `concat('https://graph.microsoft.com/beta/me/messages/', body('Create_Reply_Draft')?['id'])`;
   Body `string(outputs('Compose_Reply_Patch'))`.
6. `Send_Reply_Draft` - POST
   `concat('https://graph.microsoft.com/v1.0/me/messages/', body('Create_Reply_Draft')?['id'], '/send')`;
   Body `{}`.

After Email 2 succeeds, the extension opens a Teams chat draft addressed to the reporter email and
prefills the Teams template as plain text. To bold the reporter name and created account email,
select each in Teams and use the formatting toolbar or Ctrl+B before sending. This is not an
@mention. The extension uses the `msteams://`
protocol to open the desktop app directly; the Teams desktop app must be installed and registered
to handle that protocol.
