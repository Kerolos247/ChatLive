'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  ArrowLeft,
  Award,
  Hash,
  MessageSquare,
  Radio,
  TrendingUp,
  Users,
  WifiOff,
} from 'lucide-react';
import { API_URL } from '@/lib/config';
import { StatsSnapshot } from '@/types/chat';

type SseStatus = 'connecting' | 'live' | 'reconnecting';

interface ThroughputSample {
  label: string;
  value: number;
}

const INITIAL_STATS: StatsSnapshot = {
  messagesPerMinute: 0,
  largestRoom: { name: 'None yet', userCount: 0, messageCount: 0 },
  mostActiveUser: { username: 'None yet', messageCount: 0 },
  connectedUsersCount: 0,
  totalMessagesRecorded: 0,
  roomBreakdown: [],
  timestamp: '',
};

export default function AdminDashboardPage() {
  const [stats, setStats] = useState<StatsSnapshot>(INITIAL_STATS);
  const [sseStatus, setSseStatus] = useState<SseStatus>('connecting');
  const [history, setHistory] = useState<ThroughputSample[]>([]);
  const [lastUpdated, setLastUpdated] = useState<string>('--:--:--');

  useEffect(() => {
    const streamUrl = `${API_URL}/stats/stream`;
    const eventSource = new EventSource(streamUrl);

    eventSource.onopen = () => {
      setSseStatus('live');
    };

    eventSource.onmessage = (event: MessageEvent<string>) => {
      try {
        const parsed = JSON.parse(event.data) as StatsSnapshot;
        setStats(parsed);
        setSseStatus('live');

        const timeLabel = new Date(parsed.timestamp).toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        });
        setLastUpdated(timeLabel);

        setHistory((prev) => [
          ...prev.slice(-29),
          { label: timeLabel, value: parsed.messagesPerMinute },
        ]);
      } catch {
        // Ignore malformed frame
      }
    };

    eventSource.onerror = () => {
      setSseStatus('reconnecting');
    };

    return () => {
      eventSource.close();
    };
  }, []);

  const maxHistoryVal = useMemo(() => {
    const max = Math.max(1, ...history.map((h) => h.value));
    return max;
  }, [history]);

  const totalRoomMessages = useMemo(
    () => stats.roomBreakdown.reduce((acc, r) => acc + r.totalMessages, 0),
    [stats.roomBreakdown],
  );

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      {/* Top Bar */}
      <header className="border-b border-slate-800 bg-slate-900/90 backdrop-blur sticky top-0 z-20">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-xl bg-indigo-600/20 border border-indigo-500/40 flex items-center justify-center text-indigo-400">
              <Activity className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-bold text-white tracking-tight">
                Live Statistics Dashboard
              </h1>
              <p className="text-xs text-slate-400">
                Server-Sent Events (<code className="text-indigo-300">GET /stats/stream</code>) • 1s real-time push
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {/* SSE Connection Badge */}
            <div
              className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-semibold border ${
                sseStatus === 'live'
                  ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                  : 'bg-amber-500/10 text-amber-300 border-amber-500/30'
              }`}
            >
              {sseStatus === 'live' ? (
                <>
                  <span className="relative flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400" />
                  </span>
                  <span>Live Stream Active</span>
                </>
              ) : (
                <>
                  <WifiOff className="h-3.5 w-3.5" />
                  <span>
                    {sseStatus === 'connecting'
                      ? 'Connecting...'
                      : 'Reconnecting'}
                  </span>
                </>
              )}
            </div>

            <Link
              href="/chat"
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Chat
            </Link>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-6 py-8 space-y-8">
        {/* KPI Cards Grid */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
          {/* Messages / Minute */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 shadow-lg">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Messages / Minute
              </span>
              <div className="h-9 w-9 rounded-xl bg-indigo-500/15 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
                <TrendingUp className="h-4 w-4" />
              </div>
            </div>
            <div className="text-3xl font-bold text-white tabular-nums">
              {stats.messagesPerMinute}
            </div>
            <p className="text-xs text-slate-400 mt-1.5">
              Rolling 60s window • {stats.totalMessagesRecorded} total session msgs
            </p>
          </div>

          {/* Largest Room */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 shadow-lg">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Largest Room
              </span>
              <div className="h-9 w-9 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-400">
                <Hash className="h-4 w-4" />
              </div>
            </div>
            <div className="text-3xl font-bold text-white truncate">
              {stats.largestRoom.name}
            </div>
            <p className="text-xs text-slate-400 mt-1.5">
              {stats.largestRoom.userCount} active user(s) •{' '}
              {stats.largestRoom.messageCount} msg(s)
            </p>
          </div>

          {/* Most Active User */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 shadow-lg">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Most Active User
              </span>
              <div className="h-9 w-9 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-amber-400">
                <Award className="h-4 w-4" />
              </div>
            </div>
            <div className="text-3xl font-bold text-white truncate">
              {stats.mostActiveUser.username}
            </div>
            <p className="text-xs text-slate-400 mt-1.5">
              {stats.mostActiveUser.messageCount} message(s) sent
            </p>
          </div>

          {/* Connected Users */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5 shadow-lg">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                Connected Users
              </span>
              <div className="h-9 w-9 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
                <Users className="h-4 w-4" />
              </div>
            </div>
            <div className="text-3xl font-bold text-white tabular-nums">
              {stats.connectedUsersCount}
            </div>
            <p className="text-xs text-slate-400 mt-1.5">
              Active WebSocket clients • updated {lastUpdated}
            </p>
          </div>
        </section>

        {/* Throughput Sparkline + Room Breakdown */}
        <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Rolling 30-Second Throughput Chart */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-1">
                <h2 className="text-sm font-semibold text-white">
                  Live Throughput (Last 30s)
                </h2>
                <Radio className="h-4 w-4 text-emerald-400" />
              </div>
              <p className="text-xs text-slate-400 mb-6">
                Real-time Messages / Minute pushed over SSE
              </p>
            </div>

            <div className="h-40 flex items-end gap-1.5 pt-4">
              {history.length === 0 ? (
                <div className="w-full h-full flex items-center justify-center text-xs text-slate-500">
                  Waiting for SSE frames...
                </div>
              ) : (
                history.map((sample, idx) => {
                  const pct = Math.max(
                    6,
                    Math.round((sample.value / maxHistoryVal) * 100),
                  );
                  return (
                    <div
                      key={`${sample.label}-${idx}`}
                      className="flex-1 flex flex-col items-center justify-end h-full group"
                      title={`${sample.label}: ${sample.value} msg/min`}
                    >
                      <div
                        className="w-full rounded-t-md bg-gradient-to-t from-indigo-600 to-cyan-400 transition-all duration-300 group-hover:brightness-125"
                        style={{ height: `${pct}%` }}
                      />
                    </div>
                  );
                })
              )}
            </div>

            <div className="mt-4 pt-3 border-t border-slate-800 flex items-center justify-between text-[11px] text-slate-500">
              <span>Event-Driven via EventEmitter2</span>
              <span className="font-mono text-slate-300">
                Peak: {Math.max(0, ...history.map((h) => h.value))} msg/m
              </span>
            </div>
          </div>

          {/* Live Room Activity Table */}
          <div className="lg:col-span-2 rounded-2xl border border-slate-800 bg-slate-900/70 overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <MessageSquare className="h-4 w-4 text-indigo-400" />
                <h2 className="text-sm font-semibold text-white">
                  Live Room Activity Breakdown
                </h2>
              </div>
              <span className="text-xs text-slate-400">
                {stats.roomBreakdown.length} tracked room(s)
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400 bg-slate-950/40">
                    <th className="px-6 py-3 font-semibold">Room</th>
                    <th className="px-6 py-3 font-semibold">Online Users</th>
                    <th className="px-6 py-3 font-semibold">Total Messages</th>
                    <th className="px-6 py-3 font-semibold">Message Share</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70">
                  {stats.roomBreakdown.length === 0 ? (
                    <tr>
                      <td
                        colSpan={4}
                        className="px-6 py-8 text-center text-xs text-slate-500"
                      >
                        No room activity recorded yet. Open /chat and send a message!
                      </td>
                    </tr>
                  ) : (
                    stats.roomBreakdown.map((room) => {
                      const sharePct =
                        totalRoomMessages > 0
                          ? Math.round((room.totalMessages / totalRoomMessages) * 100)
                          : 0;
                      return (
                        <tr
                          key={room.roomId}
                          className="hover:bg-slate-800/40 transition-colors"
                        >
                          <td className="px-6 py-3.5 font-medium text-white">
                            <span className="inline-flex items-center gap-1.5">
                              <Hash className="h-3.5 w-3.5 text-indigo-400" />
                              {room.roomId}
                            </span>
                          </td>
                          <td className="px-6 py-3.5">
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-500/10 text-emerald-300 border border-emerald-500/20">
                              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                              {room.onlineUsers}
                            </span>
                          </td>
                          <td className="px-6 py-3.5 font-mono text-slate-200">
                            {room.totalMessages}
                          </td>
                          <td className="px-6 py-3.5">
                            <div className="flex items-center gap-3">
                              <div className="flex-1 h-2 rounded-full bg-slate-800 overflow-hidden max-w-[140px]">
                                <div
                                  className="h-full rounded-full bg-indigo-500 transition-all duration-300"
                                  style={{ width: `${sharePct}%` }}
                                />
                              </div>
                              <span className="text-xs font-mono text-slate-400 w-9 text-right">
                                {sharePct}%
                              </span>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
