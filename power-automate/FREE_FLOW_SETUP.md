# Power Automate flow (Standard connectors only)

Trigger: Microsoft Teams, **When a Teams webhook request is received** (Who can trigger: Anyone).
All HTTP actions: **Office 365 Outlook, Send an HTTP request**. Rename actions exactly as below.
The same copy-paste values are in the extension: Templates > Settings > Show flow setup.

Every POST/PATCH needs Content-Type `application/json`. Empty POSTs need Body `{}`.

1. `Parse_JSON` - Content: `triggerBody()`. Schema: see extension.
2. `Condition` - `body('Parse_JSON')?['action']` is equal to `send_email_1`

## If yes
1. `Compose_Draft_1` (Compose) - expression in extension
2. `Create_Draft_1` - POST `https://graph.microsoft.com/beta/me/messages`, Body `string(outputs('Compose_Draft_1'))`
3. `Send_Draft_1` - POST `concat('https://graph.microsoft.com/v1.0/me/messages/', body('Create_Draft_1')?['id'], '/send')`, Body `{}`

## If no
1. `Get_Sent_Messages` - GET `https://graph.microsoft.com/v1.0/me/mailFolders/SentItems/messages?$top=15&$select=id,subject,conversationId`
2. `Filter_array` - From `body('Get_Sent_Messages')?['value']`; `item()?['subject']` equals `body('Parse_JSON')?['subject']`
3. `Create_Reply_Draft` - POST `concat('https://graph.microsoft.com/beta/me/messages/', first(body('Filter_array'))?['id'], '/createReply')`, Body `{}`
4. `Compose_Reply_Patch` (Compose) - expression in extension
5. `Patch_Reply_Draft` - PATCH `concat('https://graph.microsoft.com/beta/me/messages/', body('Create_Reply_Draft')?['id'])`, Body `string(outputs('Compose_Reply_Patch'))`
6. `Send_Reply_Draft` - POST `concat('https://graph.microsoft.com/v1.0/me/messages/', body('Create_Reply_Draft')?['id'], '/send')`, Body `{}`

Notes: the Graph `mentions` array is not sent (read-only on messages). The recipient is tagged by the
`OWAAM` anchor with `mailto:` bound to the exact reporter email.
