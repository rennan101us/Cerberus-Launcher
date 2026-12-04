export interface KeyStatus {
  key: string;
  provider: "google" | "groq" | "nvidia";
  inCooldownUntil: number;
  failureCount: number;
}

export class CerberusKeyBalancer {
  private googleKeys: KeyStatus[] = [];
  private groqKeys: KeyStatus[] = [];
  private nvidiaKeys: KeyStatus[] = [];
  private currentGoogleIndex = 0;
  private currentGroqIndex = 0;
  private currentNvidiaIndex = 0;
  private readonly cooldownMs = 60000; // 60 segundos de cooldown ao receber 429

  constructor(
    googleKeys: string[] = [],
    groqKeysInput?: string[] | string,
    nvidiaKeysInput?: string[] | string
  ) {
    this.setKeys(googleKeys, groqKeysInput, nvidiaKeysInput);
  }

  public setKeys(
    googleKeys: string[],
    groqKeysInput?: string[] | string,
    nvidiaKeysInput?: string[] | string
  ): void {
    const validGoogle = Array.from(new Set(googleKeys.map((k) => k.trim()))).filter(
      (k) => k.length > 0
    );
    this.googleKeys = validGoogle.map((key) => {
      const existing = this.googleKeys.find((k) => k.key === key);
      return existing || { key, provider: "google", inCooldownUntil: 0, failureCount: 0 };
    });

    const rawGroq = Array.isArray(groqKeysInput)
      ? groqKeysInput
      : groqKeysInput
      ? [groqKeysInput]
      : [];
    const validGroq = Array.from(new Set(rawGroq.map((k) => k.trim()))).filter(
      (k) => k.length > 0
    );
    this.groqKeys = validGroq.map((key) => {
      const existing = this.groqKeys.find((k) => k.key === key);
      return existing || { key, provider: "groq", inCooldownUntil: 0, failureCount: 0 };
    });

    const rawNvidia = Array.isArray(nvidiaKeysInput)
      ? nvidiaKeysInput
      : nvidiaKeysInput
      ? [nvidiaKeysInput]
      : [];
    const validNvidia = Array.from(new Set(rawNvidia.map((k) => k.trim()))).filter(
      (k) => k.length > 0
    );
    this.nvidiaKeys = validNvidia.map((key) => {
      const existing = this.nvidiaKeys.find((k) => k.key === key);
      return existing || { key, provider: "nvidia", inCooldownUntil: 0, failureCount: 0 };
    });
  }

  public getAvailableGoogleKey(): string | null {
    return this.pickAvailableKey(this.googleKeys, () => {
      const idx = this.currentGoogleIndex;
      this.currentGoogleIndex = (this.currentGoogleIndex + 1) % this.googleKeys.length;
      return idx;
    });
  }

  public getAvailableGroqKey(): string | null {
    return this.pickAvailableKey(this.groqKeys, () => {
      const idx = this.currentGroqIndex;
      this.currentGroqIndex = (this.currentGroqIndex + 1) % this.groqKeys.length;
      return idx;
    });
  }

  public getAvailableNvidiaKey(): string | null {
    return this.pickAvailableKey(this.nvidiaKeys, () => {
      const idx = this.currentNvidiaIndex;
      this.currentNvidiaIndex = (this.currentNvidiaIndex + 1) % this.nvidiaKeys.length;
      return idx;
    });
  }

  private pickAvailableKey(list: KeyStatus[], advanceFn: () => number): string | null {
    if (list.length === 0) return null;
    const now = Date.now();
    for (let i = 0; i < list.length; i++) {
      const idx = advanceFn();
      const candidate = list[idx];
      if (candidate.inCooldownUntil <= now) {
        return candidate.key;
      }
    }
    return null;
  }

  public reportRateLimit(provider: "google" | "groq" | "nvidia", key: string): void {
    const list = this.getList(provider);
    const entry = list.find((k) => k.key === key);
    if (entry) {
      entry.failureCount++;
      entry.inCooldownUntil = Date.now() + this.cooldownMs;
    }
  }

  public reportSuccess(provider: "google" | "groq" | "nvidia", key: string): void {
    const list = this.getList(provider);
    const entry = list.find((k) => k.key === key);
    if (entry) {
      entry.failureCount = 0;
      entry.inCooldownUntil = 0;
    }
  }

  private getList(provider: "google" | "groq" | "nvidia"): KeyStatus[] {
    if (provider === "google") return this.googleKeys;
    if (provider === "groq") return this.groqKeys;
    return this.nvidiaKeys;
  }

  public getStatus(): {
    googleTotal: number;
    googleActive: number;
    groqTotal: number;
    groqActive: number;
    nvidiaTotal: number;
    nvidiaActive: number;
  } {
    const now = Date.now();
    return {
      googleTotal: this.googleKeys.length,
      googleActive: this.googleKeys.filter((k) => k.inCooldownUntil <= now).length,
      groqTotal: this.groqKeys.length,
      groqActive: this.groqKeys.filter((k) => k.inCooldownUntil <= now).length,
      nvidiaTotal: this.nvidiaKeys.length,
      nvidiaActive: this.nvidiaKeys.filter((k) => k.inCooldownUntil <= now).length,
    };
  }
}
