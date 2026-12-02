import { ComponentFixture, TestBed, fakeAsync, flushMicrotasks, tick } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { LoginChallengeComponent } from './login-challenge.component';
import { TurnstileApi, TurnstileOptions, TurnstileService } from '../../services/turnstile.service';

describe('Login challenge', () => {
  let fixture: ComponentFixture<LoginChallengeComponent>;
  let component: LoginChallengeComponent;
  let http: HttpTestingController;
  let loader: jasmine.SpyObj<TurnstileService>;
  let api: jasmine.SpyObj<TurnstileApi>;
  let changed: jasmine.Spy;
  beforeEach(() => {
    api=jasmine.createSpyObj('api',['ready','render','remove']);api.render.and.returnValue('widget');
    loader=jasmine.createSpyObj('loader',['load']);loader.load.and.resolveTo(api);
    TestBed.configureTestingModule({imports:[LoginChallengeComponent],providers:[provideHttpClient(),provideHttpClientTesting(),{provide:TurnstileService,useValue:loader}]});
    fixture=TestBed.createComponent(LoginChallengeComponent);component=fixture.componentInstance;
    http=TestBed.inject(HttpTestingController);changed=jasmine.createSpy('changed');component.changed.subscribe(changed);
  });
  afterEach(() => {fixture.destroy();http.verify();});
  function open() {fixture.detectChanges();flushMicrotasks();}
  function enabled() {
    open();http.expectOne('/api/login-challenge').flush({enabled:true,siteKey:'sitekey'});flushMicrotasks();
    return api.render.calls.mostRecent().args[1] as TurnstileOptions;
  }
  it('loads no external script when the backend explicitly disables Turnstile', fakeAsync(() => {
    open();http.expectOne('/api/login-challenge').flush({enabled:false});
    expect(loader.load).not.toHaveBeenCalled();expect(changed).toHaveBeenCalledWith({ready:true});
    expect(component.state()).toBe('disabled');
  }));
  it('does not treat a missing endpoint or malformed configuration as disabled', fakeAsync(() => {
    open();http.expectOne('/api/login-challenge').flush({}, {status:404,statusText:'Not found'});
    expect(component.state()).toBe('error');expect(changed).not.toHaveBeenCalledWith({ready:true});
    component.refresh();http.expectOne('/api/login-challenge').flush({});expect(component.state()).toBe('error');
  }));
  it('bounds config loading and lets the user retry', fakeAsync(() => {
    open();const request=http.expectOne('/api/login-challenge');tick(10_001);
    expect(request.cancelled).toBeTrue();expect(component.state()).toBe('error');
    component.refresh();http.expectOne('/api/login-challenge').flush({enabled:false});expect(component.state()).toBe('disabled');
  }));
  it('requires success and clears the token on expiry, timeout and widget error', fakeAsync(() => {
    const options=enabled();
    expect(options.action).toBe('login');expect(options['response-field']).toBeFalse();
    for (const event of ['expired-callback','timeout-callback','error-callback'] as const) {
      options.callback('valid');expect(changed).toHaveBeenCalledWith({ready:true,token:'valid'});
      options[event]();expect(changed.calls.mostRecent().args[0]).toEqual({ready:false});expect(component.state()).toBe('error');
    }
  }));
  it('removes the previous widget and ignores stale callbacks after retry', fakeAsync(() => {
    const old=enabled();component.refresh();
    expect(api.remove).toHaveBeenCalledWith('widget');old.callback('stale');expect(component.state()).toBe('loading');
    http.expectOne('/api/login-challenge').flush({enabled:true,siteKey:'sitekey'});flushMicrotasks();
    api.render.calls.mostRecent().args[1].callback('fresh');expect(component.state()).toBe('ready');
  }));
  it('does not refresh while authentication is pending', fakeAsync(() => {
    enabled();component.busy=true;component.refresh();http.expectNone('/api/login-challenge');expect(api.remove).not.toHaveBeenCalled();
  }));
  it('removes the widget on navigation and ignores late events', fakeAsync(() => {
    const options=enabled();fixture.destroy();changed.calls.reset();options.callback('late');
    expect(api.remove).toHaveBeenCalledWith('widget');expect(changed).not.toHaveBeenCalled();
  }));
  it('does not render when script loading completes after navigation', fakeAsync(() => {
    let resolve!: (api:TurnstileApi)=>void;loader.load.and.returnValue(new Promise(done=>resolve=done));
    open();http.expectOne('/api/login-challenge').flush({enabled:true,siteKey:'sitekey'});
    fixture.destroy();resolve(api);flushMicrotasks();expect(api.render).not.toHaveBeenCalled();
  }));
  it('reports a blocked script without silently enabling the login', fakeAsync(() => {
    loader.load.and.rejectWith(new Error('blocked'));
    open();http.expectOne('/api/login-challenge').flush({enabled:true,siteKey:'sitekey'});flushMicrotasks();
    expect(component.state()).toBe('error');expect(changed).not.toHaveBeenCalledWith({ready:true});
  }));
  it('uses compact mode below the official 300px minimum', fakeAsync(() => {
    spyOnProperty(component.widget.nativeElement,'clientWidth').and.returnValue(250);
    const options=enabled();expect(options.size).toBe('compact');
  }));
  it('uses flexible mode with enough space', fakeAsync(() => {
    spyOnProperty(component.widget.nativeElement,'clientWidth').and.returnValue(310);
    const options=enabled();expect(options.size).toBe('flexible');
  }));
});
