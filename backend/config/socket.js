const jwt = require('jsonwebtoken');
const logger = require('../services/logger');
const db = require('./db');

// Same origin whitelist as the HTTP CORS config (server.js)
function allowedOrigins() {
  const origins = [
    process.env.FRONTEND_URL || 'http://localhost:3010',
    process.env.ADMIN_URL || 'http://localhost:3011'
  ];
  if (process.env.CORS_ORIGINS) {
    origins.push(...process.env.CORS_ORIGINS.split(',').map(s => s.trim()));
  }
  return origins;
}

async function isActiveMember(userId, tenantId) {
  const [rows] = await db.query(
    'SELECT 1 FROM rv_user_tenant WHERE user_id = ? AND tenant_id = ? AND is_active = 1 LIMIT 1',
    [userId, tenantId]
  );
  return rows.length > 0;
}

let io = null;

module.exports = {
  init(server) {
    const { Server } = require('socket.io');
    io = new Server(server, {
      cors: {
        origin: allowedOrigins(),
        credentials: true
      }
    });

    // Authentication middleware
    io.use((socket, next) => {
      const token = socket.handshake.auth.token;
      if (!token) return next(new Error('Authentication required'));
      try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        socket.userId = decoded.id;
        socket.tenantId = decoded.tenantId || null;
        next();
      } catch (err) {
        next(new Error('Invalid token'));
      }
    });

    io.on('connection', (socket) => {
      logger.info(`Socket connected: user ${socket.userId}`);

      // Join user-specific room
      socket.join(`user_${socket.userId}`);

      // Join a tenant room only if the user is an active member of that tenant
      const joinTenant = async (tenantId) => {
        const id = parseInt(tenantId, 10);
        if (!id) return;
        try {
          if (await isActiveMember(socket.userId, id)) {
            socket.join(`tenant_${id}`);
          } else {
            logger.warn(`Socket join_tenant refused: user ${socket.userId} is not a member of tenant ${id}`);
          }
        } catch (err) {
          logger.error(`Socket join_tenant failed: ${err.message}`);
        }
      };

      if (socket.tenantId) joinTenant(socket.tenantId);

      socket.on('join_tenant', joinTenant);

      socket.on('disconnect', () => {
        logger.info(`Socket disconnected: user ${socket.userId}`);
      });
    });

    return io;
  },

  getIO() {
    return io;
  }
};
