'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Socket } from 'socket.io-client';
import {
  Activity,
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Lock,
  LogOut,
  MessageCircle,
  MessageSquare,
  Plus,
  RefreshCw,
  Search,
  Send,
  Shield,
  UserMinus,
  UserPlus,
  Users,
  VolumeX,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import {
  apiFetch,
  clearCachedUser,
  getCachedUser,
  LOGOUT_SYNC_KEY,
  logoutUser,
  saveCachedUser,
} from '@/lib/auth';
import { createChatSocket } from '@/lib/socket';
import {
  AuthUser,
  ChatMessage,
  ChatRoomView,
  FriendProfile,
  FriendRequestView,
  FriendsOverview,
  RoomMemberProfile,
  RoomModerationState,
} from '@/types/chat';
import FindPeopleModal from './FindPeopleModal';
import GroupMembersModal from './GroupMembersModal';
import NewGroupModal from './NewGroupModal';

type ConnectionState =
  | 'connected'
  | 'disconnected'
  | 'reconnecting'
  | 'simulated_offline';

interface ToastBanner {
  id: number;
  type: 'info' | 'warning' | 'error' | 'success';
  title: string;
  message: string;
}

const LAST_SEQ_STORAGE_KEY = 'cs425_last_seq_by_room_v2';

function readStoredSeqMap(): Record<string, number> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(LAST_SEQ_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Record<string, number>) : {};
  } catch {
    return {};
  }
}

function writeStoredSeqMap(map: Record<string, number>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LAST_SEQ_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage errors
  }
}

function mergeMessages(
  existing: ChatMessage[],
  incoming: ChatMessage[],
): ChatMessage[] {
  const byKey = new Map<string, ChatMessage>();
  for (const msg of existing) {
    byKey.set(`${msg.roomId}:${msg.seq}`, msg);
  }
  for (const msg of incoming) {
    byKey.set(`${msg.roomId}:${msg.seq}`, msg);
  }
  return Array.from(byKey.values()).sort((a, b) => a.seq - b.seq);
}

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return '';
  }
}

function formatRelativeLastSeen(iso: string | null): string {
  if (!iso) return 'Offline';
  const diffMs = Date.now() - new Date(iso).getTime();
  if (Number.isNaN(diffMs) || diffMs < 60_000) return 'Last seen just now';
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 60) return `Last seen ${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `Last seen ${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `Last seen ${days}d ago`;
}

function getDmPartner(
  room: ChatRoomView,
  currentUserId: string,
): RoomMemberProfile | null {
  if (room.type !== 'dm') return null;
  return (
    room.memberProfiles.find((m) => m.userId !== currentUserId) ??
    room.memberProfiles[0] ??
    null
  );
}

export default function ChatWorkspace() {
  const router = useRouter();
  const socketRef = useRef<Socket | null>(null);
  const activeRoomRef = useRef<string | null>(null);
  const lastSeqMapRef = useRef<Record<string, number>>({});
  const simulatedOfflineRef = useRef<boolean>(false);
  const isReconnectingRef = useRef<boolean>(false);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isTypingRef = useRef<boolean>(false);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [connectionState, setConnectionState] =
    useState<ConnectionState>('disconnected');

  const [rooms, setRooms] = useState<ChatRoomView[]>([]);
  const [onlineUserIds, setOnlineUserIds] = useState<Set<string>>(new Set());
  const [friendsOverview, setFriendsOverview] = useState<FriendsOverview>({
    friends: [],
    incomingRequests: [],
    outgoingRequests: [],
  });

  const [activeRoomId, setActiveRoomId] = useState<string | null>(null);
  const [messagesByRoom, setMessagesByRoom] = useState<
    Record<string, ChatMessage[]>
  >({});
  const [lastSeqByRoom, setLastSeqByRoom] = useState<Record<string, number>>(
    {},
  );
  const [unreadCounts, setUnreadCounts] = useState<Record<string, number>>({});
  const [typingUsersByRoom, setTypingUsersByRoom] = useState<
    Record<string, string[]>
  >({});
  const [moderationByRoom, setModerationByRoom] = useState<
    Record<string, RoomModerationState>
  >({});
  const [isMutedInActiveRoom, setIsMutedInActiveRoom] = useState(false);

  const [sidebarTab, setSidebarTab] = useState<'chats' | 'friends'>('chats');
  const [showFindPeople, setShowFindPeople] = useState(false);
  const [showNewGroup, setShowNewGroup] = useState(false);
  const [showGroupMembers, setShowGroupMembers] = useState(false);

  const [draft, setDraft] = useState('');
  const [rateLimitCooldownMs, setRateLimitCooldownMs] = useState(0);
  const [toasts, setToasts] = useState<ToastBanner[]>([]);

  const pushToast = useCallback(
    (
      type: ToastBanner['type'],
      title: string,
      message: string,
      durationMs = 5000,
    ) => {
      const id = Date.now() + Math.floor(Math.random() * 1000);
      setToasts((prev) => [...prev.slice(-3), { id, type, title, message }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, durationMs);
    },
    [],
  );

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const updateRoomLastSeq = useCallback((roomId: string, seq: number) => {
    if (!roomId || !Number.isFinite(seq)) return;
    const current = lastSeqMapRef.current[roomId] ?? 0;
    if (seq > current) {
      const updated = { ...lastSeqMapRef.current, [roomId]: seq };
      lastSeqMapRef.current = updated;
      setLastSeqByRoom(updated);
      writeStoredSeqMap(updated);
    }
  }, []);

  const refreshFriendsFromApi = useCallback(async () => {
    try {
      const data = await apiFetch<FriendsOverview>('/api/friends');
      setFriendsOverview((prev) => {
        const onlineLookup = new Map(
          prev.friends.map((f) => [f.userId, f.isOnline]),
        );
        return {
          ...data,
          friends: data.friends.map((f) => ({
            ...f,
            isOnline: onlineLookup.get(f.userId) ?? f.isOnline,
          })),
        };
      });
    } catch {
      // Ignore transient refresh error
    }
  }, []);

  useEffect(() => {
    const stored = readStoredSeqMap();
    lastSeqMapRef.current = stored;
    setLastSeqByRoom(stored);
  }, []);

  useEffect(() => {
    if (rateLimitCooldownMs <= 0) return;
    const timer = setInterval(() => {
      setRateLimitCooldownMs((prev) => Math.max(0, prev - 100));
    }, 100);
    return () => clearInterval(timer);
  }, [rateLimitCooldownMs]);

  // Cross-tab logout synchronization via storage event
  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (event.key === LOGOUT_SYNC_KEY) {
        simulatedOfflineRef.current = true;
        socketRef.current?.disconnect();
        clearCachedUser();
        router.replace('/login');
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, [router]);

  // Verify HttpOnly cookie session via GET /api/auth/me, then connect Socket.IO with credentials
  useEffect(() => {
    let cancelled = false;
    let activeSocket: Socket | null = null;

    const cached = getCachedUser();
    if (cached) {
      setCurrentUser(cached);
    }

    const bootstrapSession = async () => {
      try {
        const { user } = await apiFetch<{ user: AuthUser }>('/api/auth/me');
        if (cancelled) return;
        setCurrentUser(user);
        saveCachedUser(user);
        setAuthChecked(true);
      } catch {
        if (cancelled) return;
        clearCachedUser();
        router.replace('/login');
        return;
      }

      const socket = createChatSocket();
      activeSocket = socket;
      socketRef.current = socket;

      socket.on('connect', () => {
        setConnectionState('connected');
      });

      socket.on('disconnect', () => {
        if (simulatedOfflineRef.current) {
          setConnectionState('simulated_offline');
        } else {
          setConnectionState('reconnecting');
          isReconnectingRef.current = true;
        }
      });

      socket.io.on('reconnect_attempt', () => {
        if (!simulatedOfflineRef.current) {
          setConnectionState('reconnecting');
          isReconnectingRef.current = true;
        }
      });

      socket.on(
        'authenticated',
        (payload: {
          user: AuthUser;
          rooms: ChatRoomView[];
          friendsOverview: FriendsOverview;
          onlineUserIds?: string[];
        }) => {
          setCurrentUser(payload.user);
          saveCachedUser(payload.user);
          setRooms(payload.rooms);
          setFriendsOverview(payload.friendsOverview);
          if (payload.onlineUserIds) {
            setOnlineUserIds(new Set(payload.onlineUserIds));
          }

          const currentRoom = activeRoomRef.current;
          if (currentRoom && isReconnectingRef.current) {
            const lastSeq = lastSeqMapRef.current[currentRoom] ?? 0;
            socket.emit('joinRoom', { roomId: currentRoom });
            socket.emit('syncMessages', { roomId: currentRoom, lastSeq });
            isReconnectingRef.current = false;
          }
        },
      );

      // Global lightweight online/offline broadcast for Find People directory
      socket.on(
        'userPresenceUpdate',
        (payload: { userId: string; isOnline: boolean }) => {
          setOnlineUserIds((prev) => {
            const next = new Set(prev);
            if (payload.isOnline) {
              next.add(payload.userId);
            } else {
              next.delete(payload.userId);
            }
            return next;
          });
        },
      );

      socket.on('authError', (payload: { message: string }) => {
        clearCachedUser();
        pushToast('error', 'Session Expired', payload.message);
        router.replace('/login');
      });

      // Real-time Friend Presence (ONLY for accepted friends)
      socket.on(
        'friendPresenceUpdate',
        (payload: {
          userId: string;
          isOnline: boolean;
          lastSeenAt: string | null;
        }) => {
          setFriendsOverview((prev) => ({
            ...prev,
            friends: prev.friends.map((f) =>
              f.userId === payload.userId
                ? {
                    ...f,
                    isOnline: payload.isOnline,
                    lastSeenAt: payload.lastSeenAt ?? f.lastSeenAt,
                  }
                : f,
            ),
          }));

          setRooms((prev) =>
            prev.map((room) => ({
              ...room,
              memberProfiles: room.memberProfiles.map((m) =>
                m.userId === payload.userId
                  ? {
                      ...m,
                      isOnline: payload.isOnline,
                      lastSeenAt: payload.lastSeenAt ?? m.lastSeenAt,
                    }
                  : m,
              ),
            })),
          );
        },
      );

      // Real-time Friend Requests
      socket.on('friendRequestReceived', (req: FriendRequestView) => {
        setFriendsOverview((prev) => {
          if (
            prev.incomingRequests.some((r) => r.friendshipId === req.friendshipId)
          ) {
            return prev;
          }
          return {
            ...prev,
            incomingRequests: [req, ...prev.incomingRequests],
          };
        });
        pushToast(
          'info',
          'New Friend Request',
          `${req.displayName} (@${req.username}) wants to be your friend.`,
          6000,
        );
      });

      socket.on(
        'friendRequestAccepted',
        (payload: { friendshipId: string; friend: FriendProfile }) => {
          setFriendsOverview((prev) => {
            const exists = prev.friends.some(
              (f) => f.userId === payload.friend.userId,
            );
            return {
              friends: exists
                ? prev.friends
                : [payload.friend, ...prev.friends],
              incomingRequests: prev.incomingRequests.filter(
                (r) => r.friendshipId !== payload.friendshipId,
              ),
              outgoingRequests: prev.outgoingRequests.filter(
                (r) => r.friendshipId !== payload.friendshipId,
              ),
            };
          });
          pushToast(
            'success',
            'New Friend Connected',
            `You and ${payload.friend.displayName} are now friends!`,
            5000,
          );
        },
      );

      socket.on(
        'friendRemoved',
        (payload: { friendshipId: string; userIdA: string; userIdB: string }) => {
          setFriendsOverview((prev) => ({
            friends: prev.friends.filter(
              (f) => f.friendshipId !== payload.friendshipId,
            ),
            incomingRequests: prev.incomingRequests.filter(
              (r) => r.friendshipId !== payload.friendshipId,
            ),
            outgoingRequests: prev.outgoingRequests.filter(
              (r) => r.friendshipId !== payload.friendshipId,
            ),
          }));
        },
      );

      // Real-time Private Rooms (DMs & Invite-Only Groups)
      socket.on('roomUpserted', (payload: { room: ChatRoomView }) => {
        setRooms((prev) => {
          const idx = prev.findIndex((r) => r.roomId === payload.room.roomId);
          if (idx >= 0) {
            const copy = [...prev];
            copy[idx] = payload.room;
            return copy;
          }
          return [payload.room, ...prev];
        });
      });

      socket.on('roomUpdated', (payload: { room: ChatRoomView }) => {
        setRooms((prev) =>
          prev.map((r) =>
            r.roomId === payload.room.roomId ? payload.room : r,
          ),
        );
      });

      socket.on(
        'removedFromRoom',
        (payload: { roomId: string; reason: string }) => {
          setRooms((prev) => prev.filter((r) => r.roomId !== payload.roomId));
          if (activeRoomRef.current === payload.roomId) {
            activeRoomRef.current = null;
            setActiveRoomId(null);
          }
          pushToast('warning', 'Removed from Group', payload.reason, 6000);
        },
      );

      socket.on(
        'roomHistory',
        (payload: {
          roomId: string;
          room: ChatRoomView;
          messages: ChatMessage[];
          latestSeq: number;
          moderationState: RoomModerationState;
          isMuted: boolean;
        }) => {
          activeRoomRef.current = payload.roomId;
          setActiveRoomId(payload.roomId);
          setIsMutedInActiveRoom(payload.isMuted);
          setModerationByRoom((prev) => ({
            ...prev,
            [payload.roomId]: payload.moderationState,
          }));
          setUnreadCounts((prev) => {
            if (!prev[payload.roomId]) return prev;
            const next = { ...prev };
            delete next[payload.roomId];
            return next;
          });
          setRooms((prev) => {
            const exists = prev.some((r) => r.roomId === payload.room.roomId);
            return exists
              ? prev.map((r) =>
                  r.roomId === payload.room.roomId ? payload.room : r,
                )
              : [payload.room, ...prev];
          });
          setMessagesByRoom((prev) => ({
            ...prev,
            [payload.roomId]: mergeMessages(
              prev[payload.roomId] ?? [],
              payload.messages,
            ),
          }));
          updateRoomLastSeq(payload.roomId, payload.latestSeq);
        },
      );

      socket.on('newMessage', (message: ChatMessage) => {
        setMessagesByRoom((prev) => ({
          ...prev,
          [message.roomId]: mergeMessages(prev[message.roomId] ?? [], [message]),
        }));
        updateRoomLastSeq(message.roomId, message.seq);
      });

      socket.on(
        'roomMessageNotification',
        (payload: {
          roomId: string;
          roomType: 'dm' | 'group';
          roomName: string;
          sender: string;
          content: string;
        }) => {
          setUnreadCounts((prev) => ({
            ...prev,
            [payload.roomId]: (prev[payload.roomId] ?? 0) + 1,
          }));
          const title =
            payload.roomType === 'dm'
              ? `Message from ${payload.sender}`
              : `${payload.sender} in ${payload.roomName}`;
          pushToast('info', title, payload.content.slice(0, 80), 5000);
        },
      );

      socket.on(
        'missedMessages',
        (payload: {
          roomId: string;
          messages: ChatMessage[];
          latestSeq: number;
        }) => {
          if (payload.messages.length > 0) {
            setMessagesByRoom((prev) => ({
              ...prev,
              [payload.roomId]: mergeMessages(
                prev[payload.roomId] ?? [],
                payload.messages,
              ),
            }));
            updateRoomLastSeq(payload.roomId, payload.latestSeq);
            pushToast(
              'success',
              'State Recovery Complete',
              `Synced ${payload.messages.length} missed message(s) up to seq #${payload.latestSeq}.`,
              6000,
            );
          } else {
            pushToast(
              'info',
              'State Synchronized',
              `Conversation is up to date (seq #${payload.latestSeq}).`,
              3500,
            );
          }
        },
      );

      socket.on(
        'userTyping',
        (payload: {
          roomId: string;
          username: string;
          displayName: string;
          isTyping: boolean;
        }) => {
          const label = payload.displayName || payload.username;
          setTypingUsersByRoom((prev) => {
            const list = prev[payload.roomId] ?? [];
            const next = payload.isTyping
              ? list.includes(label)
                ? list
                : [...list, label]
              : list.filter((u) => u !== label);
            return { ...prev, [payload.roomId]: next };
          });
        },
      );

      socket.on(
        'rateLimitExceeded',
        (payload: { message: string; retryAfterMs: number }) => {
          setRateLimitCooldownMs(payload.retryAfterMs);
          pushToast('warning', 'Rate Limit (2 msg/sec)', payload.message, 4000);
        },
      );

      socket.on('userMutedError', (payload: { message: string }) => {
        setIsMutedInActiveRoom(true);
        pushToast('error', 'Muted in Group', payload.message);
      });

      socket.on(
        'userMutedStatus',
        (payload: { roomId: string; isMuted: boolean }) => {
          if (activeRoomRef.current === payload.roomId) {
            setIsMutedInActiveRoom(payload.isMuted);
          }
          pushToast(
            payload.isMuted ? 'warning' : 'success',
            payload.isMuted ? 'You were Muted' : 'You were Unmuted',
            payload.isMuted
              ? 'A group admin muted you in this chat.'
              : 'A group admin unmuted you. You can message again.',
          );
        },
      );

      socket.on('moderationStateUpdate', (state: RoomModerationState) => {
        setModerationByRoom((prev) => ({ ...prev, [state.roomId]: state }));
      });

      socket.on('joinRoomError', (payload: { message: string }) => {
        pushToast('error', 'Access Denied', payload.message);
      });
      socket.on('roomError', (payload: { message: string }) => {
        pushToast('error', 'Room Error', payload.message);
      });
      socket.on('adminError', (payload: { message: string }) => {
        pushToast('error', 'Moderation Error', payload.message);
      });
      socket.on('messageError', (payload: { message: string }) => {
        pushToast('error', 'Message Error', payload.message);
      });

      socket.connect();
    };

    void bootstrapSession();

    return () => {
      cancelled = true;
      if (activeSocket) {
        activeSocket.removeAllListeners();
        activeSocket.disconnect();
      }
    };
  }, [pushToast, router, updateRoomLastSeq]);

  const activeMessages = useMemo(
    () => (activeRoomId ? messagesByRoom[activeRoomId] ?? [] : []),
    [activeRoomId, messagesByRoom],
  );

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeMessages.length, activeRoomId]);

  const joinRoom = useCallback(
    (roomId: string) => {
      const socket = socketRef.current;
      if (!socket || !socket.connected) {
        pushToast('warning', 'Offline', 'Reconnect first to open a conversation.');
        return;
      }
      if (
        activeRoomRef.current &&
        activeRoomRef.current !== roomId &&
        isTypingRef.current
      ) {
        socket.emit('typingStop', { roomId: activeRoomRef.current });
        isTypingRef.current = false;
      }
      socket.emit('joinRoom', { roomId });
    },
    [pushToast],
  );

  const handleStartDm = useCallback(
    (friendUserId: string) => {
      const socket = socketRef.current;
      if (!socket || !socket.connected) {
        pushToast('warning', 'Offline', 'Reconnect first to start a DM.');
        return;
      }
      socket.emit('startDirectMessage', { friendUserId });
      setSidebarTab('chats');
    },
    [pushToast],
  );

  const handleCreateGroup = useCallback(
    (name: string, memberIds: string[]) => {
      const socket = socketRef.current;
      if (!socket || !socket.connected) {
        pushToast('warning', 'Offline', 'Reconnect first to create a group.');
        return;
      }
      socket.emit('createGroup', { name, memberIds });
      setSidebarTab('chats');
    },
    [pushToast],
  );

  const handleRespondRequest = async (
    friendshipId: string,
    action: 'accept' | 'reject',
  ) => {
    try {
      await apiFetch(`/api/friends/requests/${friendshipId}`, {
        method: 'PATCH',
        body: JSON.stringify({ action }),
      });
      if (action === 'reject') {
        setFriendsOverview((prev) => ({
          ...prev,
          incomingRequests: prev.incomingRequests.filter(
            (r) => r.friendshipId !== friendshipId,
          ),
        }));
        pushToast('info', 'Request Declined', 'Friend request declined.');
      }
    } catch (err) {
      pushToast(
        'error',
        'Failed',
        err instanceof Error ? err.message : 'Could not respond to request',
      );
    }
  };

  const handleRemoveFriendOrCancel = async (
    friendshipId: string,
    label: string,
  ) => {
    try {
      await apiFetch(`/api/friends/${friendshipId}`, { method: 'DELETE' });
      pushToast('info', 'Updated', label);
    } catch (err) {
      pushToast(
        'error',
        'Failed',
        err instanceof Error ? err.message : 'Could not update friendship',
      );
    }
  };

  const handleToggleSimulateDisconnect = () => {
    const socket = socketRef.current;
    if (!socket) return;
    if (connectionState === 'connected') {
      simulatedOfflineRef.current = true;
      isReconnectingRef.current = true;
      socket.disconnect();
      setConnectionState('simulated_offline');
      pushToast(
        'warning',
        'Simulated Disconnect Active',
        `Disconnected at seq #${activeRoomId ? lastSeqMapRef.current[activeRoomId] ?? 0 : 0}. Have a friend message you, then click Reconnect & Sync!`,
        7000,
      );
    } else {
      simulatedOfflineRef.current = false;
      isReconnectingRef.current = true;
      setConnectionState('reconnecting');
      socket.connect();
    }
  };

  const handleDraftChange = (value: string) => {
    setDraft(value);
    const socket = socketRef.current;
    if (!socket || !socket.connected || !activeRoomId) return;

    if (value.trim().length > 0) {
      if (!isTypingRef.current) {
        isTypingRef.current = true;
        socket.emit('typingStart', { roomId: activeRoomId });
      }
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = setTimeout(() => {
        if (isTypingRef.current && socket.connected && activeRoomRef.current) {
          isTypingRef.current = false;
          socket.emit('typingStop', { roomId: activeRoomRef.current });
        }
      }, 2000);
    } else if (isTypingRef.current) {
      isTypingRef.current = false;
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      socket.emit('typingStop', { roomId: activeRoomId });
    }
  };

  const handleSendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    const socket = socketRef.current;
    const text = draft.trim();
    if (!text || !activeRoomId) return;
    if (!socket || !socket.connected) {
      pushToast('warning', 'Offline', 'Reconnect first to send messages.');
      return;
    }

    if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
    if (isTypingRef.current) {
      isTypingRef.current = false;
      socket.emit('typingStop', { roomId: activeRoomId });
    }

    socket.emit('sendMessage', { roomId: activeRoomId, content: text });
    setDraft('');
  };

  const handleLogout = () => {
    simulatedOfflineRef.current = true;
    socketRef.current?.disconnect();
    void logoutUser();
  };

  if (!authChecked || !currentUser) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-950 text-slate-400 text-sm">
        Connecting to your private workspace...
      </div>
    );
  }

  const activeRoom = rooms.find((r) => r.roomId === activeRoomId) ?? null;
  const activeDmPartner = activeRoom
    ? getDmPartner(activeRoom, currentUser.id)
    : null;
  const dmRooms = rooms.filter((r) => r.type === 'dm');
  const groupRooms = rooms.filter((r) => r.type === 'group');
  const activeTypingUsers = (
    activeRoomId ? typingUsersByRoom[activeRoomId] ?? [] : []
  ).filter((u) => u !== currentUser.displayName && u !== currentUser.username);
  const incomingCount = friendsOverview.incomingRequests.length;

  return (
    <div className="h-screen flex flex-col bg-slate-950 text-slate-100 overflow-hidden">
      {/* Top Header */}
      <header className="h-14 shrink-0 border-b border-slate-800 bg-slate-900/90 backdrop-blur px-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="h-8 w-8 rounded-lg bg-indigo-600/20 border border-indigo-500/40 flex items-center justify-center text-indigo-400 shrink-0">
            <MessageSquare className="h-4 w-4" />
          </div>
          <div className="flex items-center gap-2 truncate">
            <span className="font-bold text-sm text-white">ChatLive</span>
            <span className="text-xs px-2 py-0.5 rounded-full bg-slate-800 text-slate-200 border border-slate-700 truncate">
              {currentUser.displayName}{' '}
              <span className="text-slate-400">(@{currentUser.username})</span>
            </span>
            {currentUser.role === 'admin' && (
              <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40 shrink-0">
                <Shield className="h-3 w-3" />
                ADMIN
              </span>
            )}
          </div>
        </div>

        {/* Connection & State Recovery Controls */}
        <div className="flex items-center gap-2 shrink-0">
          <div
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border ${
              connectionState === 'connected'
                ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                : connectionState === 'simulated_offline'
                  ? 'bg-amber-500/10 text-amber-300 border-amber-500/30'
                  : 'bg-rose-500/10 text-rose-300 border-rose-500/30'
            }`}
          >
            {connectionState === 'connected' ? (
              <Wifi className="h-3.5 w-3.5" />
            ) : (
              <WifiOff className="h-3.5 w-3.5" />
            )}
            <span className="hidden sm:inline">
              {connectionState === 'connected'
                ? 'Connected'
                : connectionState === 'simulated_offline'
                  ? 'Simulated Offline'
                  : 'Reconnecting...'}
            </span>
          </div>

          <button
            onClick={handleToggleSimulateDisconnect}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
              connectionState === 'connected'
                ? 'bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border-amber-500/40'
                : 'bg-emerald-600 hover:bg-emerald-500 text-white border-emerald-500'
            }`}
          >
            {connectionState === 'connected' ? (
              <>
                <WifiOff className="h-3.5 w-3.5" />
                <span className="hidden md:inline">Simulate Disconnect</span>
              </>
            ) : (
              <>
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Reconnect &amp; Sync</span>
              </>
            )}
          </button>

          <Link
            href="/admin"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600/20 hover:bg-indigo-600/30 text-indigo-300 border border-indigo-500/40 transition-colors"
          >
            <Activity className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Live Stats</span>
          </Link>

          <button
            onClick={handleLogout}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-rose-900/50 text-slate-400 hover:text-rose-300 border border-slate-700"
            title="Sign out"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Main Layout */}
      <div className="flex-1 flex min-h-0">
        {/* Left Sidebar: Unified Conversations & Friends */}
        <aside className="w-76 shrink-0 border-r border-slate-800 bg-slate-900/50 flex flex-col">
          {/* Action Buttons */}
          <div className="p-3 border-b border-slate-800 flex gap-2">
            <button
              onClick={() => setShowFindPeople(true)}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white transition-colors"
            >
              <Search className="h-3.5 w-3.5" />
              Find People
            </button>
            <button
              onClick={() => setShowNewGroup(true)}
              className="inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors"
              title="Create Private Invite-Only Group"
            >
              <Plus className="h-3.5 w-3.5" />
              Group
            </button>
          </div>

          {/* Sidebar Tabs */}
          <div className="px-3 pt-2.5 pb-2 flex gap-1.5 border-b border-slate-800/80">
            <button
              onClick={() => setSidebarTab('chats')}
              className={`flex-1 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                sidebarTab === 'chats'
                  ? 'bg-slate-800 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Chats ({rooms.length})
            </button>
            <button
              onClick={() => setSidebarTab('friends')}
              className={`flex-1 py-1.5 rounded-lg text-xs font-semibold transition-colors inline-flex items-center justify-center gap-1.5 ${
                sidebarTab === 'friends'
                  ? 'bg-slate-800 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <span>Friends ({friendsOverview.friends.length})</span>
              {incomingCount > 0 && (
                <span className="px-1.5 py-0.2 rounded-full text-[10px] font-bold bg-rose-500 text-white">
                  {incomingCount}
                </span>
              )}
            </button>
          </div>

          {/* Sidebar Content */}
          <div className="flex-1 overflow-y-auto p-3 space-y-5">
            {sidebarTab === 'chats' ? (
              rooms.length === 0 ? (
                <div className="text-center py-10 px-3 space-y-2">
                  <Lock className="h-8 w-8 text-slate-600 mx-auto" />
                  <p className="text-xs font-semibold text-slate-300">
                    No private chats yet
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Click <strong>Find People</strong> to add friends, then start a 1-to-1 DM or create a private group.
                  </p>
                </div>
              ) : (
                <>
                  {/* Direct Messages */}
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-400 mb-2 flex items-center gap-1.5">
                      <Lock className="h-3 w-3" />
                      Direct Messages ({dmRooms.length})
                    </div>
                    {dmRooms.length === 0 ? (
                      <p className="text-[11px] text-slate-500 italic">
                        No DMs yet — open Friends tab to message a friend.
                      </p>
                    ) : (
                      <div className="space-y-1">
                        {dmRooms.map((dm) => {
                          const partner = getDmPartner(dm, currentUser.id);
                          const isActive = dm.roomId === activeRoomId;
                          const unread = unreadCounts[dm.roomId] ?? 0;
                          return (
                            <button
                              key={dm.roomId}
                              onClick={() => joinRoom(dm.roomId)}
                              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-left transition-colors ${
                                isActive
                                  ? 'bg-emerald-600/20 text-white border border-emerald-500/40'
                                  : 'text-slate-300 hover:bg-slate-800/70 border border-transparent'
                              }`}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <span
                                  className={`h-2.5 w-2.5 rounded-full shrink-0 ${
                                    partner?.isOnline
                                      ? 'bg-emerald-400'
                                      : 'bg-slate-600'
                                  }`}
                                />
                                <div className="truncate">
                                  <div className="text-xs font-semibold truncate">
                                    {partner?.displayName ?? 'Direct Message'}
                                  </div>
                                  <div className="text-[10px] text-slate-400 truncate">
                                    @{partner?.username ?? 'friend'}
                                  </div>
                                </div>
                              </div>
                              {unread > 0 && (
                                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-500 text-slate-950">
                                  {unread}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Private Groups */}
                  <div>
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-indigo-400 mb-2 flex items-center gap-1.5">
                      <Users className="h-3 w-3" />
                      Private Groups ({groupRooms.length})
                    </div>
                    {groupRooms.length === 0 ? (
                      <p className="text-[11px] text-slate-500 italic">
                        No private groups yet — click + Group above.
                      </p>
                    ) : (
                      <div className="space-y-1">
                        {groupRooms.map((grp) => {
                          const isActive = grp.roomId === activeRoomId;
                          const unread = unreadCounts[grp.roomId] ?? 0;
                          return (
                            <button
                              key={grp.roomId}
                              onClick={() => joinRoom(grp.roomId)}
                              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-left transition-colors ${
                                isActive
                                  ? 'bg-indigo-600/20 text-white border border-indigo-500/40'
                                  : 'text-slate-300 hover:bg-slate-800/70 border border-transparent'
                              }`}
                            >
                              <div className="flex items-center gap-2.5 min-w-0">
                                <Lock className="h-3.5 w-3.5 text-indigo-400 shrink-0" />
                                <div className="truncate">
                                  <div className="text-xs font-semibold truncate">
                                    {grp.name}
                                  </div>
                                  <div className="text-[10px] text-slate-400">
                                    {grp.memberProfiles.length} member(s)
                                  </div>
                                </div>
                              </div>
                              {unread > 0 && (
                                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-indigo-500 text-white">
                                  {unread}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </>
              )
            ) : (
              /* Friends & Requests Tab */
              <>
                {/* Incoming Friend Requests */}
                {friendsOverview.incomingRequests.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-rose-400">
                      Incoming Requests ({friendsOverview.incomingRequests.length})
                    </div>
                    {friendsOverview.incomingRequests.map((req) => (
                      <div
                        key={req.friendshipId}
                        className="rounded-xl border border-rose-500/30 bg-rose-950/20 p-2.5 space-y-2"
                      >
                        <div className="truncate">
                          <div className="text-xs font-semibold text-white truncate">
                            {req.displayName}
                          </div>
                          <div className="text-[11px] text-slate-400 truncate">
                            @{req.username}
                          </div>
                        </div>
                        <div className="flex gap-1.5">
                          <button
                            onClick={() =>
                              void handleRespondRequest(
                                req.friendshipId,
                                'accept',
                              )
                            }
                            className="flex-1 inline-flex items-center justify-center gap-1 py-1 rounded-lg text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-500 text-white"
                          >
                            <Check className="h-3 w-3" /> Accept
                          </button>
                          <button
                            onClick={() =>
                              void handleRespondRequest(
                                req.friendshipId,
                                'reject',
                              )
                            }
                            className="flex-1 py-1 rounded-lg text-[11px] font-semibold bg-slate-800 hover:bg-slate-700 text-slate-300"
                          >
                            Reject
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Accepted Friends with Real-Time Friend-Only Presence */}
                <div className="space-y-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Friends ({friendsOverview.friends.length})
                  </div>
                  {friendsOverview.friends.length === 0 ? (
                    <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-4 text-center space-y-2">
                      <UserPlus className="h-6 w-6 text-slate-600 mx-auto" />
                      <p className="text-xs text-slate-400">
                        No friends yet. Click <strong>Find People</strong> to search and add friends!
                      </p>
                    </div>
                  ) : (
                    friendsOverview.friends.map((friend) => (
                      <div
                        key={friend.userId}
                        className="rounded-xl border border-slate-800 bg-slate-950/70 p-2.5 flex items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            className={`h-2.5 w-2.5 rounded-full shrink-0 ${
                              friend.isOnline
                                ? 'bg-emerald-400 shadow-sm shadow-emerald-400/60'
                                : 'bg-slate-600'
                            }`}
                          />
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-white truncate">
                              {friend.displayName}
                            </div>
                            <div className="text-[10px] text-slate-400 truncate">
                              {friend.isOnline
                                ? 'Online now'
                                : formatRelativeLastSeen(friend.lastSeenAt)}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            onClick={() => handleStartDm(friend.userId)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 border border-emerald-500/30"
                            title={`Message ${friend.displayName}`}
                          >
                            <MessageCircle className="h-3 w-3" />
                            Chat
                          </button>
                          <button
                            onClick={() =>
                              void handleRemoveFriendOrCancel(
                                friend.friendshipId,
                                `Removed ${friend.displayName} from friends.`,
                              )
                            }
                            className="p-1 rounded-lg bg-slate-800 hover:bg-rose-900/50 text-slate-400 hover:text-rose-300"
                            title="Unfriend"
                          >
                            <UserMinus className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                {/* Outgoing Pending Requests */}
                {friendsOverview.outgoingRequests.length > 0 && (
                  <div className="space-y-1.5 pt-2 border-t border-slate-800">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-400 flex items-center gap-1">
                      <Clock className="h-3 w-3" />
                      Sent Requests ({friendsOverview.outgoingRequests.length})
                    </div>
                    {friendsOverview.outgoingRequests.map((req) => (
                      <div
                        key={req.friendshipId}
                        className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-slate-950/60 border border-slate-800 text-xs"
                      >
                        <span className="text-slate-300 truncate">
                          {req.displayName}{' '}
                          <span className="text-slate-500">@{req.username}</span>
                        </span>
                        <button
                          onClick={() =>
                            void handleRemoveFriendOrCancel(
                              req.friendshipId,
                              `Cancelled request to ${req.displayName}.`,
                            )
                          }
                          className="text-[10px] font-semibold text-rose-400 hover:underline shrink-0"
                        >
                          Cancel
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>

          <div className="p-3 border-t border-slate-800 text-[11px] text-slate-500 flex justify-between">
            <span>
              Seq: #{activeRoomId ? lastSeqByRoom[activeRoomId] ?? 0 : 0}
            </span>
            <span>Rate limit: 2 msg/s</span>
          </div>
        </aside>

        {/* Center Chat Area */}
        <main className="flex-1 flex flex-col min-w-0 bg-slate-950 relative">
          {/* Toasts */}
          {toasts.length > 0 && (
            <div className="absolute top-3 right-3 z-30 flex flex-col gap-2 max-w-sm w-full pointer-events-none">
              {toasts.map((toast) => (
                <div
                  key={toast.id}
                  className={`pointer-events-auto rounded-xl border p-3 shadow-xl backdrop-blur-md flex items-start gap-2.5 text-xs ${
                    toast.type === 'error'
                      ? 'bg-rose-950/90 border-rose-500/40 text-rose-100'
                      : toast.type === 'warning'
                        ? 'bg-amber-950/90 border-amber-500/40 text-amber-100'
                        : toast.type === 'success'
                          ? 'bg-emerald-950/90 border-emerald-500/40 text-emerald-100'
                          : 'bg-slate-900/95 border-indigo-500/40 text-slate-100'
                  }`}
                >
                  {toast.type === 'success' ? (
                    <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                  ) : (
                    <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                  )}
                  <div className="flex-1 min-w-0">
                    <div className="font-semibold">{toast.title}</div>
                    <div className="opacity-90 mt-0.5">{toast.message}</div>
                  </div>
                  <button
                    onClick={() => dismissToast(toast.id)}
                    className="opacity-70 hover:opacity-100"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Active Conversation Header */}
          <div className="h-13 shrink-0 border-b border-slate-800 px-5 flex items-center justify-between bg-slate-900/30">
            {activeRoom ? (
              activeRoom.type === 'dm' ? (
                <div className="flex items-center gap-2.5 min-w-0">
                  <span
                    className={`h-2.5 w-2.5 rounded-full shrink-0 ${
                      activeDmPartner?.isOnline
                        ? 'bg-emerald-400'
                        : 'bg-slate-600'
                    }`}
                  />
                  <Lock className="h-4 w-4 text-emerald-400 shrink-0" />
                  <div className="truncate">
                    <h2 className="font-semibold text-sm text-white truncate">
                      {activeDmPartner?.displayName ?? 'Direct Message'}
                    </h2>
                    <p className="text-[11px] text-slate-400">
                      {activeDmPartner?.isOnline
                        ? 'Online • Private 1-to-1 DM'
                        : `${formatRelativeLastSeen(activeDmPartner?.lastSeenAt ?? null)} • Private 1-to-1 DM`}
                    </p>
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-2.5 min-w-0">
                  <Lock className="h-4 w-4 text-indigo-400 shrink-0" />
                  <div className="truncate">
                    <h2 className="font-semibold text-sm text-white truncate">
                      {activeRoom.name}
                    </h2>
                    <p className="text-[11px] text-slate-400">
                      Private Invite-Only Group • {activeRoom.memberProfiles.length}{' '}
                      member(s)
                    </p>
                  </div>
                </div>
              )
            ) : (
              <div className="text-sm text-slate-400">
                Select a private conversation or find friends to start chatting
              </div>
            )}

            <div className="flex items-center gap-2.5 shrink-0">
              {activeRoom?.type === 'group' && (
                <button
                  onClick={() => setShowGroupMembers(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700"
                >
                  <Users className="h-3.5 w-3.5 text-indigo-400" />
                  Members ({activeRoom.memberProfiles.length})
                </button>
              )}
              {activeRoomId && (
                <span className="text-[11px] font-mono text-slate-500 hidden sm:inline">
                  {activeMessages.length} msgs • seq #
                  {lastSeqByRoom[activeRoomId] ?? 0}
                </span>
              )}
            </div>
          </div>

          {/* Messages / Empty State */}
          <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3">
            {!activeRoom ? (
              <div className="h-full flex flex-col items-center justify-center text-center max-w-md mx-auto space-y-4">
                <div className="h-14 w-14 rounded-2xl bg-indigo-600/15 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
                  <Lock className="h-7 w-7" />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-white">
                    No conversation selected
                  </h3>
                  <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                    Every conversation in ChatLive is strictly private. Search
                    for people to send friend requests, then start a 1-to-1 DM
                    or create an invite-only group with your friends.
                  </p>
                </div>
                <div className="flex items-center gap-2.5">
                  <button
                    onClick={() => setShowFindPeople(true)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white"
                  >
                    <Search className="h-3.5 w-3.5" />
                    Find People
                  </button>
                  <button
                    onClick={() => setShowNewGroup(true)}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700"
                  >
                    <Users className="h-3.5 w-3.5" />
                    New Private Group
                  </button>
                </div>
              </div>
            ) : activeMessages.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-center text-slate-500">
                <MessageSquare className="h-10 w-10 mb-2 opacity-40" />
                <p className="text-sm font-medium text-slate-300">
                  No messages here yet
                </p>
                <p className="text-xs mt-1">
                  Say hello! Messages are persisted to MongoDB with monotonic
                  sequence numbers.
                </p>
              </div>
            ) : (
              activeMessages.map((msg) => {
                if (msg.type === 'system') {
                  return (
                    <div
                      key={`${msg.roomId}-${msg.seq}-${msg.id}`}
                      className="flex justify-center"
                    >
                      <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-slate-900 border border-slate-800 text-xs text-amber-300/90">
                        <Shield className="h-3 w-3 text-amber-400" />
                        <span>{msg.content}</span>
                        <span className="text-[10px] font-mono text-slate-500">
                          #{msg.seq}
                        </span>
                      </div>
                    </div>
                  );
                }

                const isOwn = msg.sender === currentUser.username;
                return (
                  <div
                    key={`${msg.roomId}-${msg.seq}-${msg.id}`}
                    className={`flex flex-col ${isOwn ? 'items-end' : 'items-start'}`}
                  >
                    <div className="flex items-center gap-2 mb-1 px-1">
                      <span className="text-xs font-semibold text-slate-300">
                        @{msg.sender}
                      </span>
                      {msg.isAdmin && (
                        <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30">
                          ADMIN
                        </span>
                      )}
                      <span className="text-[10px] text-slate-500">
                        {formatTime(msg.createdAt)}
                      </span>
                      <span className="text-[10px] font-mono text-slate-600">
                        seq #{msg.seq}
                      </span>
                    </div>
                    <div
                      className={`max-w-[78%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed break-words shadow-sm ${
                        isOwn
                          ? 'bg-indigo-600 text-white rounded-tr-sm'
                          : 'bg-slate-800/90 text-slate-100 border border-slate-700/70 rounded-tl-sm'
                      }`}
                    >
                      {msg.content}
                    </div>
                  </div>
                );
              })
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Typing Indicator & Rate Limit */}
          <div className="px-5 pb-1 min-h-[24px] flex items-center justify-between gap-2">
            {activeTypingUsers.length > 0 ? (
              <div className="inline-flex items-center gap-2 text-xs text-indigo-300">
                <span className="inline-flex items-center gap-0.5">
                  <span className="typing-dot h-1.5 w-1.5 rounded-full bg-indigo-400" />
                  <span className="typing-dot h-1.5 w-1.5 rounded-full bg-indigo-400" />
                  <span className="typing-dot h-1.5 w-1.5 rounded-full bg-indigo-400" />
                </span>
                <span>
                  {activeTypingUsers.length === 1
                    ? `${activeTypingUsers[0]} is typing...`
                    : `${activeTypingUsers.join(', ')} are typing...`}
                </span>
              </div>
            ) : (
              <div />
            )}

            {rateLimitCooldownMs > 0 && (
              <div className="text-xs font-medium text-amber-300 bg-amber-500/10 border border-amber-500/30 px-2.5 py-0.5 rounded-full">
                Rate-limited • cooldown {(rateLimitCooldownMs / 1000).toFixed(1)}s
              </div>
            )}
          </div>

          {/* Message Composer */}
          <div className="p-4 border-t border-slate-800 bg-slate-900/40">
            {isMutedInActiveRoom && (
              <div className="mb-2.5 rounded-xl bg-rose-950/60 border border-rose-500/40 px-3.5 py-2 text-xs text-rose-200 flex items-center gap-2">
                <VolumeX className="h-4 w-4 text-rose-400 shrink-0" />
                <span>You are muted in this group by a group admin.</span>
              </div>
            )}

            <form
              onSubmit={handleSendMessage}
              className="flex items-center gap-2.5"
            >
              <input
                type="text"
                value={draft}
                onChange={(e) => handleDraftChange(e.target.value)}
                disabled={!activeRoomId || connectionState !== 'connected'}
                placeholder={
                  !activeRoom
                    ? 'Select a private chat or add a friend to message...'
                    : connectionState !== 'connected'
                      ? 'Disconnected — click Reconnect & Sync...'
                      : activeRoom.type === 'dm'
                        ? `Message ${activeDmPartner?.displayName ?? 'friend'} privately...`
                        : `Message ${activeRoom.name}...`
                }
                className="flex-1 rounded-xl bg-slate-950 border border-slate-700 px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={
                  !activeRoomId ||
                  !draft.trim() ||
                  connectionState !== 'connected'
                }
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 disabled:cursor-not-allowed px-4 py-2.5 text-sm font-semibold text-white transition-colors"
              >
                <Send className="h-4 w-4" />
                <span className="hidden sm:inline">Send</span>
              </button>
            </form>
          </div>
        </main>
      </div>

      {/* Modals */}
      <FindPeopleModal
        isOpen={showFindPeople}
        onClose={() => setShowFindPeople(false)}
        onlineUserIds={onlineUserIds}
        onStartDm={handleStartDm}
        onRelationshipChanged={() => void refreshFriendsFromApi()}
        onNotify={pushToast}
      />

      <NewGroupModal
        isOpen={showNewGroup}
        onClose={() => setShowNewGroup(false)}
        friends={friendsOverview.friends}
        onCreateGroup={handleCreateGroup}
      />

      <GroupMembersModal
        isOpen={showGroupMembers}
        onClose={() => setShowGroupMembers(false)}
        room={activeRoom}
        currentUserId={currentUser.id}
        currentUserRole={currentUser.role}
        friends={friendsOverview.friends}
        moderation={activeRoomId ? moderationByRoom[activeRoomId] : undefined}
        onAddMembers={(roomId, memberIds) =>
          socketRef.current?.emit('addGroupMembers', { roomId, memberIds })
        }
        onRemoveMember={(roomId, targetUserId) =>
          socketRef.current?.emit('removeGroupMember', { roomId, targetUserId })
        }
        onToggleMute={(roomId, targetUserId, currentlyMuted) =>
          socketRef.current?.emit(
            currentlyMuted ? 'adminUnmute' : 'adminMute',
            { roomId, targetUserId },
          )
        }
        onLeaveGroup={(roomId) =>
          socketRef.current?.emit('leaveGroup', { roomId })
        }
      />
    </div>
  );
}
