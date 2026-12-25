import "reflect-metadata";
import type { IncomingMessage, ServerResponse } from "node:http";
import {
  Controller,
  Get,
  Inject,
  Module,
  Param,
  Query,
  BadRequestException,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { parseQuery } from "@talentflow/contracts";
import { MysqlPublicRepository, type PublicRepository } from "./repository.js";
import { Database } from "./domain/database.js";
import { IdentityController } from "./domain/identity-controller.js";
import { ProfileController } from "./domain/profile-controller.js";
import { RecruitmentController } from "./domain/recruitment-controller.js";
import { CvController } from "./domain/cv-controller.js";
import { MediaController } from "./domain/media-controller.js";
import { ToolsController } from "./domain/tools-controller.js";
import { NotificationController } from "./domain/notification-controller.js";
import { SocialController } from "./domain/social-controller.js";
import { ModerationController } from "./domain/moderation-controller.js";
import { NetworkController } from "./domain/network-controller.js";
import { MessagingController } from "./domain/messaging-controller.js";
import { AdminController } from "./domain/admin-controller.js";
import { AdminRecruitmentController } from "./domain/admin-recruitment-controller.js";
import { AdminAiOpsController } from "./domain/admin-ai-ops-controller.js";
import { AdminBusinessSafetyController } from "./domain/admin-business-safety-controller.js";
import { WorkspaceController } from "./domain/workspace-controller.js";
import { IntelligenceController } from "./domain/intelligence-controller.js";
import { InterviewCoachController } from "./domain/interview-coach-controller.js";
import { InterviewQuickVoiceController } from "./domain/interview-quick-voice-controller.js";
import { EduStudioController } from "./domain/edu-studio-controller.js";
import { OnboardingController } from "./domain/onboarding-controller.js";
import { BillingController } from "./domain/billing-controller.js";
import { PlatformAssetsController } from "./domain/platform-assets-controller.js";
import { AiCompanionController } from "./domain/ai-companion-controller.js";
import { DebugBoardController } from "./domain/debug-board-controller.js";
import {
  registerUnhandledErrorReporter,
  SanitizedExceptionFilter,
} from "./domain/security.js";
import { bindPlatformErrorDb, recordPlatformError } from "./domain/platform-errors.js";
const REPOSITORY = Symbol("PublicRepository");
async function available<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch {
    throw new ServiceUnavailableException(
      "Public data temporarily unavailable",
    );
  }
}
function query(value: Record<string, unknown>) {
  try {
    return parseQuery(value);
  } catch {
    throw new BadRequestException("Invalid public search parameters");
  }
}
function identifier(id: string) {
  if (
    !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id)
  )
    throw new NotFoundException();
  return id;
}
@Controller("api/public/v1")
class PublicController {
  constructor(
    @Inject(REPOSITORY) private readonly repository: PublicRepository,
  ) {}
  @Get("jobs") jobs(@Query() value: Record<string, unknown>) {
    const q = query(value);
    return available(() => this.repository.jobs(q));
  }
  @Get("jobs/:id") async job(@Param("id") id: string) {
    identifier(id);
    const job = await available(() => this.repository.job(id));
    if (!job) throw new NotFoundException();
    return job;
  }
  @Get("companies") companies(@Query() value: Record<string, unknown>) {
    const q = query(value);
    return available(() => this.repository.companies(q));
  }
  @Get("companies/:id") async company(@Param("id") id: string) {
    identifier(id);
    const company = await available(() => this.repository.company(id));
    if (!company) throw new NotFoundException();
    return company;
  }
}
@Controller("health")
class HealthController {
  constructor(
    @Inject(REPOSITORY) private readonly repository: PublicRepository,
  ) {}
  @Get() live() {
    return { status: "ok", service: "talentflow-public-api" };
  }
  @Get("ready") async ready() {
    await available(async () => {
      try {
        await this.repository.ready();
      } catch (cause) {
        const rawCode = (cause as { code?: unknown } | null)?.code;
        const code =
          typeof rawCode === "string" && /^[A-Z0-9_]{1,64}$/.test(rawCode)
            ? rawCode
            : "UNKNOWN";
        console.error("Database readiness failed:", code);
        throw cause;
      }
    });
    return { status: "ready" };
  }
}
@Module({})
class AppModule {}
export async function createApp(
  repository: PublicRepository = new MysqlPublicRepository(),
) {
  const app = await NestFactory.create<NestExpressApplication>(
    {
      module: AppModule,
      controllers: [
        PublicController,
        HealthController,
        IdentityController,
        RecruitmentController,
        CvController,
        MediaController,
        ToolsController,
        NotificationController,
        SocialController,
        ModerationController,
        NetworkController,
        MessagingController,
        AdminController,
        AdminRecruitmentController,
        AdminAiOpsController,
        AdminBusinessSafetyController,
        WorkspaceController,
        IntelligenceController,
        InterviewCoachController,
        InterviewQuickVoiceController,
        EduStudioController,
        OnboardingController,
        BillingController,
        PlatformAssetsController,
        AiCompanionController,
        DebugBoardController,
        // Keep the generic users/me/:collection routes behind concrete paths.
        ProfileController,
      ],
      providers: [{ provide: REPOSITORY, useValue: repository }, Database],
    },
    { logger: ["error", "warn"], bodyParser: false },
  );
  app.disable("x-powered-by");
  bindPlatformErrorDb(app.get(Database));
  registerUnhandledErrorReporter((payload) => recordPlatformError(payload));
  app.useGlobalFilters(new SanitizedExceptionFilter());
  app.useBodyParser("json", { limit: "12mb" });
  app.useBodyParser("urlencoded", { limit: "12mb", extended: true });
  app.use(
    (
      _req: unknown,
      res: { setHeader(name: string, value: string): void },
      next: () => void,
    ) => {
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("X-Frame-Options", "DENY");
      res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
      res.setHeader(
        "Content-Security-Policy",
        "default-src 'none'; frame-ancestors 'none'; sandbox",
      );
      next();
    },
  );
  app.enableShutdownHooks();
  return app;
}

// Vercel loads src/app.ts as one Node function; keep the Nest instance warm.
let server: Promise<NestExpressApplication> | undefined;
export default async function handler(
  request: IncomingMessage,
  response: ServerResponse,
) {
  server ??= createApp().then(async (app) => {
    await app.init();
    return app;
  });
  let app: NestExpressApplication;
  try {
    app = await server;
  } catch (error) {
    server = undefined;
    throw error;
  }
  const express = app.getHttpAdapter().getInstance() as (
    request: IncomingMessage,
    response: ServerResponse,
  ) => void;
  express(request, response);
}
