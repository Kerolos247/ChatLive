import { io, Socket } from 'socket.io-client';
import { WS_URL } from './config';

export function createChatSocket(): Socket {
  return io(WS_URL, {
    transports: ['websocket', 'polling'],
    withCredentials: true,
    autoConnect: false,
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
  });
}
