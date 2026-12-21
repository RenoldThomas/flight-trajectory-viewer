/// <reference lib="webworker" />
/**
 * Reads and parses trajectory files off the main thread, so a large file does not freeze the
 * globe. Samples come back as a transferred Float64Array (see trajectory/packed.ts).
 */
import { handleParseRequest, type ParseRequest } from './parseProtocol.ts';

declare const self: DedicatedWorkerGlobalScope;

self.addEventListener('message', (event: MessageEvent<ParseRequest>) => {
  void handleParseRequest(event.data).then(({ response, transfer }) => {
    self.postMessage(response, transfer);
  });
});
