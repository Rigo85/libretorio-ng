import { Injectable } from '@angular/core';

export interface TurnstileOptions {
  sitekey: string;
  action: 'login';
  theme: 'dark';
  size: 'flexible' | 'compact';
  'response-field': false;
  retry: 'never';
  callback: (token: string) => void;
  'expired-callback': () => void;
  'timeout-callback': () => void;
  'error-callback': () => void;
}
export interface TurnstileApi {
  ready(callback: () => void): void;
  render(element: HTMLElement, options: TurnstileOptions): string;
  remove(id: string): void;
}

let loadSequence = 0;

@Injectable({providedIn: 'root'})
export class TurnstileService {
  private loading?: Promise<TurnstileApi>;

  load(): Promise<TurnstileApi> {
    if (this.loading) return this.loading;
    this.loading = new Promise<TurnstileApi>((resolve, reject) => {
      const script = document.createElement('script');
      const callbackName = `__libretorioTurnstileLoaded${++loadSequence}`;
      const globals = window as unknown as Window & {turnstile?: TurnstileApi} & Record<string, unknown>;
      script.src = `https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=${callbackName}`;
      script.async = true;
      let settled = false;
      const cleanup = () => {
        clearTimeout(timer);
        script.onload = script.onerror = null;
        delete globals[callbackName];
      };
      const fail = () => {
        if (settled) return;
        settled = true;
        cleanup();
        script.remove();
        this.loading = undefined;
        reject(new Error('Turnstile unavailable'));
      };
      const timer = setTimeout(fail, 15_000);
      script.onerror = fail;
      // The provider rejects ready() when api.js was loaded asynchronously.
      globals[callbackName] = () => {
        if (settled) return;
        const api = globals.turnstile;
        if (!api || typeof api.render !== 'function' || typeof api.remove !== 'function') { fail(); return; }
        settled = true;
        cleanup();
        resolve(api);
      };
      try { document.head.appendChild(script); } catch { queueMicrotask(fail); }
    });
    return this.loading;
  }
}
