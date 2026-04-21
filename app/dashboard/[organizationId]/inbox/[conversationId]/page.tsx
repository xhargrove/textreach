import { notFound } from "next/navigation";
import { alertErrorClass } from "@/app/dashboard/ui";
import { InboxThreadClient } from "../inbox-thread-client";
import {
  fetchOrgConversationThread,
  fetchOrgReplyPhoneChoices,
} from "../load-inbox-data";

export default async function InboxConversationPage({
  params,
}: {
  params: Promise<{ organizationId: string; conversationId: string }>;
}) {
  const { organizationId, conversationId } = await params;

  const [thread, phones] = await Promise.all([
    fetchOrgConversationThread(organizationId, conversationId, {}),
    fetchOrgReplyPhoneChoices(organizationId),
  ]);

  if (!thread.ok) {
    if (thread.status === 404) {
      notFound();
    }
    return (
      <div className={alertErrorClass} role="alert">
        {thread.error}
      </div>
    );
  }

  const phoneChoices = phones.ok ? phones.data.phoneNumbers : [];
  const phonesError = phones.ok ? null : phones.error;

  const initial = {
    ok: true as const,
    conversation: thread.data.conversation,
    messages: thread.data.messages,
    nextOlderCursor: thread.data.nextOlderCursor,
    phoneChoices,
    phonesError,
  };

  return (
    <InboxThreadClient
      key={thread.data.conversation.updatedAt}
      organizationId={organizationId}
      conversationId={conversationId}
      initial={initial}
    />
  );
}
