<script>
	import { validation } from '$lib/validation';
	import { supabase } from '$lib/supabase';
	import { authUser } from '$lib/auth-store';
	import { goto } from '$app/navigation';
	import { onMount } from 'svelte';
	import { toast } from '$lib/stores/toast';
	import { callEdgeFunction } from '$lib/edge-functions';
	import AuthShell from '$lib/components/AuthShell.svelte';

	let email = '';
	let password = '';
	let error = '';
	let showPassword = false;
	let signingIn = false;
	let needsConfirmation = false;
	let resending = false;

	onMount(async () => {
		const url = new URL(window.location.href);
		if (url.searchParams.get('confirmed') !== '1') return;

		const hashError = new URLSearchParams(window.location.hash.slice(1)).get('error_description');
		url.searchParams.delete('confirmed');
		goto(url.pathname + url.search, { replaceState: true, noScroll: true, keepFocus: true });

		const { data } = await supabase.auth.getSession();
		const user = data?.session?.user;

		if (user?.email_confirmed_at && !hashError) {
			email = user.email ?? '';
			await supabase.auth.signOut({ scope: 'local' });
			toast.success('Your e-mail address has been confirmed. Please sign in.');
		} else {
			error =
				'This confirmation link is invalid or has expired. Sign in with your e-mail and password to get a new link.';
		}
	});

	async function resendConfirmation() {
		if (resending) return;
		const cleanEmail = email.trim();
		if (!cleanEmail) {
			error = 'Enter your e-mail address first.';
			return;
		}

		resending = true;
		const result = await callEdgeFunction('confirm-account', { email: cleanEmail, resend: true });
		resending = false;

		if (!result.ok) {
			if (result.code === 'already_confirmed') needsConfirmation = false;
			error = result.message;
			return;
		}

		needsConfirmation = false;
		error = '';
		toast.success('A new confirmation link has been sent. Please check your e-mail.');
	}

	async function signIn() {
		if (signingIn) return;
		error = '';
		needsConfirmation = false;
		signingIn = true;

		try {
			await completeSignIn();
		} catch (err) {
			error = err?.message ?? String(err);
		} finally {
			signingIn = false;
		}
	}

	async function completeSignIn() {
		const { data, error: signInError } = await supabase.auth.signInWithPassword({
			email,
			password
		});

		if (signInError) {
			needsConfirmation =
				signInError.code === 'email_not_confirmed' || /not confirmed/i.test(signInError.message ?? '');
			error = needsConfirmation
				? 'Your e-mail address has not been confirmed yet. Use the link in the confirmation e-mail, or send a new one below.'
				: signInError.message;
			return;
		}

		const user =
			data?.user ??
			data?.session?.user ??
			(await new Promise((resolve) => {
				const unsub = authUser.subscribe((u) => {
					if (u) {
						unsub();
						resolve(u);
					}
				});

				setTimeout(() => {
					unsub();
					resolve(null);
				}, 8000);
			}));

		if (user?.app_metadata?.must_change_password) {
			toast.info('Please choose a new password to continue.');
			goto('/auth/changepw');
			return;
		}

		if (user) {
			const meta = { ...(user.user_metadata ?? {}) };
			meta.full_name ||= [meta.first_name, meta.last_name].filter(Boolean).join(' ').trim();

			const { data: profile, error: profileError } = await supabase
				.from('profiles')
				.select('id, email, full_name, nickname, phone, department, position, region')
				.eq('id', user.id)
				.single();

			if (profileError && !profile) {
				await supabase.from('profiles').insert({
					id: user.id,
					email: user.email,
					full_name: meta.full_name || null,
					nickname: meta.nickname ?? null,
					phone: meta.phone ?? null,
					department: meta.department ?? null,
					position: meta.position ?? null,
					region: meta.region ?? null
				});
			} else if (profile) {
				const patch = {};
				const keys = [
					'full_name',
					'nickname',
					'phone',
					'department',
					'position',
					'region'
				];
				for (const k of keys) {
					if ((profile[k] == null || profile[k] === '') && meta[k]) {
						patch[k] = meta[k];
					}
				}
				if ((profile.email == null || profile.email === '') && user.email) {
					patch.email = user.email;
				}
				if (Object.keys(patch).length) {
					await supabase.from('profiles').update(patch).eq('id', user.id);
				}
			}
		}

		toast.success('Signed in successfully.');
		goto('/');
	}
</script>

<svelte:head>
	<title>Sign in | Integrated SHE Management System</title>
</svelte:head>

<AuthShell>
	<form use:validation on:submit|preventDefault={signIn}>
		<h1 class="auth-title">Sign In</h1>
		<p class="auth-sub">Welcome back. Use the e-mail and password registered to your account.</p>
		<p><label for="email">E-mail</label></p>
		<p>
			<input
				id="email"
				name="email"
				type="email"
				bind:value={email}
				placeholder="name@company.com"
				class="input-box"
				autocomplete="email"
				required
			/>
		</p>
		<p><label for="password">Password</label></p>
		<div class="password-wrapper">
			<input
				id="password"
				name="password"
				type={showPassword ? 'text' : 'password'}
				bind:value={password}
				placeholder="********"
				class="input-box"
				autocomplete="current-password"
				required
			/>
			<button
				type="button"
				class="toggle-password"
				on:click={() => (showPassword = !showPassword)}
				aria-label={showPassword ? 'Hide password' : 'Show password'}
				aria-pressed={showPassword}
				title={showPassword ? 'Hide password' : 'Show password'}
			>
				{#if showPassword}
					<!-- Eye-off icon: password is currently visible -->
					<svg
						xmlns="http://www.w3.org/2000/svg"
						width="20"
						height="20"
						viewBox="0 0 24 24"
						fill="none"
						stroke="currentColor"
						stroke-width="2"
						stroke-linecap="round"
						stroke-linejoin="round"
						aria-hidden="true"
					>
						<path d="M9.88 9.88a3 3 0 1 0 4.24 4.24" />
						<path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68" />
						<path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3 7 10 7a9.74 9.74 0 0 0 5.39-1.61" />
						<line x1="2" y1="2" x2="22" y2="22" />
					</svg>
				{:else}
					<!-- Eye icon: password is currently hidden -->
					<svg
						xmlns="http://www.w3.org/2000/svg"
						width="20"
						height="20"
						viewBox="0 0 24 24"
						fill="none"
						stroke="currentColor"
						stroke-width="2"
						stroke-linecap="round"
						stroke-linejoin="round"
						aria-hidden="true"
					>
						<path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z" />
						<circle cx="12" cy="12" r="3" />
					</svg>
				{/if}
			</button>
		</div>
		<p class="forgotpw"><a href="/auth/forgotpw">Forgot Password?</a></p>
		{#if error}
			<p class="error">{error}</p>
		{/if}
		{#if needsConfirmation}
			<p class="resend">
				<button type="button" class="resend-button" on:click={resendConfirmation} disabled={resending}>
					{resending ? 'Sending…' : 'Resend Confirmation e-Mail'}
				</button>
			</p>
		{/if}
		<button type="submit" class="button-primary" disabled={signingIn}>
			{signingIn ? 'Signing In…' : 'Sign In'}
		</button>
		<p class="have-account">
			Don't have an account? <a href="/signup">Sign Up</a>
		</p>
	</form>
</AuthShell>

<style>
	.resend {
		margin: 0 0 12px;
	}

	.resend-button {
		padding: 0;
		border: none;
		background: none;
		color: var(--link);
		font-size: 14px;
		font-weight: 600;
		text-decoration: underline;
		cursor: pointer;
	}

	.resend-button:hover:not(:disabled) {
		color: var(--link-hover);
		background: none;
	}

	.resend-button:disabled {
		opacity: 0.6;
		cursor: default;
	}
</style>