import nodemailer from 'nodemailer';
import { prisma } from '@school-saas/db';
import { decryptSecret } from './secret-box.js';

export interface MailResult {
  sent: boolean;
  reason?: string;
  source?: 'school_smtp' | 'platform_smtp';
}

export interface SmtpTransportConfig {
  host: string;
  port: number;
  user: string;
  pass: string;
  fromName?: string;
  fromEmail: string;
  replyTo?: string | null;
}

export function isSmtpConfigured(): boolean {
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

function formatFromHeader(fromName: string | undefined, fromEmail: string): string {
  const safeName = fromName?.replace(/[\r\n"<>]/g, '').trim();
  return safeName ? `"${safeName}" <${fromEmail}>` : fromEmail;
}

export async function sendMailWithConfig(
  config: SmtpTransportConfig,
  opts: { to: string; subject: string; text: string; html?: string },
  source: 'school_smtp' | 'platform_smtp',
): Promise<MailResult> {
  try {
    const transporter = nodemailer.createTransport({
      host: config.host,
      port: config.port,
      secure: config.port === 465,
      auth: {
        user: config.user,
        pass: config.pass,
      },
    });

    await transporter.sendMail({
      from: formatFromHeader(config.fromName, config.fromEmail),
      replyTo: config.replyTo || undefined,
      to: opts.to,
      subject: opts.subject,
      text: opts.text,
      html: opts.html,
    });

    return { sent: true, source };
  } catch (err) {
    return {
      sent: false,
      source,
      reason: err instanceof Error ? err.message : 'SMTP_SEND_FAILED',
    };
  }
}

export async function sendMailIfConfigured(opts: {
  to: string;
  subject: string;
  text: string;
  html?: string;
  fromName?: string;
  replyTo?: string | null;
}): Promise<MailResult> {
  if (!isSmtpConfigured()) {
    return {
      sent: false,
      reason: 'SMTP_NOT_CONFIGURED',
    };
  }

  return sendMailWithConfig(
    {
      host: process.env.SMTP_HOST!,
      port: Number(process.env.SMTP_PORT || 587),
      user: process.env.SMTP_USER!,
      pass: process.env.SMTP_PASS!,
      fromName: opts.fromName,
      fromEmail: process.env.SMTP_FROM || process.env.SMTP_USER!,
      replyTo: opts.replyTo,
    },
    opts,
    'platform_smtp',
  );
}

export type SchoolEmailEvent = 'password_reset' | 'fee_receipt' | 'absent_alert' | 'general';

export async function sendMailForSchool(
  schoolId: string | undefined,
  opts: {
    to: string;
    subject: string;
    text: string;
    html?: string;
    event?: SchoolEmailEvent;
  },
): Promise<MailResult> {
  if (schoolId) {
    const config = await prisma.schoolEmailConfig.findUnique({
      where: { schoolId },
      include: { school: { select: { name: true, email: true } } },
    });

    if (config && config.enabled) {
      if (opts.event === 'password_reset' && !config.notifyPasswordReset) {
        return { sent: false, reason: 'EVENT_DISABLED_FOR_SCHOOL' };
      }
      if (opts.event === 'fee_receipt' && !config.notifyFeeReceipt) {
        return { sent: false, reason: 'EVENT_DISABLED_FOR_SCHOOL' };
      }
      if (opts.event === 'absent_alert' && !config.notifyAbsentAlert) {
        return { sent: false, reason: 'EVENT_DISABLED_FOR_SCHOOL' };
      }

      try {
        const pass = decryptSecret(config.smtpPassEncrypted);
        return await sendMailWithConfig(
          {
            host: config.smtpHost,
            port: config.smtpPort,
            user: config.smtpUser,
            pass,
            fromName: config.fromName || config.school.name,
            fromEmail: config.fromEmail,
            replyTo: config.replyToEmail || config.school.email || config.fromEmail,
          },
          opts,
          'school_smtp',
        );
      } catch (err) {
        return {
          sent: false,
          source: 'school_smtp',
          reason: err instanceof Error ? err.message : 'DECRYPT_FAILED',
        };
      }
    }

    const school = await prisma.school.findUnique({
      where: { id: schoolId },
      select: { name: true, email: true },
    });
    return sendMailIfConfigured({
      ...opts,
      fromName: school?.name ? `${school.name} via WavesEdu` : undefined,
      replyTo: school?.email || undefined,
    });
  }

  return sendMailIfConfigured(opts);
}
