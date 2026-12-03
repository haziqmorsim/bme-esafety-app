<script>
    import { onMount } from "svelte";
    import BadgeCheck from "@lucide/svelte/icons/badge-check";
    import { hseProfile } from "$lib/hse/context";
    import { clock } from "$lib/hse/deadlines";
    import { formatDMY } from "$lib/hse/dates";
    import { certifications, certState, loadCertifications, findOwnCertification, validity } from "$lib/hse/certifications";

    onMount(() => {
        loadCertifications();
    });

    const type = $derived($hseProfile?.isAdmin ? 'SHO' : 'SSS');
    const mine = $derived(findOwnCertification($certifications, $hseProfile, type));
    const shownType = $derived(type);
    const rows = $derived(
        mine
            ? [
                { label: `${shownType} Registration`, expiry: mine.certExpiry },
                { label: 'CIDB Registration', expiry: mine.cidbExpiry },
            ]
            : []
    );
</script>

<section class="hse-card cert" aria-labelledby="cert-title">
    <h2 id="cart-title" class="hse-card-title"><BadgeCheck size={18} /> My {shownType} Certification Validity</h2>
    {#if $certState === 'loading' || $certState === 'idle'}
        <p class="hse-hint">Loading…</p>
    {:else if mine}
        <div class="grid">
            {#each rows as r (r.label)}
                {@const v = validity(r.expiry, $clock)}
                <div class="item">
                    <div>
                        <strong>{r.label}</strong>
                        <small>Expiry: <span data-no-translate>{r.expiry ? formatDMY(r.expiry) : ''}</span>{r.expiry ? '' : 'Not recorded'}</small>
                    </div>
                    <span class="badge {v.tone}">{v.label}</span>
                </div>
            {/each}
        </div>
        {#if mine.registration}<p class="hse-hint">Registration number: <b data-no-translate>{mine.registration}</b></p>{/if}
    {:else}
        <p class="hse-hint">
            No {type} certification is recorded for you yet. Ask an HSE admin to add you to the SSS Certification Register.
        </p>
    {/if}
</section>

<style>
	.grid {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 12px;
	}

	.item {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		padding: 14px 16px;
		border: 1px solid var(--line-soft);
		border-radius: 12px;
		background: var(--surface-alt);
	}

	.item strong {
		display: block;
		color: var(--heading);
		font-size: 14px;
	}

	.item small {
		color: var(--muted);
		font-size: 12px;
	}

	.badge {
		flex-shrink: 0;
		padding: 6px 10px;
		border-radius: 8px;
		background: var(--mist);
		font-size: 13px;
		font-weight: 800;
	}

	.badge.ok {
		color: #15803d;
	}

	.badge.warn {
		color: #a16207;
	}

	.badge.bad {
		color: #b91c1c;
	}

	.badge.muted {
		color: var(--muted);
	}

	:global(:root[data-theme='dark']) .badge.ok {
		color: #4ade80;
	}

	:global(:root[data-theme='dark']) .badge.warn {
		color: #fbbf24;
	}

	:global(:root[data-theme='dark']) .badge.bad {
		color: #f87171;
	}

	@media (max-width: 640px) {
		.grid {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>