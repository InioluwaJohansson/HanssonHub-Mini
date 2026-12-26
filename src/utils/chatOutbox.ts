import { getData, saveData, STORES } from './db';

const OUTBOX_STORE_KEY = 'chat_failed_outbox';

export interface QueuedOutgoingMessage {
  tempId: string;
  chatId: string;
  content: string;
  type: number;
  uiType: 'text' | 'image' | 'video' | 'audio' | 'file';
  attachments: any[];
  replyToMessageId?: number;
  replyTo?: any;
  sentAt: string;
  time: string;
  createdAt: number;
}

export const getQueuedMessages = async (): Promise<QueuedOutgoingMessage[]> => {
  try {
    const record: any = await getData(STORES.SETTINGS, OUTBOX_STORE_KEY);
    const items = record?.items;
    if (!Array.isArray(items)) return [];
    return items.filter(
      (item): item is QueuedOutgoingMessage =>
        Boolean(item && typeof item === 'object' && item.tempId && item.chatId)
    );
  } catch {
    return [];
  }
};

export const getQueuedMessagesForChat = async (
  chatId: string | number
): Promise<QueuedOutgoingMessage[]> => {
  const all = await getQueuedMessages();
  const target = String(chatId);
  return all.filter((item) => String(item.chatId) === target);
};

export const enqueueFailedMessage = async (
  item: QueuedOutgoingMessage
): Promise<void> => {
  try {
    const current = await getQueuedMessages();
    const filtered = current.filter((m) => String(m.tempId) !== String(item.tempId));
    filtered.push(item);
    filtered.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
    await saveData(STORES.SETTINGS, { key: OUTBOX_STORE_KEY, items: filtered });
  } catch (err) {
    console.warn('Failed to persist unsent message to outbox:', err);
  }
};

export const removeQueuedMessage = async (tempId: string): Promise<void> => {
  try {
    const current = await getQueuedMessages();
    const next = current.filter((m) => String(m.tempId) !== String(tempId));
    if (next.length !== current.length) {
      await saveData(STORES.SETTINGS, { key: OUTBOX_STORE_KEY, items: next });
    }
  } catch (err) {
    console.warn('Failed to remove message from outbox:', err);
  }
};

export const queuedMessageToDisplay = (item: QueuedOutgoingMessage) => ({
  id: item.tempId,
  text: item.content || '',
  time: item.time,
  sentAt: item.sentAt,
  isMe: true,
  senderName: 'You',
  type: item.uiType,
  attachments: item.attachments || [],
  replyMessageId: item.replyToMessageId,
  replyToMessageId: item.replyToMessageId,
  replyTo: item.replyTo,
  pending: false,
  error: true,
  status: 'failed',
  isQueuedOutbox: true,
});
