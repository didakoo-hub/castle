import { onBeforeUnmount, onMounted, ref } from "vue";

export const TICK_MS = 50;
export const DEFAULT_FRAME_MS = 200;

const time = ref(0);
let timer = null;
let users = 0;

export const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function useAnimationTime() {
    onMounted(() => {
        users++;
        if (timer === null && !reducedMotion()) timer = setInterval(() => (time.value += TICK_MS), TICK_MS);
    });
    onBeforeUnmount(() => {
        users--;
        if (users === 0 && timer !== null) {
            clearInterval(timer);
            timer = null;
        }
    });
    return time;
}
