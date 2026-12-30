/** Bagian dari Workers yang dipakai aplikasi ini. */
declare module 'cloudflare:workers' {
  interface DurableObjectState {
    storage: {
      get<T>(key: string): Promise<T | undefined>;
      put(key: string, value: unknown): Promise<void>;
      getAlarm(): Promise<number | null>;
      setAlarm(at: number): Promise<void>;
      deleteAll(): Promise<void>;
    };
  }
  export abstract class DurableObject {
    protected ctx: DurableObjectState;
    constructor(ctx: DurableObjectState, env: unknown);
  }
}
