export enum MessageType {
  Text = 0,
  Image = 1,
  Video = 2,
  Audio = 3,
  File = 4
}

export interface CreateDirectChatDto {
  recipientPersonId: number;
}

export interface CreateGroupChatDto {
  name: string;
  description?: string;
  imageUrl?: File;
  participantPersonIds: number[];
}

export interface UpdateGroupChatDto {
  name: string;
  description?: string;
  imageUrl?: string;
}

export interface AddParticipantsDto {
  personIds: number[];
}

export interface RemoveParticipantDto {
  personId: number;
}

// Attachments payload when sending message
export interface MessageAttachmentDto {
  fileName: string;
  filePath: File;
  contentType: string;
  fileSize: number;
  thumbnailPath?: string;
  type?: MessageType;
}

export interface SendMessageDto {
  chatId: number;
  content?: string;
  type: MessageType;
  replyToMessageId?: number | null;
  attachments: MessageAttachmentDto[];
}

export interface ChatParticipantDto {
  personId: number;
  fullName: string;
  profileImageUrl?: string;
  isAdmin: boolean;
  isOnline: boolean;
}

export interface GetMessageAttachmentDto {
  fileId?: string;
  fileName: string;
  fileUrl?: string;
  filePath?: string;
  contentType: string;
  fileSize: number;
  thumbnailPath?: string;
}

export interface MessageDto {
  id: number;
  chatId: number;
  senderPersonId: number;
  senderName: string;
  senderProfileImage?: string;
  content?: string;
  type: MessageType;
  replyMessageId?: number | null;
  replyToMessageId?: number | null;
  isEdited: boolean;
  isDeleted: boolean;
  sentAt: Date | string;
  attachments: GetMessageAttachmentDto[];
}

export interface ChatDto {
  id: number;
  name?: string;
  description?: string;
  isGroup: boolean;
  imageUrl?: string;
  createdAt: Date | string;
  participants: ChatParticipantDto[];
  lastMessage?: MessageDto;
  unreadCount: number;
}

export interface RealtimeMessageDto {
  messageId: number;
  chatId: number;
  senderPersonId: number;
  senderName: string;
  content?: string;
  type: MessageType;
  replyMessageId?: number | null;
  replyToMessageId?: number | null;
  sentAt: Date | string;
  attachments: MessageAttachmentDto[];
}

export interface TypingDto {
  chatId: number;
  personId: number;
  name: string;
  isTyping: boolean;
}

export interface ReadReceiptDto {
  chatId: number;
  personId: number;
  readAt: Date | string;
}

export interface PresenceDto {
  personId: number;
  isOnline: boolean;
}

export interface MessageQueryDto {
  chatId: number;
  page: number;
  pageSize: number;
}

export enum CallStatus {
  Ringing = 1,
  Connected = 2,
  Ended = 3,
  Missed = 4,
  Rejected = 5
}

export enum CallParticipantStatus {
  Ringing = 0,
  Connected = 1,
  Declined = 2,
  Left = 3,
  Missed = 4
}

export interface CallParticipantDto {
  personId: number;
  status: CallParticipantStatus;
  joinedAt?: string | Date;
  leftAt?: string | Date;
}

export interface CallDto {
  id: number;
  chatId: number;
  callerPersonId: number;
  type: number; // 1 = Audio, 2 = Video
  status: CallStatus;
  startedAt: string | Date;
  endedAt?: string | Date;
  participants: CallParticipantDto[];
}
