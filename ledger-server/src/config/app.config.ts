import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

export function configureApp(app: INestApplication): number {
  const port = app.get(ConfigService).getOrThrow<number>('PORT');
  app.setGlobalPrefix('api/v1');

  const swaggerConfig = new DocumentBuilder()
    .setTitle('Custody Core Ledger')
    .setDescription('Ledger service for withdrawal orchestration and transaction history. Currently exposes health only.')
    .setVersion('1.0')
    .addServer(`http://localhost:${port}`, 'Local')
    .build();

  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api', app, document);

  return port;
}
