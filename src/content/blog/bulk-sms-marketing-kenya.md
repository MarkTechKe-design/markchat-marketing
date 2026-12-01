---
title: "How to Connect Your Own SMS Provider in MarkChat Core"
description: "Set up your own supported SMS provider account and approved sender for SMS in MarkChat Core."
excerpt: "Set up your own supported SMS provider account and approved sender for SMS in MarkChat Core."
publishedDate: 2026-11-08
author: "Brian Kiprop"
category: "Telco & SMS"
coverImage: "/images/blog/deployment-workflow.webp"
image: "/images/blog/deployment-workflow.webp"
tags: ["Bulk SMS", "SMS provider", "BYOC"]
draft: false
---

SMS can give customers timely updates such as a pickup notice or a delivery confirmation. In MarkChat Core, SMS uses an account you own with a provider offered in your workspace. Your business pays the provider directly for messaging.

## Prepare your provider account

Confirm that your provider has approved your sender and enabled the route for your intended message type. Ask which routes accept replies, how the provider measures SMS segments, and what consent and opt-out rules apply to your account.

## Connect and test in Core

Add an SMS inbox to your MarkChat Core workspace using the account credentials and sender requested for your provider. Start with a test message to a consenting recipient. Check delivery in your provider account and verify that replies arrive in Core if your route supports them.

Use the [BYO SMS setup guide](/docs/sms-gateway) to configure your inbox and troubleshoot the first send.
