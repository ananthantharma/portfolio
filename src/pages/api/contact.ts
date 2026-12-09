import type {NextApiRequest, NextApiResponse} from 'next';
import {getServerSession} from 'next-auth/next';
import {authOptions} from '@/lib/auth';
import {checkRateLimit, getClientIp} from '@/lib/rate-limit';
import nodemailer from 'nodemailer';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', ['POST']);
    return res.status(405).end(`Method ${req.method} Not Allowed`);
  }

  // Public contact form: rate limiting + a honeypot field + optional
  // hCaptcha. To enable CAPTCHA, set HCAPTCHA_SECRET (and the matching
  // site key in the form); when it is set, a valid captcha token is required.
  const rl = checkRateLimit(`contact:${getClientIp(req)}`, 5, 60_000);
  if (rl.limited) {
    return res.status(429).json({error: 'Too many requests. Please try again shortly.'});
  }

  const {name, email, message, website, captchaToken} = req.body || {};

  // Honeypot: bots fill the hidden "website" field; silently pretend success.
  if (typeof website === 'string' && website.trim()) {
    return res.status(200).json({success: true});
  }

  if (!name || !email || !message) {
    return res.status(400).json({error: 'name, email and message are required'});
  }
  if (typeof name !== 'string' || name.length > 200 || typeof message !== 'string' || message.length > 5000) {
    return res.status(400).json({error: 'name or message is too long'});
  }
  if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({error: 'a valid email is required'});
  }

  if (process.env.HCAPTCHA_SECRET) {
    if (!captchaToken) {
      return res.status(400).json({error: 'Captcha verification is required'});
    }
    try {
      const verify = await fetch('https://hcaptcha.com/siteverify', {
        method: 'POST',
        headers: {'Content-Type': 'application/x-www-form-urlencoded'},
        body: new URLSearchParams({secret: process.env.HCAPTCHA_SECRET, response: String(captchaToken)}),
      });
      const verifyJson = await verify.json();
      if (!verifyJson?.success) {
        return res.status(400).json({error: 'Captcha verification failed'});
      }
    } catch (err) {
      console.error('Contact form captcha verification error:', err);
      return res.status(500).json({error: 'Captcha verification failed'});
    }
  }

  const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port: Number(process.env.SMTP_PORT || 465),
    secure: true,
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });

  try {
    await transporter.sendMail({
      from: `"${name}" <${process.env.SMTP_USER || 'noreply@example.com'}>`,
      to: process.env.CONTACT_EMAIL || 'lankanprinze@gmail.com',
      subject: `New contact form message from ${name}`,
      text: `${message}\n\nFrom: ${name} <${email}>`,
      html: `<p>${message.replace(/\n/g, '<br>')}</p><p>From: ${name} &lt;${email}&gt;</p>`,
    });
    return res.status(200).json({success: true});
  } catch (error) {
    console.error('Contact form error:', error);
    return res.status(500).json({error: 'Failed to send message'});
  }
}
