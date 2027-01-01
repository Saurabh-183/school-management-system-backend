import { Server as HttpServer } from 'http';
import { Server as SocketIOServer, Socket } from 'socket.io';
import { verifyAccessToken, TokenPayload } from '../utils/token.js';
import { User } from '../models/user.model.js';
import { config } from '../config/env.js';

interface AuthenticatedSocket extends Socket {
  data: {
    user?: TokenPayload;
  };
}

export class RealtimeService {
  private static io: SocketIOServer | null = null;

  static initRealtime(httpServer: HttpServer): SocketIOServer {
    if (RealtimeService.io) {
      return RealtimeService.io;
    }

    const io = new SocketIOServer(httpServer, {
      cors: {
        origin: config.corsOrigin === '*' ? true : config.corsOrigin,
        credentials: true,
      },
      path: '/socket.io',
    });

    io.use(async (socket: AuthenticatedSocket, next) => {
      try {
        const authToken =
          typeof socket.handshake.auth?.token === 'string'
            ? socket.handshake.auth.token
            : typeof socket.handshake.headers.authorization === 'string' &&
                socket.handshake.headers.authorization.startsWith('Bearer ')
              ? socket.handshake.headers.authorization.slice(7)
              : '';

        if (!authToken) {
          next(new Error('Unauthorized: Missing JWT token'));
          return;
        }

        const decoded = verifyAccessToken(authToken);
        const userDoc = await User.findById(decoded.userId).select('role schoolId accountStatus');
        if (!userDoc || userDoc.accountStatus === 'DELETED') {
          next(new Error('Unauthorized: Account unavailable'));
          return;
        }

        socket.data.user = {
          ...decoded,
          role: userDoc.role,
          schoolId: userDoc.schoolId ? userDoc.schoolId.toString() : null,
        };
        next();
      } catch {
        next(new Error('Unauthorized: Invalid or expired JWT token'));
      }
    });

    io.on('connection', (socket: AuthenticatedSocket) => {
      const user = socket.data.user;
      if (!user) {
        socket.disconnect(true);
        return;
      }

      void socket.join(`user:${user.userId}`);
      if (user.schoolId) {
        void socket.join(`school:${user.schoolId}`);
      }

      socket.emit('realtime:connected', {
        userId: user.userId,
        schoolId: user.schoolId,
        rooms: [`user:${user.userId}`, ...(user.schoolId ? [`school:${user.schoolId}`] : [])],
      });
    });

    RealtimeService.io = io;
    return io;
  }

  static emitToUser(userId: string, event: string, payload: unknown): void {
    if (!RealtimeService.io) return;
    RealtimeService.io.to(`user:${userId}`).emit(event, payload);
  }

  static emitToSchool(schoolId: string, event: string, payload: unknown): void {
    if (!RealtimeService.io) return;
    RealtimeService.io.to(`school:${schoolId}`).emit(event, payload);
  }

  static getInstance(): SocketIOServer | null {
    return RealtimeService.io;
  }

  static async closeRealtime(): Promise<void> {
    if (!RealtimeService.io) return;
    await new Promise<void>((resolve) => {
      RealtimeService.io?.close(() => resolve());
    });
    RealtimeService.io = null;
  }
}
