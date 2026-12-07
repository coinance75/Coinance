import { RealtimeFeedRunner } from './engineCore';
import type { WorkerInMessage, WorkerOutMessage } from './types';

interface WorkerScopeLike {
  postMessage(message: WorkerOutMessage): void;
  onmessage: ((event: MessageEvent<WorkerInMessage>) => void) | null;
}

const workerSelf = globalThis as unknown as WorkerScopeLike;

const runner = new RealtimeFeedRunner((msg: WorkerOutMessage) => {
  workerSelf.postMessage(msg);
});

workerSelf.onmessage = (event: MessageEvent<WorkerInMessage>) => {
  if (!event.data) return;
  runner.handleMessage(event.data);
};
