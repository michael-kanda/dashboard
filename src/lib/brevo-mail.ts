// src/lib/brevo-mail.ts
// Versand einzelner E-Mails über Brevo (Monatsbericht, Warnungen an die Betreuer).
import * as Brevo from '@getbrevo/brevo';

const SENDER = process.env.BREVO_SYSTEM_EMAIL || 'status@datapeak.at';

export interface MailContent {
  subject: string;
  html: string;
  text: string;
  headers?: Record<string, string>;
}

export async function sendBrevoMail(to: string, mail: MailContent): Promise<void> {
  if (!process.env.BREVO_API_KEY) throw new Error('BREVO_API_KEY fehlt');
  const api = new Brevo.TransactionalEmailsApi();
  api.setApiKey(Brevo.TransactionalEmailsApiApiKeys.apiKey, process.env.BREVO_API_KEY);
  const message = new Brevo.SendSmtpEmail();
  message.sender = { email: SENDER, name: 'DataPeak' };
  message.to = [{ email: to }];
  message.subject = mail.subject;
  message.htmlContent = mail.html;
  message.textContent = mail.text;
  if (mail.headers) message.headers = mail.headers;
  await api.sendTransacEmail(message);
}
