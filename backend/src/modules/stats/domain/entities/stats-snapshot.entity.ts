export interface LargestRoomMetric {
  name: string;
  userCount: number;
  messageCount: number;
}

export interface MostActiveUserMetric {
  username: string;
  messageCount: number;
}

export interface RoomBreakdownItem {
  roomId: string;
  onlineUsers: number;
  totalMessages: number;
}

export interface StatsSnapshotEntity {
  messagesPerMinute: number;
  largestRoom: LargestRoomMetric;
  mostActiveUser: MostActiveUserMetric;
  connectedUsersCount: number;
  totalMessagesRecorded: number;
  roomBreakdown: RoomBreakdownItem[];
  timestamp: string;
}
