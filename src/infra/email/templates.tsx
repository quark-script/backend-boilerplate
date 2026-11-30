import type { ReactElement, ReactNode } from 'react';
import { Body, Button, Container, Heading, Html, Preview, render, Text } from 'react-email';
import type { EmailMessage, EmailTemplates } from '../../core/ports';

function Layout({
  preview,
  title,
  children,
}: {
  preview: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <Html>
      <Preview>{preview}</Preview>
      <Body style={{ fontFamily: 'Helvetica, Arial, sans-serif', backgroundColor: '#f6f7f9' }}>
        <Container style={{ backgroundColor: '#ffffff', padding: '32px', maxWidth: '520px' }}>
          <Heading as="h2">{title}</Heading>
          {children}
        </Container>
      </Body>
    </Html>
  );
}

const action = (url: string, label: string) => (
  <Button href={url} style={{ backgroundColor: '#111827', color: '#ffffff', padding: '12px 20px' }}>
    {label}
  </Button>
);

type Template<K extends keyof EmailTemplates> = (props: EmailTemplates[K]) => {
  subject: string;
  element: ReactElement;
};

const templates: { [K in keyof EmailTemplates]: Template<K> } = {
  'verify-email': ({ name, url }) => ({
    subject: 'Verify your email address',
    element: (
      <Layout preview="Confirm your email address" title={`Welcome, ${name}`}>
        <Text>Please confirm your email address to activate your account.</Text>
        {action(url, 'Verify email')}
      </Layout>
    ),
  }),
  'reset-password': ({ name, url }) => ({
    subject: 'Reset your password',
    element: (
      <Layout preview="Reset your password" title={`Hi ${name}`}>
        <Text>We received a request to reset your password. The link expires in one hour.</Text>
        {action(url, 'Reset password')}
        <Text>If you did not request this, you can ignore this email.</Text>
      </Layout>
    ),
  }),
  'project-created': ({ projectName, url }) => ({
    subject: `Project "${projectName}" created`,
    element: (
      <Layout preview="Your project is ready" title="Project created">
        <Text>Your project "{projectName}" is ready.</Text>
        {action(url, 'Open project')}
      </Layout>
    ),
  }),
};

export async function renderEmail(message: EmailMessage) {
  const template = templates[message.template] as Template<typeof message.template>;
  const { subject, element } = template(message.props as never);
  const [html, text] = await Promise.all([render(element), render(element, { plainText: true })]);
  return { subject, html, text };
}
