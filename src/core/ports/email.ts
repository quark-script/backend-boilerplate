/** Every email the app can send, with the props its template needs. */
export interface EmailTemplates {
  'verify-email': { name: string; url: string };
  'reset-password': { name: string; url: string };
  'project-created': { projectName: string; url: string };
}

export type EmailTemplate = keyof EmailTemplates;

export type EmailMessage = {
  [K in EmailTemplate]: { to: string; template: K; props: EmailTemplates[K] };
}[EmailTemplate];

export interface EmailSender {
  send(message: EmailMessage): Promise<void>;
}
