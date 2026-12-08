<script>
import { PALETTE } from "../sprites/palette.js";

export function viewBoxOf(sprite) {
    const width = sprite.rows[0].length;
    const height = sprite.rows.length;
    const { box } = sprite;
    return box
        ? `${(width - box) / 2} ${(height - box) / 2} ${box} ${box}`
        : `0 0 ${width} ${height}`;
}

export const fillOf = (sprite, key) => sprite.colors?.[key] ?? PALETTE[key];
</script>

<script setup>
import { computed } from "vue";
import { DEFAULT_FRAME_MS, useAnimationTime } from "../animation.js";

const props = defineProps({
    sprite: { type: Object, required: true },
});

const time = useAnimationTime();
const rows = computed(() => {
    const { frames, frameMs = DEFAULT_FRAME_MS } = props.sprite;
    return frames ? frames[Math.floor(time.value / frameMs) % frames.length] : props.sprite.rows;
});
const top = computed(() => (props.sprite.frames ? (props.sprite.frameTop ?? 0) : 0));
const viewBox = computed(() => viewBoxOf(props.sprite));

const paths = computed(() => {
    const byKey = new Map();
    rows.value.forEach((row, index) => {
        const y = index + top.value;
        let x = 0;
        while (x < row.length) {
            const key = row[x];
            let end = x + 1;
            while (end < row.length && row[end] === key) end++;
            if (key !== ".") {
                byKey.set(key, `${byKey.get(key) ?? ""}M${x} ${y}h${end - x}v1h${x - end}z`);
            }
            x = end;
        }
    });
    return [...byKey].map(([key, d]) => ({ key, d, fill: fillOf(props.sprite, key) }));
});
</script>

<template>
    <svg
        class="sprite"
        :viewBox="viewBox"
        shape-rendering="crispEdges"
        role="img"
        :aria-label="sprite.name"
    >
        <path v-for="path in paths" :key="path.key" :d="path.d" :fill="path.fill" />
    </svg>
</template>

<style scoped>
.sprite {
    display: block;
    width: 100%;
    height: 100%;
    overflow: visible;
}
</style>
