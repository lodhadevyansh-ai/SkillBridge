import 'dotenv/config'
import { validateEnv } from './src/config/env.js'
import { logger } from './src/utils/logger.js'
import app from './src/app.js'
import { connectDatabase, isDatabaseConnected } from './src/config/database.js'
import { seedMongoIfEmpty } from './src/db/seedMongo.js'
import { initializeTaxonomyCache } from './src/services/skillTaxonomyService.js'

async function bootstrap() {
  try {
    // 0. Fail-fast environment validation before initializing database or HTTP listener
    const validatedConfig = validateEnv(process.env)
    const PORT = validatedConfig.PORT
    const isProduction = validatedConfig.NODE_ENV === 'production'

    logger.info('Initializing SkillBridge server', {
      environment: validatedConfig.NODE_ENV,
      port: PORT,
    })

    // 1. Mandatory MongoDB connection in production; conditional in development/test
    if (isProduction || validatedConfig.MONGODB_URI) {
      logger.info('Establishing MongoDB connection')
      const conn = await connectDatabase()
      if (conn) {
        await seedMongoIfEmpty()
        await initializeTaxonomyCache()
      }
    } else {
      logger.info('Running in non-production mode without MONGODB_URI (local store fallback)')
      await initializeTaxonomyCache()
    }

    if (isProduction && !isDatabaseConnected()) {
      throw new Error('Fatal: MongoDB connection could not be verified in production environment.')
    }

    // 2. Start HTTP server binding to 0.0.0.0 for Render compatibility
    const server = app.listen(PORT, '0.0.0.0', () => {
      logger.info('SkillBridge Full-Stack API Server Started', {
        host: '0.0.0.0',
        port: PORT,
        environment: validatedConfig.NODE_ENV,
        liveness: '/api/health',
        readiness: '/api/health/ready',
      })
    })

    server.on('error', (error) => {
      logger.error('Server startup error', error)
      process.exit(1)
    })

    // Graceful shutdown handling
    const gracefulShutdown = (signal) => {
      logger.warn(`Received ${signal}; shutting down gracefully`)
      server.close(async () => {
        try {
          const { disconnectDatabase } = await import('./src/config/database.js')
          await disconnectDatabase()
        } catch {
          // ignore
        }
        logger.info('Server terminated cleanly')
        process.exit(0)
      })
    }

    process.on('SIGTERM', () => gracefulShutdown('SIGTERM'))
    process.on('SIGINT', () => gracefulShutdown('SIGINT'))

    return server
  } catch (error) {
    logger.error('Fatal error during server bootstrap', { message: error.message })
    process.exit(1)
  }
}

const server = await bootstrap()
export default server
