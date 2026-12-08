'use client';

import React, { useState } from 'react';
import { Check, Lock, Users, X } from 'lucide-react';
import { FriendProfile } from '@/types/chat';

interface NewGroupModalProps {
  isOpen: boolean;
  onClose: () => void;
  friends: FriendProfile[];
  onCreateGroup: (name: string, memberIds: string[]) => void;
}

export default function NewGroupModal({
  isOpen,
  onClose,
  friends,
  onCreateGroup,
}: NewGroupModalProps) {
  const [groupName, setGroupName] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  if (!isOpen) return null;

  const toggleFriend = (userId: string) => {
    setSelectedIds((prev) =>
      prev.includes(userId)
        ? prev.filter((id) => id !== userId)
        : [...prev, userId],
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (groupName.trim().length < 2) return;
    onCreateGroup(groupName.trim(), selectedIds);
    setGroupName('');
    setSelectedIds([]);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4">
      <div className="w-full max-w-md rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-indigo-600/20 border border-indigo-500/40 flex items-center justify-center text-indigo-400">
              <Users className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-white">
                Create Private Group
              </h2>
              <p className="text-xs text-slate-400 flex items-center gap-1">
                <Lock className="h-3 w-3 text-emerald-400" />
                Invite-only • Visible only to added members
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

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-1.5">
              Group Name
            </label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={50}
              autoFocus
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              placeholder="e.g., CS425 Project Squad"
              className="w-full rounded-xl bg-slate-950 border border-slate-700 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Select Friends ({selectedIds.length} selected)
              </label>
            </div>

            {friends.length === 0 ? (
              <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 text-center text-xs text-slate-400">
                You don&apos;t have any accepted friends yet. Use{' '}
                <strong>Find People</strong> to add friends first (or create a solo group now and add friends later).
              </div>
            ) : (
              <div className="max-h-56 overflow-y-auto space-y-1.5 pr-1">
                {friends.map((friend) => {
                  const checked = selectedIds.includes(friend.userId);
                  return (
                    <button
                      type="button"
                      key={friend.userId}
                      onClick={() => toggleFriend(friend.userId)}
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-xl border text-left transition-colors ${
                        checked
                          ? 'bg-indigo-600/20 border-indigo-500/50 text-white'
                          : 'bg-slate-950/60 border-slate-800 text-slate-300 hover:bg-slate-800/60'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`h-2 w-2 rounded-full shrink-0 ${
                            friend.isOnline ? 'bg-emerald-400' : 'bg-slate-600'
                          }`}
                        />
                        <div className="truncate">
                          <div className="text-xs font-semibold truncate">
                            {friend.displayName}
                          </div>
                          <div className="text-[11px] text-slate-400 truncate">
                            @{friend.username}
                          </div>
                        </div>
                      </div>
                      <div
                        className={`h-5 w-5 rounded-md border flex items-center justify-center shrink-0 ${
                          checked
                            ? 'bg-indigo-600 border-indigo-500 text-white'
                            : 'border-slate-600'
                        }`}
                      >
                        {checked && <Check className="h-3.5 w-3.5" />}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-300"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={groupName.trim().length < 2}
              className="px-4 py-2 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white"
            >
              Create Private Group
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
