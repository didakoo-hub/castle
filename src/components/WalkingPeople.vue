<script setup>
import { shallowRef, watch } from "vue";
import { reducedMotion, useAnimationTime } from "../animation.js";
import { createRandom } from "../random.js";

const props = defineProps({
    count: { type: Number, required: true },
    seed: { type: Number, required: true },
    ground: { type: Number, default: 16 },
    door: { type: Array, default: null },
    sheltered: { type: Boolean, default: false },
});

const MIN_X = -2;
const MAX_X = 17;
const PACE = [0.8, 2.2];
const STRIDE = [0.75, 1.25];
const HURRY = 2;
const HURRY_CHANCE = 0.1;
const SHORT_WALK = [2, 6];
const SHORT_WALK_CHANCE = 0.7;
const PAUSES = [
    { chance: 0.3, seconds: [0, 0] },
    { chance: 0.5, seconds: [0.5, 2] },
    { chance: 0.2, seconds: [2, 6] },
];
const FIRST_EXIT_S = [0.5, 2];
const EXIT_GAP_S = [1, 3];
const RUN = [5, 8];
const ENTER_CHANCE = 0.15;
const INSIDE_S = [4, 15];
const CHAT_GAP = 2;
const CHAT_CHANCE = 0.5;
const CHAT_S = [1.5, 4];
const CHAT_COOLDOWN_S = 6;
const MAX_STEP_MS = 1000;

const time = useAnimationTime();
const shown = shallowRef([]);
let random = Math.random;
let people = [];
let last = 0;

const between = ([min, max]) => min + random() * (max - min);
const whole = ([min, max]) => min + Math.floor(random() * (max - min + 1));
const visible = (person) => person.mode !== "inside";

const pause = () => {
    let roll = random();
    return between((PAUSES.find(({ chance }) => (roll -= chance) < 0) ?? PAUSES.at(-1)).seconds);
};

const wait = (person, seconds) => Object.assign(person, { mode: "wait", timer: seconds });

const standingAt = (x, person) =>
    people.some((other) => other !== person && other.mode === "wait" && Math.round(other.x) === x);

const free = (x, person) => x >= MIN_X && x <= MAX_X && !standingAt(x, person);

const walkTo = (person, goal, enter) => {
    const hurry = random() < HURRY_CHANCE ? HURRY : 1;
    Object.assign(person, { mode: "walk", goal, enter, speed: person.pace * between(STRIDE) * hurry });
};

const decide = (person, mayEnter = true) => {
    if (mayEnter && props.door && random() < ENTER_CHANCE) return walkTo(person, whole(props.door), true);
    if (random() >= SHORT_WALK_CHANCE) return walkTo(person, whole([MIN_X, MAX_X]), false);
    const x = Math.round(person.x);
    const length = whole(SHORT_WALK);
    const side = x - length < MIN_X ? 1 : x + length > MAX_X ? -1 : random() < 0.5 ? -1 : 1;
    walkTo(person, x + side * length, false);
};

const advance = (person, seconds) => {
    person.cooldown -= seconds;
    if (person.mode === "inside" && props.sheltered) return;
    if (person.mode !== "walk") {
        person.timer -= seconds;
        if (person.timer > 0) return;
        if (person.mode !== "inside") return decide(person);
        if (props.door) person.x = whole(props.door);
        return decide(person, false);
    }
    const left = person.goal - person.x;
    const step = person.speed * seconds;
    if (Math.abs(left) > step) {
        person.x += Math.sign(left) * step;
        return;
    }
    person.x = person.goal;
    if (!person.enter && standingAt(person.goal, person)) {
        const back = -(Math.sign(left) || 1);
        const goal = person.goal + (free(person.goal + back, person) ? back : -back);
        person.goal = Math.min(MAX_X, Math.max(MIN_X, goal));
        return;
    }
    if (person.enter) Object.assign(person, { mode: "inside", timer: between(INSIDE_S) });
    else wait(person, pause());
};

const chat = () => {
    if (props.sheltered) return;
    people.forEach((one, i) =>
        people.slice(i + 1).forEach((other) => {
            if (!visible(one) || !visible(other) || one.cooldown > 0 || other.cooldown > 0) return;
            if (one.mode !== "walk" && other.mode !== "walk") return;
            if (Math.abs(Math.round(one.x) - Math.round(other.x)) !== CHAT_GAP) return;
            one.cooldown = other.cooldown = CHAT_COOLDOWN_S;
            if (random() >= CHAT_CHANCE) return;
            const seconds = between(CHAT_S);
            wait(one, seconds);
            wait(other, seconds);
        }),
    );
};

const show = () => {
    const xs = people.filter(visible).map((person) => Math.round(person.x));
    if (xs.join() !== shown.value.join()) shown.value = xs;
};

const hide = () => {
    people.filter(visible).forEach((person) => {
        if (reducedMotion() || !props.door) return Object.assign(person, { mode: "inside", timer: 0 });
        Object.assign(person, { mode: "walk", goal: whole(props.door), enter: true, speed: between(RUN) });
    });
    show();
};

const comeOut = () => {
    let delay = 0;
    people
        .filter((person) => person.mode === "inside")
        .forEach((person, i) => {
            delay += between(i === 0 ? FIRST_EXIT_S : EXIT_GAP_S);
            if (reducedMotion()) wait(person, 0);
            else person.timer = delay;
        });
    show();
};

const start = () => {
    random = createRandom(props.seed);
    last = time.value;
    people = Array.from({ length: props.count }, () => ({
        x: whole([MIN_X, MAX_X]),
        pace: between(PACE),
        cooldown: 0,
        mode: "inside",
        timer: 0,
    }));
    if (props.sheltered) show();
    else comeOut();
};

watch([() => props.count, () => props.seed, () => props.door], start, { immediate: true });
watch(
    () => props.sheltered,
    (sheltered) => (sheltered ? hide() : comeOut()),
);
watch(time, (now) => {
    const seconds = Math.min(now - last, MAX_STEP_MS) / 1000;
    last = now;
    people.forEach((person) => advance(person, seconds));
    chat();
    show();
});
</script>

<template>
    <svg class="people" viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true">
        <rect v-for="(x, i) in shown" :key="i" :x="x" :y="ground - 2" width="1" height="2" fill="#ffffff" />
    </svg>
</template>

<style scoped>
.people {
    position: absolute;
    inset: 12%;
    overflow: visible;
    pointer-events: none;
}
</style>
