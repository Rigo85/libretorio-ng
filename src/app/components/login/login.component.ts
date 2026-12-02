import { Component, OnDestroy, ChangeDetectionStrategy, ViewChild } from "@angular/core";

import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from "@angular/forms";
import { finalize, Subscription } from "rxjs";
import { AuthService } from "(src)/app/services/auth.service";
import { Router } from "@angular/router";
import { LoginChallengeComponent, LoginChallengeState } from './login-challenge.component';

@Component({
	selector: "app-login",
	imports: [ReactiveFormsModule, LoginChallengeComponent],
	templateUrl: "./login.component.html",
	changeDetection: ChangeDetectionStrategy.Eager,
	styleUrl: "./login.component.scss"
})
export class LoginComponent implements OnDestroy {

	error = "";
	loginForm: FormGroup;
	private loginSub?: Subscription;
	private logoutSub?: Subscription;
	loggingIn = false;
	challenge: LoginChallengeState = {ready: false};
	@ViewChild(LoginChallengeComponent) challengeWidget?: LoginChallengeComponent;

	constructor(private fb: FormBuilder, public authService: AuthService, private router: Router) {
		this.loginForm = this.fb.group({
			email: ["", Validators.required],
			password: ["", Validators.required]
		});
	}

	onSubmit() {
		if(this.loggingIn || this.authService.logoutPending())return;
		if (this.loginForm.invalid) {
			this.error = "Please fill in all required fields.";
			return;
		}
		if (!this.challenge.ready) {
			this.error = 'Completa la verificación de seguridad.';
			return;
		}

		const {email, password} = this.loginForm.value;
		this.error = "";

		this.loginSub?.unsubscribe();
		this.loggingIn = true;
		this.loginSub = this.authService.login(email, password, this.challenge.token).pipe(finalize(() => this.loggingIn=false)).subscribe({
			next: () => {
				// console.info("Login successful.");

				this.router.navigate(["/inicio"]);
			},
			error: (err) => {
				this.error = err.status === 429 ? 'Demasiados intentos. Espera antes de volver a ingresar.'
					: err.status === 503 ? 'La verificación o el servicio no están disponibles. Reintenta en unos momentos.'
						: err.status === 400 || err.status === 403 ? 'La verificación venció o fue rechazada. Inténtalo nuevamente.' : 'Login failed.';
				this.challenge = {ready: false};
				this.loggingIn = false;
				// Siteverify consumes the token even if the credentials are incorrect.
				if (this.challengeWidget) {
					this.challengeWidget.busy = false;
					this.challengeWidget.refresh();
				}
			}
		});
	}

	ngOnDestroy(): void {
		this.loginSub?.unsubscribe();
		this.logoutSub?.unsubscribe();
	}

	retryLogout(): void {
		if(this.loggingIn || this.authService.logoutPending())return;
		this.logoutSub?.unsubscribe();
		this.logoutSub = this.authService.logout().subscribe({error: () => {}});
	}

}
