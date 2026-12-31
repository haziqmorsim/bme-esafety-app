<script>
    import { afterNavigate, goto } from "$app/navigation";
    import { onDestroy } from "svelte";
    import Bell from "@lucide/svelte/icons/bell";
    import { sheProfile, selectedSite, selectedArea, ALL_SITES, ALL_AREAS } from "$lib/she/context";
    import { canOpen } from "$lib/she/nav";
    import { loadModule, MODULES } from "$lib/she/data";
    import { loadTravel } from "$lib/she/travel";
    import { loadProjects } from "$lib/she/projects";
    import { formatDMYTime } from "$lib/she/dates";
    import { toast } from "$lib/stores/toast";
    import { notifications, notificationState, unreadCount, startNotifications, stopNotifications, refreshNotifications, markAllRead, markRead } from "$lib/she/notifications";

    /** @type {{ open?: boolean }} */
    let { open = $bindable(false) } = $props();

    /** @type {HTMLElement | undefined} */
    let box = $state();
    
    const userId = $derived($sheProfile?.id ?? null);
    const badge = $derived($unreadCount > 9 ? '9+' : String($unreadCount));

    $effect(() => {
        startNotifications(userId);
    });

    onDestroy(stopNotifications);

    afterNavigate(() => {
        open = false;
        if ($notificationState === 'ready') refreshNotifications();
    });

    function toggle() {
        open = !open;
        if (open) refreshNotifications();
    }

    function onDocClick(event) {
        if (open && box && !event.composedPath().includes(box)) open = false;
    }

    function onDocKey(event) {
        if (event.key === 'Escape') open = false;
    }

    function reload(table) {
        if (table === 'projects') return loadProjects({ force: true });
        if (table === 'hse_travel_requests') return loadTravel({ force: true });
        const key = Object.keys(MODULES).find((k) => MODULES[k].table === table);
        if (key) return loadModule(key, { force: true });
    }

    async function openItem(item) {
        open = false;
        if (!item.read_at) markRead(item.id).catch((error) => toast.error(error.message));
        if (!item.link || !canOpen(item.link.split('?')[0], $sheProfile)) return;
        if (item.site && $selectedSite !== ALL_SITES && $selectedSite !== item.site) {
            selectedSite.set(ALL_SITES);
            selectedArea.set(ALL_AREAS);
        }
        Promise.resolve(reload(item.record_table)).catch(() => {});
        await goto(item.link);
    }

    async function readAll() {
        try {
            await markAllRead();
        } catch (error) {
            toast.error(error.message);
        }
    }
</script>

<svelte:document onclick={onDocClick} onkeydown={onDocKey} />

<div class="n-wrap" bind:this={box}>
    <button 
        type="button" 
        class="n-bell"
        onclick={toggle}
        aria-label="Notifications"
        title="Notifications"
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls="notify-pop"
    >
        <Bell size={19} />
        {#if $unreadCount}<span class="n-badge" data-no-translate>{badge}</span>{/if}
    </button>

    {#if open}
        <div id="notify-pop" class="n-panel" role="dialog" aria-label="Notifications">
            <div class="n-head">
                <strong>Notifications</strong>
                {#if $notificationState === 'ready' && $notifications.length}
                    <button type="button" class="n-read-all" onclick={readAll} disabled={!$unreadCount}>Mark All as Read</button>
                {/if}
            </div>

            {#if $notificationState === 'loading'}
                <p class="n-empty">Loading…</p>
            {:else if $notificationState === 'unavailable'}
                <p class="n-empty">Notifications are not set up yet.</p>
            {:else if $notificationState === 'error'}
                <p class="n-empty">Could not load notifications.</p>
                <button type="button" class="n-retry" onclick={refreshNotifications}>Try Again</button>
            {:else if !$notifications.length}
                <p class="n-empty">No notifications yet.</p>
            {:else}
                <ul>
                    {#each $notifications as item (item.id)}
                        <li>
                            <button type="button" class="n-item" class:n-unread={!item.read_at} onclick={() => openItem(item)}>
                                <span class="n-dot" aria-hidden="true"></span>
                                <span class="n-text">
                                    <span class="n-title">{item.title}</span>
                                    {#if item.body}<span class="n-body" data-no-translate>{item.body}</span>{/if}
                                    <span class="n-time" data-no-translate>{formatDMYTime(item.created_at)}</span>
                                </span>
                            </button>
                        </li>
                    {/each}
                </ul>
            {/if}
        </div>
    {/if}
</div>

<style>
	.n-wrap {
		position: relative;
		flex-shrink: 0;
	}

	.n-bell {
		position: relative;
		display: grid;
		place-items: center;
		width: 40px;
		height: 40px;
		padding: 0;
		border: 1px solid var(--hd-line);
		border-radius: 50%;
		background: var(--hd-chip);
		color: var(--hd-ink);
		cursor: pointer;
	}

	.n-bell:hover:not(:disabled),
	.n-bell[aria-expanded='true'] {
		background: var(--hd-chip-hover);
		border-color: var(--bm-cyan);
	}

	.n-badge {
		position: absolute;
		top: -4px;
		right: -5px;
		display: grid;
		place-items: center;
		min-width: 18px;
		height: 18px;
		padding: 0 4px;
		border-radius: 999px;
		background: var(--bm-red);
		color: #ffffff;
		font-size: 10.5px;
		font-weight: 800;
		line-height: 1;
	}

	.n-panel {
		position: absolute;
		top: calc(100% + 12px);
		right: 0;
		z-index: 70;
		display: flex;
		flex-direction: column;
		width: 360px;
		max-height: min(520px, calc(100dvh - var(--header-h) - 40px));
		overflow: hidden;
		border: 1px solid var(--hd-line);
		border-radius: 12px;
		background: #ffffff;
		color: var(--hd-ink);
		box-shadow: 0 16px 36px rgba(5, 32, 58, 0.24);
	}

	:global(:root[data-theme='dark']) .n-panel {
		background: #14283d;
		border-color: rgba(255, 255, 255, 0.18);
	}

	.n-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		min-height: 48px;
		padding: 8px 10px 8px 16px;
		border-bottom: 1px solid var(--hd-line);
		font-size: 14px;
	}

	.n-read-all,
	.n-retry {
		min-height: 32px;
		padding: 0 10px;
		border: 1px solid var(--hd-line);
		border-radius: 8px;
		background: var(--hd-chip);
		color: var(--hd-role);
		font-size: 12px;
		font-weight: 700;
		white-space: nowrap;
	}

	.n-read-all:hover:not(:disabled),
	.n-retry:hover:not(:disabled) {
		background: var(--hd-chip-hover);
	}

	.n-read-all:disabled {
		opacity: 0.5;
	}

	.n-retry {
		align-self: center;
		margin-bottom: 16px;
	}

	.n-empty {
		margin: 0;
		padding: 24px 16px;
		color: var(--hd-sub);
		font-size: 13px;
		text-align: center;
	}

	ul {
		min-height: 0;
		margin: 0;
		padding: 0;
		overflow-y: auto;
		overscroll-behavior: contain;
		list-style: none;
	}

	li + li {
		border-top: 1px solid var(--hd-line);
	}

	.n-item {
		display: flex;
		align-items: flex-start;
		justify-content: flex-start;
		gap: 10px;
		width: 100%;
		min-height: 44px;
		padding: 11px 16px 11px 12px;
		border: 0;
		border-radius: 0;
		background: transparent;
		color: var(--hd-ink);
		text-align: left;
	}

	.n-item:hover:not(:disabled) {
		background: var(--hd-chip-hover);
	}

	.n-item.n-unread {
		background: var(--hd-chip);
	}

	.n-item.n-unread:hover {
		background: var(--hd-chip-hover);
	}

	.n-dot {
		flex-shrink: 0;
		width: 8px;
		height: 8px;
		margin-top: 5px;
		border-radius: 50%;
	}

	.n-unread .n-dot {
		background: var(--bm-cyan);
	}

	.n-text {
		display: flex;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
	}

	.n-title {
		font-size: 13px;
		font-weight: 600;
		line-height: 1.35;
	}

	.n-unread .n-title {
		font-weight: 800;
	}

	.n-body {
		color: var(--hd-sub);
		font-size: 12px;
		overflow-wrap: anywhere;
	}

	.n-time {
		color: var(--hd-sub);
		font-size: 11px;
	}

	@media (max-width: 640px) {
		.n-panel {
			position: fixed;
			top: calc(var(--header-h) + env(safe-area-inset-top, 0px) + 8px);
			right: 8px;
			left: 8px;
			width: auto;
			max-height: calc(100dvh - var(--header-h) - env(safe-area-inset-top, 0px) - var(--mnav-h, 0px) - 24px);
		}

		.n-read-all {
			min-height: 40px;
		}
	}
</style>