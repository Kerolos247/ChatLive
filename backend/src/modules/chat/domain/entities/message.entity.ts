export type MessageType = 'text' | 'system';

export interface MessageEntity {
  id: string;
  seq: number;
  roomId: string;
  sender: string;
  content: string;
  type: MessageType;
  isAdmin?: boolean;
  createdAt: Date;
}

export interface CreateMessageInput {
  roomId: string;
  sender: string;
  content: string;
  type: MessageType;
  isAdmin?: boolean;
}
