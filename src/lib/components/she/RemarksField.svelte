<script>
   import { formatDMYTime } from "$lib/she/dates";

   /**
    * @type {{ value: string, id?: string, draft?: { savedAt: string, failed: boolean } | null }}
   */
    let { value = $bindable(''), id = 'form-remarks', draft = null } = $props();
</script>

<div class="remarks">
    <label class="hse-field" for={id}>
        <span>Remarks</span>
        <textarea {id} rows="3" bind:value placeholder="Optional"></textarea>
    </label>
    {#if draft}
        <small class="hse-hint" aria-live="polite">
            {#if draft.failed}
                <span>This draft could not be saved on this device.</span>
            {:else if draft.savedAt}
                <span>Draft saved.</span>
            {:else}
                <span>Your entries are saved as a draft on this device while you fill in the form.</span>
            {/if}
        </small>
    {/if}
</div>

<style>
	.remarks {
		display: flex;
		flex-direction: column;
		gap: 6px;
		min-width: 0;
	}
</style>