# Bunnypot's order relay
Netlify Function that receives Facebook Messenger webhooks for the Bunnypot's Pet Shop Page and forwards
"NEW ORDER" messages to the shop's Google Apps Script, which saves the order as a QuickBooks invoice.

- Webhook (callback) URL: https://order-relay.netlify.app/webhook
- Settings live in Netlify > Keys and secrets: APPS_SCRIPT_URL, APPS_SCRIPT_KEY, VERIFY_TOKEN, APP_SECRET, PAGE_TOKEN
- After changing a key, push any change here (or redeploy) so the live function picks it up.
- Meta app: Bunnypot's Orders (ID 1187794313695743), Page subscribed to the messages field.
