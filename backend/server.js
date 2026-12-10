require('dotenv').config();
const express = require('express');
const http = require('http');
const cors = require('cors');
const helmet = require('helmet');
const compression = require('compression');
const rateLimit = require('express-rate-limit');
const logger = require('./services/logger');
const errorHandler = require('./middleware/errorHandler');
const socketConfig = require('./config/socket');

const app = express();
// Behind nginx: client IPs come from X-Forwarded-For (rate limits are per client, not per proxy)
app.set('trust proxy', 1);
const server = http.createServer(app);
const PORT = process.env.PORT || 5000;

// Initialize Socket.IO
socketConfig.init(server);

// Security
app.use(helmet());
app.use(compression());

// CORS
const allowedOrigins = [
  process.env.FRONTEND_URL || 'http://localhost:3010',
  process.env.ADMIN_URL || 'http://localhost:3011'
];
if (process.env.CORS_ORIGINS) {
  allowedOrigins.push(...process.env.CORS_ORIGINS.split(',').map(s => s.trim()));
}
app.use(cors({
  origin: function (origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      callback(null, false);
    }
  },
  credentials: true
}));

// Inbound SMS / WhatsApp replies to reminders (own body parsers, signature on raw body)
app.use('/api/webhooks/messaging', require('./routes/webhooks/messaging'));

// Payment aggregator notifications (configurable connectors; raw body for HMAC signatures)
app.use('/api/webhooks/payments', express.raw({ type: () => true, limit: '1mb' }), require('./routes/webhooks/payments'));

// Body parsing
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// French clients read the server's messages in French (utils/messages.js)
app.use(require('./utils/messages').localizeMessages);

// Static file serving — only public images (avatars, tenant logos).
// Medical attachments are served exclusively through GET /api/v1/uploads/file/:id (auth + tenant check).
const staticImageOptions = {
  dotfiles: 'deny',
  index: false,
  setHeaders: (res) => res.setHeader('X-Content-Type-Options', 'nosniff')
};
app.use('/uploads/avatars', express.static('uploads/avatars', staticImageOptions));
app.use('/uploads/logos', express.static('uploads/logos', staticImageOptions));

// Request logging
app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    const duration = Date.now() - start;
    const logLevel = res.statusCode >= 400 ? 'warn' : 'info';
    logger[logLevel](`${req.method} ${req.originalUrl} ${res.statusCode} ${duration}ms`, {
      method: req.method,
      url: req.originalUrl,
      statusCode: res.statusCode,
      duration,
      ip: req.ip
    });
  });
  next();
});

// Rate limiting
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 500,
  message: { success: false, message: 'Too many requests, please try again later.' }
});
app.use('/api/', apiLimiter);

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: { success: false, message: 'Too many auth attempts, please try again later.' }
});
app.use('/api/auth/login', authLimiter);
app.use('/api/auth/register', authLimiter);
app.use('/api/auth/forgot-password', authLimiter);

const contactLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 10,
  message: { success: false, message: 'Too many requests, please try again later.' }
});
app.use('/api/public/contact', contactLimiter);
app.use('/api/public/demo-request', contactLimiter);

// API Documentation
if (process.env.NODE_ENV !== 'production') {
  const swaggerUi = require('swagger-ui-express');
  const swaggerSpec = require('./config/swagger');
  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));
}

// Health check
// Health check — ?deep=1 also checks the database (used by the uptime monitor)
app.get('/api/health', async (req, res) => {
  const body = { status: 'ok', service: 'RecallVET API', version: '1.0.0' };
  if (!req.query.deep) return res.json(body);
  try {
    await require('./config/db').query('SELECT 1');
    res.json({ ...body, database: 'ok' });
  } catch (err) {
    res.status(503).json({ ...body, status: 'degraded', database: 'unreachable' });
  }
});

// Routes
app.use('/api/auth', require('./routes/auth'));
app.use('/api/public', require('./routes/public'));
app.use('/api/v1', require('./routes/v1'));
app.use('/api/account', require('./routes/account'));
app.use('/api/admin', require('./routes/admin'));

// Cron jobs (only in production or if explicitly enabled)
if (process.env.NODE_ENV === 'production' || process.env.ENABLE_CRONS === 'true') {
  require('./jobs/trialExpiration');
  require('./jobs/appointmentReminder');
  require('./jobs/vaccinationReminder');
  require('./jobs/paymentReconcile');
  require('./jobs/subscriptionBilling');
  require('./jobs/emailBounces');
}

// 404 handler
app.use((req, res) => {
  res.status(404).json({ success: false, message: 'Route not found.' });
});

// Centralized error handler
app.use(errorHandler);

if (process.env.NODE_ENV !== 'test') {
  server.listen(PORT, () => {
    logger.info(`RecallVET API running on port ${PORT}`);
  });
}

module.exports = app;
