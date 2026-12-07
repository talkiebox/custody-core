import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';

const apiPrefix = 'api/v1';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  const port = Number(app.get(ConfigService).get('PORT', 3001));
  app.setGlobalPrefix(apiPrefix);
  app.enableShutdownHooks();

  const swaggerConfig = new DocumentBuilder()
    .setTitle('Portfolio Blockchain Gateway')
    .setDescription('Gateway API for portfolio blockchain services')
    .setVersion('1.0')
    .addBearerAuth()
    .addServer(`http://localhost:${port}`, 'Local')
    .build();

  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api', app, document);

  await app.listen(port, app.get(ConfigService).get<string>('HOST', '127.0.0.1'));
}

void bootstrap();
