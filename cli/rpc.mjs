import { setTimeout as wait } from 'node:timers/promises';

export async function rpcFetch(url, params, send = fetch, sleep = wait) {
  const { method } = JSON.parse(params.body);
  const read = /^get[A-Z]/.test(method);
  const signal = params.signal ?? AbortSignal.timeout(20000);
  for (let retry = 0; ; retry++) {
    const response = await send(url, { ...params, signal, redirect: 'error' });
    const json = response.ok && response.headers.get('content-type')?.includes('json');
    const limited = response.status === 429 ||
      (json && (await response.clone().json()).error?.code === 429);
    if (!limited) return response;
    await response.body?.cancel();
    const header = response.headers.get('retry-after');
    const delay = Math.max(1000 * 2 ** retry,
      Number.isFinite(Number(header)) ? Number(header) * 1000 : Date.parse(header) - Date.now() || 0);
    if (!read || retry >= 3 || delay > 5000)
      throw Error('Devnet RPC rate limit. Wait and check History before retrying. Use Resume withdrawal if available.');
    await sleep(delay, undefined, { signal });
  }
}
