export const CHAT_INTEGRATION_EVENTS = {
  MESSAGE_SENT: 'chat.message.sent',
  USER_CONNECTED: 'chat.user.connected',
  USER_DISCONNECTED: 'chat.user.disconnected',
  ROOM_JOINED: 'chat.room.joined',
  ROOM_LEFT: 'chat.room.left',
  ROOM_CREATED: 'chat.room.created',
} as const;

export interface ChatMessageSentEvent {
  messageId: string;
  seq: number;
  roomId: string;
  sender: string;
  type: 'text' | 'system';
  timestamp: number;
}

export interface ChatUserConnectedEvent {
  socketId: string;
  username: string;
  isAdmin: boolean;
  timestamp: number;
}

export interface ChatUserDisconnectedEvent {
  socketId: string;
  username: string;
  lastRoomId: string | null;
  timestamp: number;
}

export interface ChatRoomJoinedEvent {
  socketId: string;
  username: string;
  roomId: string;
  roomName?: string;
  previousRoomId: string | null;
  timestamp: number;
}

export interface ChatRoomLeftEvent {
  socketId: string;
  username: string;
  roomId: string;
  timestamp: number;
}

export interface ChatRoomCreatedEvent {
  roomId: string;
  name: string;
  createdBy: string;
  timestamp: number;
}
