---
title: "Connect Your SMS Provider to MarkChat Core"
description: "Set up an SMS inbox in MarkChat Core with your own supported provider account, credentials, and approved sender."
order: 9
category: "Channels"
section: "Messaging Channels"
icon: "lucide:message-square"
draft: false
tags: ["sms", "sender-id", "byoc", "kenya"]
lastUpdated: "2026-11-30"
difficulty: "Beginner"
---

MarkChat Core uses a Bring Your Own Carrier (BYOC) model for SMS. You connect a supported provider account your business owns and pay your SMS provider directly for messaging. Your MarkChat subscription covers the Core workspace.

## Before you start

- Check which providers are offered under **Settings → Inboxes → Add Inbox → SMS**. Check whether your workspace offers Twilio or Bandwidth.
- Get the requested API credentials, such as an API key or auth token, and a phone number or Sender ID that your provider has approved for your route.
- Ask your provider about rates, message segments, permitted sending windows, and opt-out requirements. If you need replies, confirm that your sender and route support inbound SMS.

## Set up the SMS inbox

1. Sign in to MarkChat Core as a workspace administrator. Open **Settings → Inboxes → Add Inbox** and choose **SMS**.
2. Select your provider and enter the requested account credentials and sender. Keep your credentials private.
3. Assign the agents who should manage the SMS inbox.
4. If your provider requires an inbound webhook, configure the callback with the provider. Send a test message to a recipient who has agreed to receive it. If your route supports replies, check that a reply appears in the inbox.

## Check delivery and charges

Review delivery status and usage in your provider account. If a test fails, check that the credentials match the account, the sender is approved for the route, and the destination uses international format, such as `+254` for Kenya. Provider acceptance and handset delivery are separate statuses.

For help with the Core inbox, [contact MarkChat support](/contact). For sender approval, charges, or route troubleshooting, contact your SMS provider.
