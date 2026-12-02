import { fakeAsync, flushMicrotasks, tick } from '@angular/core/testing';
import { TurnstileApi, TurnstileService } from './turnstile.service';

describe('Turnstile script loader', () => {
  let script: HTMLScriptElement;
  let service: TurnstileService;
  const globals=window as unknown as Window & {turnstile?: TurnstileApi} & Record<string, unknown>;
  const callbackName=()=>new URL(script.src).searchParams.get('onload')!;
  const callback=()=>globals[callbackName()] as ()=>void;
  beforeEach(() => {
    service=new TurnstileService();
    spyOn(document.head,'appendChild').and.callFake(<T extends Node>(node:T):T => {script=node as unknown as HTMLScriptElement;return node;});
  });
  afterEach(() => {delete globals.turnstile;});
  it('waits for the provider onload callback without calling ready on an async script', fakeAsync(() => {
    let loaded=false;
    const ready=jasmine.createSpy('ready').and.throwError('Remove async/defer before using ready');
    const api:TurnstileApi={ready,render:()=>'',remove:()=>{}};
    globals.turnstile=api;
    const first=service.load();first.then(()=>loaded=true);expect(service.load()).toBe(first);
    expect(document.head.appendChild).toHaveBeenCalledTimes(1);
    const url=new URL(script.src);
    expect(url.origin+url.pathname).toBe('https://challenges.cloudflare.com/turnstile/v0/api.js');
    expect(url.searchParams.get('render')).toBe('explicit');expect(script.async).toBeTrue();
    const name=callbackName();const onload=callback();
    script.dispatchEvent(new Event('load'));flushMicrotasks();expect(loaded).toBeFalse();
    onload();flushMicrotasks();expect(loaded).toBeTrue();expect(ready).not.toHaveBeenCalled();
    expect(globals[name]).toBeUndefined();tick(15_001);
    expect(service.load()).toBe(first);
  }));
  it('ignores callbacks from a timed out load after a retry starts', fakeAsync(() => {
    let loaded=false,failures=0;
    service.load().catch(()=>failures++);const oldCallback=callback(),oldName=callbackName();
    tick(15_001);flushMicrotasks();expect(failures).toBe(1);expect(globals[oldName]).toBeUndefined();
    service.load().then(()=>loaded=true);expect(callbackName()).not.toBe(oldName);
    globals.turnstile={ready:()=>{throw Error('Must not call ready');},render:()=>'',remove:()=>{}};
    oldCallback();flushMicrotasks();expect(loaded).toBeFalse();
    callback()();flushMicrotasks();expect(loaded).toBeTrue();tick(15_001);
  }));
  it('rejects a provider callback without a usable API and allows retry', fakeAsync(() => {
    let failures=0;service.load().catch(()=>failures++);const name=callbackName();callback()();
    flushMicrotasks();expect(failures).toBe(1);expect(globals[name]).toBeUndefined();
    service.load().catch(()=>failures++);script.dispatchEvent(new Event('error'));flushMicrotasks();
    expect(failures).toBe(2);tick(15_001);
  }));
  it('times out and allows an explicit new attempt', fakeAsync(() => {
    let failures=0;service.load().catch(()=>failures++);tick(15_001);flushMicrotasks();expect(failures).toBe(1);
    service.load().catch(()=>failures++);expect(document.head.appendChild).toHaveBeenCalledTimes(2);
    script.dispatchEvent(new Event('error'));flushMicrotasks();expect(failures).toBe(2);
  }));
});
