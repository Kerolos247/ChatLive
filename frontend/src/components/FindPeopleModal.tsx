'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Clock,
  MessageCircle,
  Search,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { apiFetch } from '@/lib/auth';
import { UserSearchResult } from '@/types/chat';

interface FindPeopleModalProps {
  isOpen: boolean;
  onClose: () => void;
  onlineUserIds: Set<string>;
  onStartDm: (friendUserId: string) => void;
  onRelationshipChanged: () => void;
  onNotify: (
    type: 'info' | 'warning' | 'error' | 'success',
    title: string,
    message: string,
  ) => void;
}

export default function FindPeopleModal({
  isOpen,
  onClose,
  onlineUserIds,
  onStartDm,
  onRelationshipChanged,
  onNotify,
}: FindPeopleModalProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<UserSearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);

  const runSearch = useCallback(
    async (searchText: string) => {
      setLoading(true);
      try {
        const data = await apiFetch<{ users: UserSearchResult[] }>(
          `/api/friends/search?q=${encodeURIComponent(searchText)}`,
        );
        setResults(data.users);
      } catch (err) {
        onNotify(
          'error',
          'Search Failed',
          err instanceof Error ? err.message : 'Could not search users',
        );
      } finally {
        setLoading(false);
      }
    },
    [onNotify],
  );

  useEffect(() => {
    if (!isOpen) return;
    const timer = setTimeout(() => {
      void runSearch(query);
    }, 250);
    return () => clearTimeout(timer);
  }, [isOpen, query, runSearch]);

  if (!isOpen) return null;

  const handleSendRequest = async (target: UserSearchResult) => {
    setBusyUserId(target.id);
    try {
      await apiFetch('/api/friends/requests', {
        method: 'POST',
        body: JSON.stringify({ recipientId: target.id }),
      });
      onNotify(
        'success',
        'Friend Request Sent',
        `Sent a friend request to ${target.displayName} (@${target.username}).`,
      );
      await runSearch(query);
      onRelationshipChanged();
    } catch (err) {
      onNotify(
        'error',
        'Request Failed',
        err instanceof Error ? err.message : 'Could not send friend request',
      );
    } finally {
      setBusyUserId(null);
    }
  };

  const handleRespond = async (
    target: UserSearchResult,
    action: 'accept' | 'reject',
  ) => {
    if (!target.friendshipId) return;
    setBusyUserId(target.id);
    try {
      await apiFetch(`/api/friends/requests/${target.friendshipId}`, {
        method: 'PATCH',
        body: JSON.stringify({ action }),
      });
      onNotify(
        action === 'accept' ? 'success' : 'info',
        action === 'accept' ? 'Friend Added' : 'Request Declined',
        action === 'accept'
          ? `You and ${target.displayName} are now friends!`
          : `Declined friend request from ${target.displayName}.`,
      );
      await runSearch(query);
      onRelationshipChanged();
    } catch (err) {
      onNotify(
        'error',
        'Action Failed',
        err instanceof Error ? err.message : 'Could not respond to request',
      );
    } finally {
      setBusyUserId(null);
    }
  };

  const handleCancel = async (target: UserSearchResult) => {
    if (!target.friendshipId) return;
    setBusyUserId(target.id);
    try {
      await apiFetch(`/api/friends/${target.friendshipId}`, {
        method: 'DELETE',
      });
      onNotify('info', 'Request Cancelled', `Cancelled request to ${target.displayName}.`);
      await runSearch(query);
      onRelationshipChanged();
    } catch (err) {
      onNotify(
        'error',
        'Cancel Failed',
        err instanceof Error ? err.message : 'Could not cancel request',
      );
    } finally {
      setBusyUserId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4">
      <div className="w-full max-w-lg rounded-2xl border border-slate-800 bg-slate-900 shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-white">Find People</h2>
            <p className="text-xs text-slate-400">
              Search all registered users and send friend requests
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-4 border-b border-slate-800">
          <div className="relative">
            <Search className="h-4 w-4 text-slate-500 absolute left-3.5 top-3" />
            <input
              type="text"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by username or display name..."
              className="w-full rounded-xl bg-slate-950 border border-slate-700 pl-10 pr-4 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-2">
          {loading ? (
            <p className="text-center text-xs text-slate-400 py-8">
              Searching users...
            </p>
          ) : results.length === 0 ? (
            <p className="text-center text-xs text-slate-500 py-8">
              No matching users found. Invite a friend to register an account!
            </p>
          ) : (
            results.map((user) => {
              const isBusy = busyUserId === user.id;
              const isOnline = onlineUserIds.has(user.id);
              return (
                <div
                  key={user.id}
                  className="rounded-xl border border-slate-800 bg-slate-950/70 p-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span
                        className={`h-2 w-2 rounded-full shrink-0 ${
                          isOnline
                            ? 'bg-emerald-400 shadow-sm shadow-emerald-400/60'
                            : 'bg-slate-600'
                        }`}
                      />
                      <span className="text-sm font-semibold text-white truncate">
                        {user.displayName}
                      </span>
                      <span
                        className={`text-[10px] font-medium px-1.5 py-0.5 rounded-full border shrink-0 ${
                          isOnline
                            ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                            : 'bg-slate-800/80 text-slate-400 border-slate-700'
                        }`}
                      >
                        {isOnline ? 'Online' : 'Offline'}
                      </span>
                      {user.role === 'admin' && (
                        <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30">
                          ADMIN
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-400 truncate pl-4">
                      @{user.username}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {user.relationshipStatus === 'none' && (
                      <button
                        disabled={isBusy}
                        onClick={() => void handleSendRequest(user)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white transition-colors"
                      >
                        <UserPlus className="h-3.5 w-3.5" />
                        Add Friend
                      </button>
                    )}

                    {user.relationshipStatus === 'pending_sent' && (
                      <>
                        <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-800 text-slate-300 border border-slate-700">
                          <Clock className="h-3.5 w-3.5 text-amber-400" />
                          Request Sent
                        </span>
                        <button
                          disabled={isBusy}
                          onClick={() => void handleCancel(user)}
                          className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30"
                        >
                          Cancel
                        </button>
                      </>
                    )}

                    {user.relationshipStatus === 'pending_received' && (
                      <>
                        <button
                          disabled={isBusy}
                          onClick={() => void handleRespond(user, 'accept')}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white"
                        >
                          <Check className="h-3.5 w-3.5" />
                          Accept
                        </button>
                        <button
                          disabled={isBusy}
                          onClick={() => void handleRespond(user, 'reject')}
                          className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-800 hover:bg-rose-900/50 text-slate-300 hover:text-rose-200 border border-slate-700"
                        >
                          Reject
                        </button>
                      </>
                    )}

                    {user.relationshipStatus === 'friends' && (
                      <>
                        <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-emerald-500/10 text-emerald-300 border border-emerald-500/30">
                          <UserCheck className="h-3.5 w-3.5" />
                          Friends
                        </span>
                        <button
                          onClick={() => {
                            onStartDm(user.id);
                            onClose();
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                          Message
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
