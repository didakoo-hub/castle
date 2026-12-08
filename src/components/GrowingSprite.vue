<script setup>
import { computed } from "vue";
import { useAnimationTime } from "../animation.js";
import PixelSprite from "./PixelSprite.vue";

const props = defineProps({
    sprite: { type: Object, required: true },
    from: { type: Object, required: true },
    duration: { type: Number, required: true },
});

const GROW_FRAMES = 4;

const time = useAnimationTime();
const start = time.value;
const shown = computed(() => {
    const frame = Math.floor((time.value - start) / (props.duration / GROW_FRAMES));
    return frame % 2 === 0 ? props.from : props.sprite;
});
</script>

<template>
    <PixelSprite :sprite="shown" />
</template>
