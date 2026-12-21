import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import * as cookieParser from 'cookie-parser';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // Trust reverse proxy headers (Render / HTTPS load balancer) for cookies and rate limiting
  const expressApp = app.getHttpAdapter().getInstance();
  expressApp.set('trust proxy', 1);

  // Parse cookies so JwtStrategy can read the HttpOnly authentication cookie
  app.use(cookieParser());

  // Allow requests and cookies strictly from configured frontend origin(s)
  const allowedOrigins = (process.env.FRONTEND_URL || 'http://localhost:5173')
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  app.enableCors({
    origin: allowedOrigins.length === 1 ? allowedOrigins[0] : allowedOrigins,
    credentials: true,
  });

  // Automatically validate incoming request DTOs and strip unknown fields
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  // OpenAPI / Swagger interactive API documentation at /api/docs
  const swaggerConfig = new DocumentBuilder()
    .setTitle('WebWatch API')
    .setDescription(
      'Website & API Monitoring System — Authentication, OTP Verification, Password Recovery, Monitoring Targets, 1-Minute Scheduler, Analytics, Incidents, Public Status, and Admin RBAC APIs.',
    )
    .setVersion('1.0.0')
    .addCookieAuth('webwatch_token')
    .addBearerAuth()
    .build();

  const swaggerDocument = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api/docs', app, swaggerDocument);

  const port = parseInt(process.env.PORT || '3000', 10);
  await app.listen(port);
  console.log(`WebWatch backend running on http://localhost:${port}`);
}

bootstrap();
