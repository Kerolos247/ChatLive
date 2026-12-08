'use client';

import React, { useState } from 'react';
import {
  LogOut,
  Shield,
  UserMinus,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  ChatRoomView,
  FriendProfile,
  RoomModerationState,
} from '@/types/chat';

interface GroupMembersModalProps {
  isOpen: boolean;
  onClose: () => void;
  room: ChatRoomView | null;
  currentUserId: string;
  currentUserRole: 'user' | 'admin';
  friends: FriendProfile[];
  moderation?: RoomModerationState;
  onAddMembers: (roomId: string, memberIds: string[]) => void;
  onRemoveMember: (roomId: string, targetUserId: string) => void;
  onToggleMute: (
    roomId: string,
    targetUserId: string,
    currentlyMuted: boolean,
  ) => void;
  onLeaveGroup: (roomId: string) => void;
}

export default function GroupMembersModal({
  isOpen,
  onClose,
  room,
  currentUserId,
  currentUserRole,
  friends,
  moderation,
  onAddMembers,
  onRemoveMember,
  onToggleMute,
  onLeaveGroup,
}: GroupMembersModalProps) {
  const [selectedToAdd, setSelectedToAdd] = useState<string[]>([]);

  if (!isOpen || !room || room.type !== 'group') return null;

  const canModerate =
    room.admins.includes(currentUserId) || currentUserRole === 'admin';
  const isGroupAdmin = room.admins.includes(currentUserId);
  const addableFriends = friends.filter(
    (f) => !room.members.includes(f.userId),
  );

  const toggleAdd = (userId: string) => {
    setSelectedToAdd((prev) =>
      prev.includes(userId)
        ? prev.filter((id) => id !== userId)
        : [...prev, userId],
    );
  };

  const handleAddSubmit = () => {
    if (selectedToAdd.length === 0) return;
    onAddMembers(room.roomId, selectedToAdd);
    setSelectedToAdd([]);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4">
      <div className="w-full max-w-lg rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Users className="h-5 w-5 text-indigo-400" />
            <div>
              <h2 className="text-base font-bold text-white">{room.name}</h2>
              <p className="text-xs text-slate-400">
                {room.memberProfiles.length} private member(s)
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Current Members */}
          <div className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Group Members
            </h3>
            {room.memberProfiles.map((member) => {
              const isSelf = member.userId === currentUserId;
              const isMuted = Boolean(
                moderation?.mutedUserIds.includes(member.userId),
              );
              return (
                <div
                  key={member.userId}
                  className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 flex items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`h-2.5 w-2.5 rounded-full shrink-0 ${
                        member.isOnline ? 'bg-emerald-400' : 'bg-slate-600'
                      }`}
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-sm font-semibold text-white truncate">
                          {member.displayName}
                          {isSelf && (
                            <span className="text-slate-400 font-normal">
                              {' '}
                              (you)
                            </span>
                          )}
                        </span>
                        {member.isGroupAdmin && (
                          <span className="inline-flex items-center gap-0.5 text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30">
                            <Shield className="h-2.5 w-2.5" />
                            GROUP ADMIN
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-400 truncate">
                        @{member.username}
                        {isMuted && (
                          <span className="ml-2 text-rose-400 font-medium">
                            • Muted
                          </span>
                        )}
                      </p>
                    </div>
                  </div>

                  {canModerate && !isSelf && (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        onClick={() =>
                          onToggleMute(room.roomId, member.userId, isMuted)
                        }
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium border ${
                          isMuted
                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                            : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                        }`}
                      >
                        {isMuted ? (
                          <>
                            <Volume2 className="h-3.5 w-3.5" /> Unmute
                          </>
                        ) : (
                          <>
                            <VolumeX className="h-3.5 w-3.5" /> Mute
                          </>
                        )}
                      </button>
                      <button
                        onClick={() => onRemoveMember(room.roomId, member.userId)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30"
                      >
                        <UserMinus className="h-3.5 w-3.5" /> Kick / Remove
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Add More Friends (Admin Only) */}
          {isGroupAdmin && (
            <div className="pt-4 border-t border-slate-800 space-y-2.5">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-indigo-300 flex items-center gap-1.5">
                <UserPlus className="h-3.5 w-3.5" />
                Add Accepted Friends to Group
              </h3>
              {addableFriends.length === 0 ? (
                <p className="text-xs text-slate-500 italic">
                  All of your accepted friends are already in this group.
                </p>
              ) : (
                <>
                  <div className="space-y-1.5 max-h-40 overflow-y-auto">
                    {addableFriends.map((friend) => {
                      const selected = selectedToAdd.includes(friend.userId);
                      return (
                        <button
                          key={friend.userId}
                          type="button"
                          onClick={() => toggleAdd(friend.userId)}
                          className={`w-full flex items-center justify-between px-3 py-2 rounded-xl border text-xs transition-colors ${
                            selected
                              ? 'bg-indigo-600/20 border-indigo-500/40 text-white'
                              : 'bg-slate-950/50 border-slate-800 text-slate-300 hover:bg-slate-800/50'
                          }`}
                        >
                          <span>
                            {friend.displayName}{' '}
                            <span className="text-slate-400">
                              (@{friend.username})
                            </span>
                          </span>
                          <span className="font-semibold">
                            {selected ? 'Selected ✓' : '+ Select'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  <button
                    disabled={selectedToAdd.length === 0}
                    onClick={handleAddSubmit}
                    className="w-full py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white"
                  >
                    Add {selectedToAdd.length || ''} Selected Friend(s)
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        <div className="px-5 py-3 border-t border-slate-800 bg-slate-950/40 flex items-center justify-between">
          <button
            onClick={() => {
              onLeaveGroup(room.roomId);
              onClose();
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30"
          >
            <LogOut className="h-3.5 w-3.5" />
            Leave Group
          </button>
          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
