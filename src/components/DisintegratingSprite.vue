<script setup>
import { computed } from "vue";
import { useAnimationTime } from "../animation.js";
import { fillOf, viewBoxOf } from "./PixelSprite.vue";

const props = defineProps({
    sprite: { type: Object, required: true },
    kind: { type: String, required: true },
    duration: { type: Number, required: true },
});

const FRAMES = { destroyed: 5, vaporized: 8 };
const GRAVITY = 40;
const FALL_BELOW = 2;
const LIFT = 30;

const bits = computed(() => {
    const seconds = props.duration / 1000;
    const pixels = props.sprite.rows.flatMap((row, y) =>
        [...row].flatMap((key, x) =>
            key === "." ? [] : [{ x, y, fill: fillOf(props.sprite, key) }],
        ),
    );
    const middleX = pixels.reduce((sum, { x }) => sum + x, 0) / pixels.length;
    const middleY = pixels.reduce((sum, { y }) => sum + y, 0) / pixels.length;
    const height = props.sprite.rows.length;
    const ground = Math.max(...pixels.map(({ y }) => y));
    return pixels.map((pixel) => {
        if (props.kind === "vaporized") {
            const delay = (0.4 * Math.random() + 0.2 * (pixel.y / height)) * seconds;
            const flight = (0.3 + 0.1 * Math.random()) * seconds;
            return {
                ...pixel,
                delay,
                vx: 0,
                vy: -(10 + 8 * Math.random()),
                end: delay + flight,
                phase: 2 * Math.PI * Math.random(),
            };
        }
        const vy = 0.6 * (pixel.y - middleY) - 3 - 5 * Math.random();
        const drop = ground + FALL_BELOW - pixel.y;
        const landing = (-vy + Math.sqrt(vy * vy + 2 * GRAVITY * drop)) / GRAVITY;
        return {
            ...pixel,
            delay: 0,
            vx: pixel.x - middleX + 6 * (Math.random() - 0.5),
            vy,
            end: Math.min(landing, (0.4 + 0.55 * Math.random()) * seconds),
        };
    });
});

function placeOf(bit, t) {
    const flown = t - bit.delay;
    if (t >= bit.end) {
        return null;
    }
    if (flown <= 0) {
        return bit;
    }
    if (props.kind === "vaporized") {
        return {
            x: bit.x + Math.round(0.8 * Math.sin(bit.phase + 12 * flown)),
            y: bit.y + Math.round(bit.vy * flown - 0.5 * LIFT * flown * flown),
            fill: bit.fill,
        };
    }
    return {
        x: bit.x + Math.round(bit.vx * flown),
        y: bit.y + Math.round(bit.vy * flown + 0.5 * GRAVITY * flown * flown),
        fill: bit.fill,
    };
}

const time = useAnimationTime();
const start = time.value;
const paths = computed(() => {
    const frame = props.duration / FRAMES[props.kind];
    const t = ((Math.floor((time.value - start) / frame) + 1) * frame) / 1000;
    const byFill = new Map();
    for (const bit of bits.value) {
        const place = placeOf(bit, t);
        if (place) {
            byFill.set(place.fill, `${byFill.get(place.fill) ?? ""}M${place.x} ${place.y}h1v1h-1z`);
        }
    }
    return [...byFill].map(([fill, d]) => ({ fill, d }));
});
</script>

<template>
    <svg
        class="sprite"
        :viewBox="viewBoxOf(sprite)"
        shape-rendering="crispEdges"
        aria-hidden="true"
    >
        <path v-for="path in paths" :key="path.fill" :d="path.d" :fill="path.fill" />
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
