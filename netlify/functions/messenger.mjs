// Bunnypot's Pet Shop — Messenger → Google Sheet relay (Netlify Function, free tier).
// Meta calls this for every new Page message. "NEW ORDER" messages are passed to the
// Google Apps Script web app, which saves the QuickBooks invoice.
//
// Environment variables (Netlify > Site configuration > Environment variables):
//   VERIFY_TOKEN       any text; type the same text in Meta's webhook "Verify token" box
//   APP_SECRET         Meta app > App settings > Basic > App secret
//   PAGE_TOKEN         Page access token (Meta app > Messenger > API setup)
//   APPS_SCRIPT_URL    the sheet's web-app address (…/exec)
//   APPS_SCRIPT_KEY    the "Relay key" from the sheet's Settings tab
import crypto from "node:crypto";

const GRAPH = "https://graph.facebook.com/v21.0";

export default async (req) => {
  const url = new URL(req.url);

  // 1) Meta's one-time webhook check
  if (req.method === "GET") {
    const ok = url.searchParams.get("hub.mode") === "subscribe" &&
               url.searchParams.get("hub.verify_token") === process.env.VERIFY_TOKEN;
    return ok ? new Response(url.searchParams.get("hub.challenge") || "", { status: 200 })
              : new Response("Forbidden", { status: 403 });
  }
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });

  // 2) Only accept messages signed by our Meta app
  const raw = await req.text();
  const sig = req.headers.get("x-hub-signature-256") || "";
  const expected = "sha256=" + crypto.createHmac("sha256", process.env.APP_SECRET || "").update(raw).digest("hex");
  if (!process.env.APP_SECRET || sig.length !== expected.length ||
      !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) {
    return new Response("Bad signature", { status: 401 });
  }

  let body;
  try { body = JSON.parse(raw); } catch { return new Response("Bad JSON", { status: 400 }); }
  if (body.object !== "page") return new Response("ignored", { status: 200 });

  const jobs = [];
  for (const entry of body.entry || []) {
    for (const ev of entry.messaging || []) {
      const msg = ev.message;
      if (!msg || msg.is_echo || !msg.text || !/NEW ORDER/i.test(msg.text)) continue;
      jobs.push(forward(ev.sender && ev.sender.id, msg));
    }
  }
  await Promise.allSettled(jobs);
  return new Response("EVENT_RECEIVED", { status: 200 });
};

async function senderName(psid) {
  const tok = encodeURIComponent(process.env.PAGE_TOKEN || "");
  // 1) Profile lookup (works for app admins/testers, or with Business Asset User Profile Access)
  try {
    const r = await fetch(`${GRAPH}/${psid}?fields=first_name,last_name,name&access_token=${tok}`);
    const p = await r.json();
    const n = p.name || [p.first_name, p.last_name].filter(Boolean).join(" ");
    if (n) return n;
    console.log("profile lookup failed:", p.error && p.error.message);
  } catch (e) { console.log("profile lookup error:", e.message); }
  // 2) Fallback: the Page's own conversation with this person lists their name
  try {
    const r = await fetch(`${GRAPH}/me/conversations?platform=messenger&user_id=${psid}&fields=participants&access_token=${tok}`);
    const c = await r.json();
    for (const conv of c.data || []) {
      for (const who of (conv.participants && conv.participants.data) || []) {
        if (String(who.id) === String(psid) && who.name) return who.name;
      }
    }
    console.log("conversation lookup found no name:", c.error && c.error.message);
  } catch (e) { console.log("conversation lookup error:", e.message); }
  return "";
}

async function forward(psid, msg) {
  const name = psid ? await senderName(psid) : "";
  const res = await fetch(process.env.APPS_SCRIPT_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ key: process.env.APPS_SCRIPT_KEY, name, text: msg.text, mid: msg.mid, psid }),
    redirect: "follow",
  });
  console.log("forwarded", msg.mid, "name:", name ? "yes" : "no", "status:", res.status);
}

export const config = { path: "/webhook" };
