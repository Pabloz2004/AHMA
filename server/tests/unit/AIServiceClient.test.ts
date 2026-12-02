import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import { AIServiceClient, AIServiceUnavailableError } from '../../src/applogic/AIServiceClient';

let server: http.Server | null = null;

async function serve(handler: http.RequestListener): Promise<string> {
  server = http.createServer(handler);
  await new Promise<void>((resolve) => server!.listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${(server!.address() as AddressInfo).port}`;
}

afterEach(async () => {
  if (server) {
    server.closeAllConnections();
    await new Promise((resolve) => server!.close(resolve));
    server = null;
  }
});

describe('AIServiceClient', () => {
  it('UT-05-11 posts the model and the symptom only and returns the reply', async () => {
    let received = '';
    const url = await serve((req, res) => {
      req.on('data', (c) => (received += c));
      req.on('end', () => {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end('{"probableCause":"Dirty filter","recommendedStep":"Replace it","safetyCritical":true}');
      });
    });
    const client = new AIServiceClient(url, 2000);
    const reply = await client.requestDiagnosis('MODEL-1', 'Weak airflow');
    expect(JSON.parse(received)).toEqual({ applianceModel: 'MODEL-1', symptom: 'Weak airflow' });
    expect(client.extractProbableCause(reply)).toBe('Dirty filter');
    expect(client.extractRecommendedStep(reply)).toBe('Replace it');
    expect(client.extractSafetyCritical(reply)).toBe(true);
  });

  it('UT-05-12 gives up after the timeout (10 seconds in the app, shorter here)', async () => {
    const url = await serve(() => undefined);
    const client = new AIServiceClient(url, 300);
    const started = Date.now();
    await expect(client.requestDiagnosis('M', 'S')).rejects.toBeInstanceOf(AIServiceUnavailableError);
    expect(Date.now() - started).toBeLessThan(2000);
  });

  it('UT-05-13 an error status or a closed port means unavailable', async () => {
    const url = await serve((_req, res) => {
      res.writeHead(503);
      res.end();
    });
    await expect(new AIServiceClient(url, 1000).requestDiagnosis('M', 'S')).rejects.toBeInstanceOf(AIServiceUnavailableError);
    await expect(new AIServiceClient('http://127.0.0.1:9', 1000).requestDiagnosis('M', 'S')).rejects.toBeInstanceOf(AIServiceUnavailableError);
  });

  it('UT-05-14 the default timeout is 10 seconds', () => {
    expect((new AIServiceClient() as unknown as { timeoutMs: number }).timeoutMs).toBe(10_000);
  });
});
