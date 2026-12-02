import { AfterViewInit, Component, ElementRef, EventEmitter, Input, NgZone, OnDestroy, Output, ViewChild, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Subscription, timeout } from 'rxjs';
import { TurnstileApi, TurnstileService } from '../../services/turnstile.service';

export interface LoginChallengeState {ready: boolean; token?: string}

@Component({
  selector: 'app-login-challenge',
  template: `
    <div #widget class="challenge-widget" [hidden]="state() === 'disabled'" [style.min-height.px]="compact() ? 140 : 65"></div>
    @if (state() === 'loading') { <p class="small mt-2" role="status">Cargando verificación...</p> }
    @if (state() === 'error') {
      <div class="d-flex align-items-center gap-2 my-2" role="alert">
        <span class="small">No se pudo completar la verificación.</span>
        <button type="button" class="btn btn-outline-secondary" title="Reintentar verificación" aria-label="Reintentar verificación" [disabled]="busy" (click)="refresh()">
          <i class="bi bi-arrow-clockwise" aria-hidden="true"></i>
        </button>
      </div>
    }
  `,
  styles: [`:host{display:block;margin-bottom:1rem;min-width:0}.challenge-widget{display:flex;justify-content:center}.challenge-widget[hidden]{display:none}`]
})
export class LoginChallengeComponent implements AfterViewInit, OnDestroy {
  @Input() busy = false;
  @Output() changed = new EventEmitter<LoginChallengeState>();
  @ViewChild('widget', {static: true}) widget!: ElementRef<HTMLElement>;
  readonly state = signal<'loading' | 'verifying' | 'ready' | 'disabled' | 'error'>('loading');
  readonly compact = signal(false);
  private subscription?: Subscription;
  private api?: TurnstileApi;
  private widgetId?: string;
  private generation = 0;
  private observer?: ResizeObserver;
  private destroyed = false;

  constructor(private http: HttpClient, private turnstile: TurnstileService, private zone: NgZone) {}

  ngAfterViewInit(): void {
    queueMicrotask(() => {
      if (this.destroyed) return;
      this.compact.set(this.widget.nativeElement.clientWidth < 300);
      this.refresh();
      this.observer = new ResizeObserver(entries => {
        const compact = entries[0].contentRect.width < 300;
        if (!this.busy && this.state() !== 'disabled' && compact !== this.compact()) {
          this.zone.run(() => { this.compact.set(compact); this.refresh(); });
        }
      });
      this.observer.observe(this.widget.nativeElement);
    });
  }

  refresh(): void {
    if (this.destroyed || this.busy) return;
    const generation = ++this.generation;
    this.subscription?.unsubscribe();
    this.removeWidget();
    this.state.set('loading');
    this.changed.emit({ready: false});
    this.subscription = this.http.get<{enabled: boolean; siteKey?: string}>('/api/login-challenge', {withCredentials: true}).pipe(timeout(10_000)).subscribe({
      next: config => {
        if (config?.enabled === false) {
          this.state.set('disabled');
          this.changed.emit({ready: true});
        } else if (config?.enabled === true && typeof config.siteKey === 'string' && config.siteKey) {
          void this.render(config.siteKey, generation);
        } else this.fail(generation);
      },
      error: () => this.fail(generation)
    });
  }

  private async render(siteKey: string, generation: number): Promise<void> {
    try {
      const api = await this.turnstile.load();
      if (this.destroyed || generation !== this.generation) return;
      this.api = api;
      this.state.set('verifying');
      this.widgetId = api.render(this.widget.nativeElement, {
        sitekey: siteKey, action: 'login', theme: 'dark', size: this.compact() ? 'compact' : 'flexible',
        'response-field': false, retry: 'never',
        callback: token => this.zone.run(() => {
          if (this.destroyed || generation !== this.generation) return;
          if (!token || token.length > 2048) { this.fail(generation); return; }
          this.state.set('ready');
          this.changed.emit({ready: true, token});
        }),
        'expired-callback': () => this.zone.run(() => this.fail(generation)),
        'timeout-callback': () => this.zone.run(() => this.fail(generation)),
        'error-callback': () => this.zone.run(() => this.fail(generation))
      });
    } catch { this.zone.run(() => this.fail(generation)); }
  }

  private fail(generation: number): void {
    if (this.destroyed || generation !== this.generation) return;
    this.state.set('error');
    this.changed.emit({ready: false});
  }

  private removeWidget(): void {
    if (this.widgetId !== undefined) {
      try { this.api?.remove(this.widgetId); } catch { /* The iframe may already be detached. */ }
      this.widgetId = undefined;
    }
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    ++this.generation;
    this.subscription?.unsubscribe();
    this.observer?.disconnect();
    this.removeWidget();
  }
}
