import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { AppModule } from './app.module';
import { configureApp } from './config/app.config';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  const port = configureApp(app);
  app.enableShutdownHooks();
  await app.listen(port, app.get(ConfigService).get<string>('HOST', '127.0.0.1'));
}

void bootstrap();
