require('dotenv').config();
const app = require('./app');
const { pool, testConnection } = require('./config/db');

const PORT = parseInt(process.env.PORT || '4000', 10);

async function startServer() {
  try {
    const dbInfo = await testConnection();
    console.log(`Connected to PostgreSQL database "${dbInfo.db}" at ${dbInfo.now}`);

    const server = app.listen(PORT, () => {
      const frontendAddress = process.env.FRONTEND_URL || (process.env.FRONTEND_ORIGIN ? process.env.FRONTEND_ORIGIN.split(',')[0].trim() : 'http://localhost:5173');
      console.log(`===================================================`);
      console.log(` 📚 Question Bank Management System API`);
      console.log(` 🟢 Status: Running`);
      console.log(` 📡 Backend API:     http://localhost:${PORT}`);
      console.log(` 💻 Frontend Address: ${frontendAddress}`);
      console.log(` 🏥 Health Check:    http://localhost:${PORT}/api/health`);
      console.log(` 📄 Excel Template:  http://localhost:${PORT}/api/question-imports/template`);
      console.log(` ⚙️  Environment:     ${process.env.NODE_ENV || 'development'}`);
      console.log(`===================================================`);
    });

    const shutdown = async (signal) => {
      console.log(`Received ${signal}. Shutting down gracefully...`);
      server.close(async () => {
        console.log('HTTP server closed.');
        try {
          await pool.end();
          console.log('Database pool closed.');
          process.exit(0);
        } catch (err) {
          console.error('Error closing database pool:', err);
          process.exit(1);
        }
      });
    };

    process.on('SIGTERM', () => shutdown('SIGTERM'));
    process.on('SIGINT', () => shutdown('SIGINT'));
  } catch (err) {
    console.error('Failed to start server:', err);
    process.exit(1);
  }
}

if (require.main === module) {
  startServer();
}

module.exports = { startServer };
