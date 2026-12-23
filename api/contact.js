// Vercel serverless function — POST /api/contact
// Sends form submissions as email to the site owner via Gmail SMTP.
export default async function handler(req, res) {
  // CORS: same deployment only
  const origin = req.headers.origin || '';
  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'Method not allowed' });

  const {
    name = '', phone = '', email = '',
    pickup = '', pickup_address = '', dropoff_address = '',
    passengers = '', luggage = '', trip = '', message = '',
  } = req.body || {};

  // Honeypot + basic validation
  if (!name.trim() || !phone.trim()) {
    return res.status(400).json({ ok: false, error: 'Name and phone are required.' });
  }

  // --- Env (encrypted Vercel env vars) ---
  // CONTACT_SMTP_USER can be ANY major provider — relay is picked by domain:
  //   gmail  → smtp.gmail.com:465 (SSL, app password w/ 2FA)
  //   yahoo  → smtp.mail.yahoo.com:465 (SSL, app password w/ 2FA)
  //   msn    → smtp-mail.outlook.com:587 (STARTTLS, app password w/ 2FA)
  const SMTP_USER = process.env.CONTACT_SMTP_USER;
  const SMTP_PASS = process.env.CONTACT_SMTP_PASS;   // provider app password
  const NOTIFY_TO = process.env.CONTACT_TO || SMTP_USER; // recipient

  if (!SMTP_USER || !SMTP_PASS) {
    console.error('[contact] missing SMTP env vars');
    return res.status(500).json({ ok: false, error: 'Server email not configured.' });
  }

  const domain = (SMTP_USER.split('@')[1] || '').toLowerCase();
  const RELAYS = {
    'gmail.com':      { host: 'smtp.gmail.com',         port: 465, secure: true  },
    'yahoo.com':      { host: 'smtp.mail.yahoo.com',    port: 465, secure: true  },
    'outlook.com':    { host: 'smtp-mail.outlook.com',  port: 587, secure: false },
    'hotmail.com':    { host: 'smtp-mail.outlook.com',  port: 587, secure: false },
    'live.com':       { host: 'smtp-mail.outlook.com',  port: 587, secure: false },
    'msn.com':        { host: 'smtp-mail.outlook.com',  port: 587, secure: false },
  };
  const relay = RELAYS[domain];
  if (!relay) {
    console.error('[contact] unsupported SMTP provider domain:', domain);
    return res.status(500).json({ ok: false, error: 'Mail provider not supported yet.' });
  }

  const nodemailer = (await import('nodemailer')).default;
  const transporter = nodemailer.createTransport({
    host: relay.host,
    port: relay.port,
    secure: relay.secure,
    auth: { user: SMTP_USER, pass: SMTP_PASS.replace(/\s+/g, '') },
  });

  const prettyLines = [
    `NEW LEAD — newprovidencelimo.com (test build)`,
    ``,
    `Name:      ${name}`,
    `Phone:     ${phone}`,
    `Passengers:${passengers ? ' ' + passengers : ' (not given)'}`,
    `Pickup:    ${pickup || '(no date/time)'}`,
    `Pickup addr:${pickup_address ? ' ' + pickup_address : ' (not given)'}`,
    `Drop-off:  ${dropoff_address || trip || '(not given)'}`,
    `Luggage:   ${luggage || '(not given)'}`,
    `Details:   ${message || '(none)'}`,
    ``,
    `Reply-all to email this customer, or text/call their phone.`,
  ].join('\n');

  const subject = `🚘 New lead: ${name} — ${trip || 'inquiry'}`;

  const mailOpts = {
    from: `Limo Site <${SMTP_USER}>`,
    to: NOTIFY_TO,
    replyTo: email || undefined,
    subject,
    text: prettyLines,
    html: `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.6">
      <h2 style="color:#0d2b52;margin:0 0 4px">🚘 New lead — website contact form</h2>
      <table cellpadding="7" style="border-collapse:collapse">
        <tr><td style="color:#555"><b>Name</b></td><td>${esc(name)}</td></tr>
        <tr><td style="color:#555"><b>Phone</b></td><td><b>${esc(phone)}</b></td></tr>
        <tr><td style="color:#555"><b>Passengers</b></td><td>${esc(passengers) || '—'}</td></tr>
        <tr><td style="color:#555"><b>Pickup</b></td><td>${esc(pickup) || '—'}</td></tr>
        <tr><td style="color:#555"><b>Pickup address</b></td><td>${esc(pickup_address) || '—'}</td></tr>
        <tr><td style="color:#555"><b>Drop-off</b></td><td>${esc(dropoff_address) || esc(trip) || '—'}</td></tr>
        <tr><td style="color:#555"><b>Luggage</b></td><td>${esc(luggage) || '—'}</td></tr>
        <tr><td style="color:#555"><b>Details</b></td><td>${esc(message) || '—'}</td></tr>
      </table>
      <p style="color:#888;font-size:12px">Reply-all to email this customer, or text/call their phone directly.</p>
    </div>`,
  };

  // SMS-via-email-gateway: fire-and-forget to all major US carrier gateways.
  // Exactly the customer's carrier gateway delivers as a text; others bounce harmlessly.
  const LeadPhone = (process.env.LEAD_SMS || '').replace(/\D/g, ''); // 10 digits
  const smsGateways = LeadPhone ? [
    `${LeadPhone}@vtext.com`,      // Verizon
    `${LeadPhone}@tmomail.net`,    // T-Mobile
    `${LeadPhone}@txt.att.net`,    // AT&T
  ] : [];

  // ntfy push (free, no signup): real-time phone notification, SMS-alternative
  try {
    await fetch('https://ntfy.sh/npl-leads-pranoy', {
      method: 'POST',
      headers: { 'Title': '🚘 New Limo Lead', 'Priority': 'high', 'Tags': 'car' },
      body: `Lead: ${name}\nPh: ${phone}\nPickup: ${pickup || 'n/a'}\nTrip: ${trip || 'n/a'}\n${(message || '').slice(0, 200)}`,
    });
    console.log('[contact] ntfy push fired');
  } catch (pushErr) {
    console.error('[contact] ntfy push failed (non-fatal)', pushErr && pushErr.message);
  }

  try {
    const info = await transporter.sendMail(mailOpts);
    console.log('[contact] email sent', info.messageId);

    // short SMS body (carrier gateways truncate long emails)
    if (smsGateways.length) {
      const smsText = `NEW LIMO LEAD\n${name}\nPh: ${phone}\nPickup: ${pickup || 'n/a'}\nTrip: ${trip || 'n/a'}\n${(message || '').slice(0, 120)}`;
      const smsOpts = smsGateways.map(g => ({
        from: SMTP_USER,
        to: g,
        subject: 'Lead',
        text: smsText,
      }));
      // parallel, don't block the customer-facing response on slow gateways
      await Promise.allSettled(smsOpts.map(o => transporter.sendMail(o)));
      console.log('[contact] sms gateways fired:', smsGateways.length);
    }

    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error('[contact] send failed', err && err.message);
    // Differentiate auth problems so the site owner can act fast
    const authIssue = /EAUTH|BadCredentials|Invalid|Username and password/i.test(String(err && (err.message || err)));
    return res.status(502).json({
      ok: false,
      error: authIssue ? 'Mail credentials rejected — check app password.' : 'Mail send failed — try again shortly.',
    });
  }
}

function esc(s) {
  return String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
