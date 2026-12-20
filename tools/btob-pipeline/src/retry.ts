import Anthropic from "@anthropic-ai/sdk";

/** 再試行すれば直る見込みのある失敗（検索ツールの一時エラーなど、HTTP以外の理由で投げる） */
export class TransientError extends Error {}

/** 再試行を使い切った。上位では再試行しない */
export class RetryExhaustedError extends Error {
  readonly attempts: number;
  constructor(message: string, attempts: number, options?: ErrorOptions) {
    super(message, options);
    this.attempts = attempts;
  }
}

export type RetryPolicy = {
  /** 初回のあとに何回まで再試行するか */
  retries: number;
  baseDelayMs: number;
  maxDelayMs: number;
};

export const DEFAULT_RETRY: RetryPolicy = { retries: 2, baseDelayMs: 2_000, maxDelayMs: 60_000 };

/** 認証・入力不正・拒否などは何度やっても同じなので再試行しない */
export function isTransient(err: unknown): boolean {
  if (err instanceof RetryExhaustedError) return false;
  if (err instanceof TransientError) return true;
  if (err instanceof Anthropic.APIConnectionError) return true;
  if (err instanceof Anthropic.APIError) {
    const s = err.status;
    // ストリーム途中の overloaded などは status なしで届く
    if (s === undefined) return true;
    return s === 408 || s === 409 || s === 429 || s >= 500;
  }
  return false;
}

function retryAfterMs(err: unknown): number | undefined {
  if (!(err instanceof Anthropic.APIError) || !err.headers) return undefined;
  const raw = err.headers.get("retry-after");
  if (!raw) return undefined;
  const sec = Number(raw);
  if (Number.isFinite(sec) && sec >= 0) return sec * 1000;
  const at = Date.parse(raw);
  return Number.isNaN(at) ? undefined : Math.max(0, at - Date.now());
}

/**
 * 指数バックオフ＋ジッター（equal jitter）。n回目の待ちは base×2^(n-1) の半分〜全部。
 * 同時に失敗した複数の実行が、同じ瞬間に再試行して再び混雑させるのを避ける。
 * サーバーが retry-after を返したら、それより短くはしない。
 */
export function backoffMs(attempt: number, policy: RetryPolicy, err: unknown, random = Math.random): number {
  const exp = Math.min(policy.maxDelayMs, policy.baseDelayMs * 2 ** (attempt - 1));
  const jittered = exp / 2 + random() * (exp / 2);
  return Math.min(policy.maxDelayMs, Math.max(jittered, retryAfterMs(err) ?? 0));
}

export type RetryDeps = {
  sleep: (ms: number) => Promise<void>;
  random: () => number;
  onRetry: (info: { label: string; attempt: number; delayMs: number; error: unknown }) => void;
};

export const realSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export async function withRetry<T>(
  label: string,
  fn: (attempt: number) => Promise<T>,
  policy: RetryPolicy = DEFAULT_RETRY,
  deps: Partial<RetryDeps> = {},
): Promise<T> {
  const sleep = deps.sleep ?? realSleep;
  const random = deps.random ?? Math.random;
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn(attempt);
    } catch (err) {
      if (!isTransient(err)) throw err;
      if (attempt >= policy.retries) {
        const reason = err instanceof Error ? err.message : String(err);
        throw new RetryExhaustedError(`${label}: ${policy.retries}回再試行しても失敗しました（最後のエラー: ${reason}）`, attempt + 1, { cause: err });
      }
      const delayMs = backoffMs(attempt + 1, policy, err, random);
      deps.onRetry?.({ label, attempt: attempt + 1, delayMs, error: err });
      await sleep(delayMs);
    }
  }
}
