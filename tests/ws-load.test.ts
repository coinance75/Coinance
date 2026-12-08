import assert from 'node:assert/strict';
import { after, describe, it } from 'node:test';
import { createCoinanceServer } from '../backend/src/server.ts';

const CHANNELS = [
  'btcusdt@ticker',
  'btcusdt@depth@100ms',
  'ethusdt@ticker',
  'xauusd@ticker',
] as const;

interface StreamEnvelope {
  result?: unknown;
  id?: string | number | null;
  subscribed?: string[];
  stream?: string;
  data?: {
    timestamp?: number;
    E?: number;
    u?: number;
    U?: number;
    symbol?: string;
    s?: string;
  };
}

interface ClientMetrics {
  ws: WebSocket;
  ackReceived: boolean;
  subscribedCount: number;
  receivedByStream: Map<string, number>;
  depthSeqIds: number[];
  latenciesMs: number[];
}

function openAndRunClient(
  wsUrl: string,
  clientIndex: number,
  minDepthFrames: number,
): Promise<ClientMetrics> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    const metrics: ClientMetrics = {
      ws,
      ackReceived: false,
      subscribedCount: 0,
      receivedByStream: new Map(),
      depthSeqIds: [],
      latenciesMs: [],
    };

    const timeout = setTimeout(() => {
      reject(
        new Error(
          `Client ${clientIndex} timed out waiting for ack/frames (ack=${metrics.ackReceived}, depth=${metrics.depthSeqIds.length}, streams=${Array.from(metrics.receivedByStream.keys()).join(',')})`,
        ),
      );
    }, 10_000);

    const checkComplete = () => {
      if (!metrics.ackReceived) return;
      if (metrics.depthSeqIds.length < minDepthFrames) return;
      for (const ch of CHANNELS) {
        if ((metrics.receivedByStream.get(ch) ?? 0) < 1) return;
      }
      clearTimeout(timeout);
      resolve(metrics);
    };

    ws.addEventListener('open', () => {
      ws.send(
        JSON.stringify({
          method: 'SUBSCRIBE',
          params: [...CHANNELS],
          id: clientIndex + 1,
        }),
      );
    });

    ws.addEventListener('message', (event) => {
      const receivedAt = Date.now();
      let msg: StreamEnvelope;
      try {
        msg = JSON.parse(String(event.data)) as StreamEnvelope;
      } catch {
        return;
      }

      if (Array.isArray(msg.subscribed)) {
        metrics.ackReceived = true;
        metrics.subscribedCount = msg.subscribed.length;
        checkComplete();
        return;
      }

      if (msg.stream && msg.data) {
        metrics.receivedByStream.set(
          msg.stream,
          (metrics.receivedByStream.get(msg.stream) ?? 0) + 1,
        );

        const publishedAt = msg.data.timestamp ?? msg.data.E;
        if (typeof publishedAt === 'number') {
          metrics.latenciesMs.push(Math.max(0, receivedAt - publishedAt));
        }

        if (msg.stream === 'btcusdt@depth@100ms' && typeof msg.data.u === 'number') {
          metrics.depthSeqIds.push(msg.data.u);
        }

        checkComplete();
      }
    });

    ws.addEventListener('error', () => {
      clearTimeout(timeout);
      reject(new Error(`WebSocket error on client ${clientIndex}`));
    });
  });
}

function closeClient(ws: WebSocket): Promise<void> {
  if (ws.readyState === WebSocket.CLOSED) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      resolve();
    }, 2_000);
    ws.addEventListener(
      'close',
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
    ws.close(1000, 'Load test complete');
  });
}

describe('MarketGateway WebSocket Load Test', () => {
  const server = createCoinanceServer({
    port: 0,
    host: '127.0.0.1',
    upstreamEnabled: false,
    tickIntervalMs: 50,
  });

  after(async () => {
    await server.stop();
  });

  it('multiplexes 40 concurrent WebSocket clients with monotonic depth seqId, sub-250ms latency, and zero leaks', async () => {
    const info = await server.start();
    const clientCount = 40;
    const minDepthFrames = 3;

    const results = await Promise.all(
      Array.from({ length: clientCount }, (_, idx) =>
        openAndRunClient(info.wsUrl, idx, minDepthFrames),
      ),
    );

    assert.equal(server.gateway.getClientCount(), clientCount);
    assert.equal(server.gateway.getSubscriptionCount(), CHANNELS.length);

    let maxLatencyMs = 0;
    let totalFrames = 0;

    for (let i = 0; i < results.length; i += 1) {
      const m = results[i];
      assert.equal(m.ackReceived, true, `Client ${i} missing subscribe ack`);
      assert.equal(m.subscribedCount, CHANNELS.length);

      for (const ch of CHANNELS) {
        assert.ok(
          (m.receivedByStream.get(ch) ?? 0) >= 1,
          `Client ${i} received no frames for ${ch}`,
        );
      }

      assert.ok(m.depthSeqIds.length >= minDepthFrames);
      for (let j = 1; j < m.depthSeqIds.length; j += 1) {
        assert.ok(
          m.depthSeqIds[j] > m.depthSeqIds[j - 1],
          `Non-monotonic depth seqId on client ${i}: ${m.depthSeqIds[j - 1]} -> ${m.depthSeqIds[j]}`,
        );
      }

      for (const lat of m.latenciesMs) {
        totalFrames += 1;
        if (lat > maxLatencyMs) maxLatencyMs = lat;
      }
    }

    assert.ok(totalFrames >= clientCount * CHANNELS.length);
    assert.ok(
      maxLatencyMs < 250,
      `Expected sub-250ms local latency, got max ${maxLatencyMs}ms`,
    );

    await Promise.all(results.map((m) => closeClient(m.ws)));

    // Allow server socket close handlers to flush
    await new Promise((resolve) => setTimeout(resolve, 50));

    assert.equal(server.gateway.getClientCount(), 0);
    assert.equal(server.gateway.getSubscriptionCount(), 0);

    await server.stop();

    assert.equal(server.gateway.getClientCount(), 0);
    assert.equal(server.gateway.getSubscriptionCount(), 0);
    assert.equal(server.pubsub.isConnected(), false);
  });
});
