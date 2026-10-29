<script lang="ts">
  let { size = 56 }: { size?: number } = $props();
</script>

<img src="/logo.png" width={size} height={size} alt="InstantNotes" class="logo" />

<style>
  .logo { flex-shrink: 0; object-fit: contain; }
</style>
