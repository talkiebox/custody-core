import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { configureApp } from './config/app.config';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const port = configureApp(app);
  app.enableShutdownHooks();
  await app.listen(port);
}

void bootstrap();
