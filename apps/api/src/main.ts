import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import helmet from "helmet";
import { AppModule } from "./app.module";
import { JsonLogger } from "./common/json-logger.service";
import { APP_CONFIG, type AppConfig } from "./config/configuration";
import type { NestExpressApplication } from "@nestjs/platform-express";

const API_PREFIX = "api/v1";

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bufferLogs: true });
  const config = app.get<AppConfig>(APP_CONFIG);

  app.useLogger(new JsonLogger(config.logLevel));
  app.set("trust proxy", 1);

  app.use(
    helmet({
      contentSecurityPolicy: config.isProduction ? undefined : false,
      crossOriginResourcePolicy: { policy: "same-site" },
    }),
  );

  app.enableCors({
    origin: config.corsOrigins.length > 0 ? config.corsOrigins : false,
    credentials: true,
    methods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: ["content-type", "authorization", "x-request-id", "x-break-glass-reason"],
    exposedHeaders: ["x-request-id"],
    maxAge: 600,
  });

  app.setGlobalPrefix(API_PREFIX);
  app.enableShutdownHooks();

  if (!config.isProduction) {
    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder()
        .setTitle("Gohar Medical Trust HIMS API")
        .setDescription(
          "Hospital information management REST API. Versioned under /api/v1. " +
            "All routes except health and auth/session require a verified Supabase session.",
        )
        .setVersion("1.0.0")
        .addBearerAuth()
        .addCookieAuth(config.auth.cookieName)
        .build(),
      { ignoreGlobalPrefix: false },
    );
    SwaggerModule.setup(`${API_PREFIX}/docs`, app, document, {
      swaggerOptions: { persistAuthorization: true },
    });
  }

  await app.listen(config.port, "0.0.0.0");
}

void bootstrap();
