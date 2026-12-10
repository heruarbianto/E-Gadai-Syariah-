import { EmailVerificationClient } from "./EmailVerificationClient";

interface EmailVerificationPageProps {
  searchParams: Promise<{ token?: string }>;
}

export default async function EmailVerificationPage({ searchParams }: EmailVerificationPageProps) {
  const resolvedSearchParams = await searchParams;
  const token = resolvedSearchParams.token ?? null;

  return <EmailVerificationClient token={token} />;
}