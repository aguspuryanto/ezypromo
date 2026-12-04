<script setup lang="ts">
const { toast } = useToast()
</script>

<template>
  <NuxtLayout>
    <NuxtPage />
  </NuxtLayout>
  <div v-if="toast" class="toast" :class="toast.type" role="status">{{ toast.message }}</div>
</template>
