<script>
    import { Trash2 } from "@lucide/svelte";
    import { formatDMYTime } from "$lib/she/dates";

   /**
    * @type {{ draft: { savedAt: string, restored: boolean, discard: () => void }, signed?: boolean }}
   */
   let { draft, signed = false } = $props();
</script>

{#if draft.restored}
    <div class="hse-notice draft-note">
        <span>
            <b>Draft Restored</b> · <span data-no-translate>{formatDMYTime(draft.savedAt)}</span>
            {#if signed}<small>Signatures are not kept in drafts. Sign again before submitting.</small>{/if}
        </span>
        <button type="button" class="hse-btn ghost" onclick={draft.discard}><Trash2 size={14} > Discard Draft</Trash2></button>
    </div>
{/if}

<style>
	.draft-note {
		align-items: center;
		justify-content: space-between;
		flex-wrap: wrap;
	}

	small {
		display: block;
		margin-top: 2px;
		font-size: 12px;
	}
</style>