import { InviteCardWidget } from '~/widgets/invite-card';

type InvitePageProps = {
  params: Promise<{ token: string }>;
};

export default async function InvitePage({ params }: InvitePageProps) {
  const { token } = await params;

  return <InviteCardWidget token={token} />;
}
