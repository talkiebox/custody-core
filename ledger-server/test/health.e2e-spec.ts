import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/config/app.config';

describe('Ledger HTTP API (e2e)', () => {
  let app: INestApplication | undefined;

  beforeAll(async () => {
    const moduleFixture = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(getDataSourceToken())
      .useValue({
        options: { type: 'postgres' },
        entityMetadatas: [],
        isInitialized: true,
        destroy: jest.fn().mockResolvedValue(undefined),
      })
      .compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  it('GET /api/v1/health returns process liveness', async () => {
    const response = await request(app!.getHttpServer())
      .get('/api/v1/health')
      .expect(200);

    expect(response.body).toMatchObject({ status: 'ok', service: 'ledger-server' });
    expect(new Date(response.body.timestamp).toISOString()).toBe(response.body.timestamp);
  });

  it('protects withdrawal APIs without touching the database', async () => {
    await request(app!.getHttpServer()).post('/api/v1/withdrawals').send({}).expect(401);
    await request(app!.getHttpServer()).get('/api/v1/withdrawals').expect(401);
  });

  it('exposes Swagger UI', async () => {
    await request(app!.getHttpServer()).get('/api/').expect(200).expect('Content-Type', /html/);
  });

  it('documents prefixed paths with an origin-only server URL from configuration', async () => {
    const response = await request(app!.getHttpServer()).get('/api-json').expect(200);

    expect(response.body.servers).toEqual([{ url: 'http://localhost:3103', description: 'Local' }]);
    expect(response.body.paths['/api/v1/health'].get).toBeDefined();
    expect(response.body.paths['/health']).toBeUndefined();
  });
});
