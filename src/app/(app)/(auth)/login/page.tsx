// src/app/(app)/(auth)/login/page.tsx
import { headers } from 'next/headers';
import { accessRequestHrefFor } from '@/lib/site-hosts';
import LoginForm from './LoginForm';

interface LoginPageProps {
  searchParams?: Promise<{
    callbackUrl?: string | string[];
  }>;
}

function getSafeCallbackUrl(value: string | string[] | undefined) {
  const callbackUrl = Array.isArray(value) ? value[0] : value;
  return callbackUrl?.startsWith('/') && !callbackUrl.startsWith('//') ? callbackUrl : '/';
}

export default async function LoginPage(props: LoginPageProps) {
  const searchParams = await props.searchParams;
  const host = (await headers()).get('host');
  return (
    <LoginForm
      callbackUrl={getSafeCallbackUrl(searchParams?.callbackUrl)}
      accessRequestHref={accessRequestHrefFor(host)}
    />
  );
}
