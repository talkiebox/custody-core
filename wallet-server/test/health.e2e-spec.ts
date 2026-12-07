import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { getDataSourceToken } from '@nestjs/typeorm';
import { randomBytes, randomUUID } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { WalletsService } from '../src/wallets/wallets.service';

describe('Wallet HTTP API (e2e)', () => {
  let app: INestApplication | undefined;
  const token = randomBytes(32).toString('hex');
  const wallets = { operator: jest.fn(), find: jest.fn(), sign: jest.fn() };

  beforeAll(async () => {
    process.env.INTERNAL_API_TOKEN = token;
    const fixture = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(getDataSourceToken()).useValue({
        options: { type: 'postgres' }, entityMetadatas: [], isInitialized: true, destroy: jest.fn(),
      })
      .overrideProvider(WalletsService).useValue(wallets).compile();
    app = fixture.createNestApplication();
    app.setGlobalPrefix('api/v1');
    await app.init();
  });
  afterAll(async () => { await app?.close(); delete process.env.INTERNAL_API_TOKEN; });

  it('provides health without a real database', async () => {
    await request(app!.getHttpServer()).get('/api/v1/health').expect(200);
  });
  it('rejects unauthorized signing before any wallet access', async () => {
    await request(app!.getHttpServer()).post(`/api/v1/wallets/${randomUUID()}/sign`).send({}).expect(401);
    expect(wallets.sign).not.toHaveBeenCalled();
  });
  it('routes operator lookup before the dynamic wallet ID route', async () => {
    wallets.operator.mockResolvedValue({ id: randomUUID(), type: 'OPERATOR', address: 'public-address', chainId: '11155111' });
    await request(app!.getHttpServer()).get('/api/v1/wallets/operator').set('Authorization', `Bearer ${token}`)
      .expect(200).expect(response => expect(response.body.type).toBe('OPERATOR'));
    expect(wallets.operator).toHaveBeenCalledTimes(1);
    expect(wallets.find).not.toHaveBeenCalled();
  });

  it('permits authenticated metadata requests', async () => {
    const id = randomUUID();
    wallets.find.mockResolvedValue({ id, address: 'public-address', chainId: '11155111' });
    await request(app!.getHttpServer()).get(`/api/v1/wallets/${id}`)
      .set('Authorization', `Bearer ${token}`).expect(200).expect({ id, address: 'public-address', chainId: '11155111' });
  });
});
