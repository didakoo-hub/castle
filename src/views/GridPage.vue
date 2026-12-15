<script setup>
import {
    computed,
    nextTick,
    onBeforeUnmount,
    onMounted,
    shallowRef,
    useTemplateRef,
    watch,
} from "vue";
import { useRoute, useRouter } from "vue-router";
import { version } from "../../package.json";
import DIDAKOO_LOGO from "../assets/didakoo.svg";
import DisintegratingSprite from "../components/DisintegratingSprite.vue";
import Dots from "../components/Dots.vue";
import GrowingSprite from "../components/GrowingSprite.vue";
import PixelSprite from "../components/PixelSprite.vue";
import WalkingPeople from "../components/WalkingPeople.vue";
import { reducedMotion } from "../animation.js";
import { MINT_POL } from "../chain.js";
import {
    blocksLeft,
    endOf,
    latestSeed,
    mintedBy,
    mintedToken,
    onChain,
    prepareMint,
    quietly,
    readDays,
    seedOfDay,
} from "../days.js";
import {
    EMPTY,
    isDark,
    isMonster,
    isOver,
    pieceAt,
    playTurn,
    replay,
    scoreOf,
    startGrid,
} from "../engine.js";
import { COLS, ROWS } from "../grid.js";
import { PAGES, TITLE_SPRITES } from "../pages.js";
import { isSeed, randomSeed } from "../seed.js";
import {
    REFUSED,
    connectedAccount,
    findMetaMask,
    onAccountChanged,
    requestAccount,
    sendTransaction,
    toPolygon,
} from "../wallet.js";

const props = defineProps({
    sprites: { type: Array, default: () => [] },
    lineColor: { type: String, default: "#ffffff" },
    cols: { type: Number, default: COLS },
    rows: { type: Number, default: ROWS },
    sideCell: { type: Boolean, default: false },
    elements: { type: Array, default: () => [] },
    pieces: { type: Array, default: null },
    setup: { type: Array, default: () => [] },
    saveKey: { type: String, default: null },
    restartTo: { type: String, default: null },
    start: { type: Boolean, default: false },
    finish: { type: Function, default: null },
    gameLink: { type: Object, default: null },
});

const router = useRouter();
const route = useRoute();

const asSaved = computed(() => props.saveKey !== null || props.finish !== null);

const game = computed(() => ({
    cols: props.cols,
    rows: props.rows,
    pieces: props.pieces ?? [],
    setup: props.setup,
}));

const spriteOf = (code) => props.elements[code];

function startOf(cells, piece, codeOf) {
    const grid = Array.isArray(cells) ? cells.map(codeOf) : [];
    const pieceCode = codeOf(piece);
    const fits =
        grid.length === props.cols * props.rows &&
        !grid.includes(undefined) &&
        game.value.pieces.some(({ code }) => code === pieceCode);
    return fits ? { grid, piece: pieceCode } : null;
}

function startOfOldSave(saved) {
    const codes = new Map(
        props.elements.flatMap((sprite, code) => (sprite ? [[sprite.id, code]] : [])),
    );
    const emptyIds = new Set([null, ...props.sprites.map((sprite) => sprite?.id)]);
    const codeOf = (id) => (emptyIds.has(id) ? EMPTY : codes.get(id));
    return startOf(saved.cells, saved.piece, codeOf);
}

function loadGame() {
    if (!props.saveKey) {
        return null;
    }
    try {
        const saved = JSON.parse(localStorage.getItem(props.saveKey));
        if (saved && !("seed" in saved) && "cells" in saved) {
            const origin = startOfOldSave(saved);
            return origin && { day: null, seed: randomSeed(), moves: [], origin, ...origin };
        }
        if (!isSeed(saved?.seed) || !Array.isArray(saved.moves)) {
            return null;
        }
        const day = "day" in saved ? saved.day : null;
        if (day !== null && !(onChain && Number.isSafeInteger(day) && day > 0)) {
            return null;
        }
        const isCode = (code) =>
            Number.isInteger(code) && code >= 0 && code < props.elements.length ? code : undefined;
        const { start } = saved;
        const origin = start && day === null ? startOf(start.grid, start.piece, isCode) : null;
        if (start && !origin) {
            return null;
        }
        const played = replay(game.value, saved.seed, saved.moves, origin);
        return played && { day, seed: saved.seed, moves: saved.moves, origin, ...played };
    } catch {
        return null;
    }
}

function saveOf() {
    if (gameDay.value !== null) {
        return JSON.stringify({ day: gameDay.value, seed, moves: moves.value });
    }
    const played = { seed, moves: moves.value };
    return JSON.stringify(origin ? { ...played, start: origin } : played);
}

function saveGame() {
    if (!props.saveKey) {
        return;
    }
    try {
        localStorage.setItem(props.saveKey, saveOf());
    } catch {
    }
}

const TRIP_MS = 400;
const MOVE_STEPS = 9;
const DESTROY_MS = 800;
const VAPORIZE_MS = 1600;
const GROW_MS = 640;
const AFTER_GROW_MS = 500;
const arrival = shallowRef(null);
let timers = [];
let slides = [];
const walkers = shallowRef([]);
const debris = shallowRef([]);
let effectCount = 0;
const growths = shallowRef([]);
const traveling = shallowRef(false);
const roaming = shallowRef(false);
const busy = shallowRef(false);

let seed = null;
let origin = null;
const moves = shallowRef([]);
const cells = shallowRef([]);
const hovered = shallowRef(null);
const cursor = shallowRef(null);
const piece = shallowRef(EMPTY);
const gameDay = shallowRef(null);
const preparing = shallowRef(false);
const linkPrompt = shallowRef(null);
const mintState = shallowRef(null);
const minted = shallowRef(false);
const endsAt = shallowRef(null);
const now = shallowRef(Date.now());
let generation = 0;
let linkPending = false;
let mintRun = 0;
let messageTimer = null;
const MINT_WAITS = new Set(["wallet", "pending"]);
const minting = () => MINT_WAITS.has(mintState.value?.kind);

const NEW_GAME_MS = 10000;
const POLL_MS = 60000;
const TICK_MS = 10000;
const MINUTE_MS = 60000;
const HOUR_MS = 60 * MINUTE_MS;

function begin(day, newSeed, days = null) {
    finishMoves(false);
    dropMint();
    gameDay.value = day;
    seed = newSeed;
    moves.value = [];
    origin = null;
    cells.value = startGrid(game.value, seed);
    piece.value = pieceAt(game.value, seed, 0, cells.value);
    if (props.finish) {
        const end = props.finish(game.value, seed, cells.value, piece.value);
        cells.value = end.grid;
        piece.value = end.piece;
        moves.value = end.moves;
    }
    saveGame();
    countFrom(days);
}

async function newGame() {
    const current = ++generation;
    preparing.value = false;
    if (!asSaved.value || !onChain) {
        begin(null, randomSeed());
        return;
    }
    finishMoves(false);
    preparing.value = true;
    const latest = await quietly(latestSeed(), NEW_GAME_MS);
    if (current !== generation) {
        return;
    }
    preparing.value = false;
    begin(latest?.day ?? null, latest?.seed ?? randomSeed(), latest?.days);
}

function countFrom(days) {
    endsAt.value = null;
    if (gameDay.value === null) {
        return;
    }
    const left = days && blocksLeft(gameDay.value, days);
    if (left === null || left === undefined) {
        poll();
        return;
    }
    now.value = Date.now();
    endsAt.value = endOf(left, days);
}

async function poll(checkSeed = false) {
    const day = gameDay.value;
    if (day === null || linkPending || linkPrompt.value || preparing.value || minting()) {
        return;
    }
    const current = generation;
    const [days, sealed] = await Promise.all([
        quietly(readDays()),
        checkSeed ? quietly(seedOfDay(day)) : seed,
    ]);
    if (current !== generation || !days || minting()) {
        return;
    }
    const left = blocksLeft(day, days);
    if (left === null || (sealed !== undefined && sealed !== seed)) {
        resetTo(days);
        return;
    }
    now.value = Date.now();
    endsAt.value = endOf(left, days);
}

async function resetTo(days) {
    const current = generation;
    const latest = days.latest > 0 ? await quietly(seedOfDay(days.latest)) : null;
    if (current !== generation || latest === undefined || minting()) {
        return;
    }
    generation++;
    if (latest) {
        begin(days.latest, latest, days);
    } else {
        begin(null, randomSeed());
    }
}

const expiresIn = computed(() => {
    if (endsAt.value === null) {
        return null;
    }
    const left = Math.max(0, endsAt.value - now.value);
    return left >= HOUR_MS
        ? `${Math.floor(left / HOUR_MS)} h`
        : `${Math.floor(left / MINUTE_MS)} min`;
});

let pollTimer = null;
let tickTimer = null;
function onVisible() {
    if (document.visibilityState === "visible") {
        now.value = Date.now();
        poll();
    }
}
onMounted(() => {
    pollTimer = setInterval(() => poll(), POLL_MS);
    tickTimer = setInterval(() => (now.value = Date.now()), TICK_MS);
    document.addEventListener("visibilitychange", onVisible);
});
onBeforeUnmount(() => {
    clearInterval(pollTimer);
    clearInterval(tickTimer);
    document.removeEventListener("visibilitychange", onVisible);
});

function loadSaved() {
    const saved = loadGame();
    if (!saved) {
        return false;
    }
    generation++;
    preparing.value = false;
    finishMoves(false);
    ({ seed, origin } = saved);
    moves.value = saved.moves;
    gameDay.value = saved.day;
    cells.value = saved.grid;
    piece.value = saved.piece;
    if (origin && moves.value.length === 0) {
        saveGame();
    }
    endsAt.value = null;
    poll(true);
    return true;
}

function loadOrStart() {
    cursor.value = null;
    dropMint();
    linkPending = false;
    linkPrompt.value = null;
    if (!loadSaved()) {
        newGame();
    }
}

const MOVE_DIGITS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";

function parseLink({ day, moves: digits }) {
    const cells = [...digits].map((digit) => MOVE_DIGITS.indexOf(digit));
    if (cells.includes(-1)) {
        return null;
    }
    if (/^[1-9]\d{0,9}$/.test(day)) {
        return { day: Number(day), seed: null, moves: cells };
    }
    if (/^[0-9a-f]{64}$/i.test(day)) {
        return { day: null, seed: `0x${day.toLowerCase()}`, moves: cells };
    }
    return null;
}

const continues = (saved, linked) =>
    saved.origin === null &&
    saved.day === linked.day &&
    saved.seed === linked.seed &&
    saved.moves.length <= linked.moves.length &&
    saved.moves.every((cell, turn) => cell === linked.moves[turn]);

async function openLink(link) {
    const current = ++generation;
    cursor.value = null;
    dropMint();
    linkPending = true;
    linkPrompt.value = null;
    preparing.value = false;
    finishMoves(false);
    const refuse = (kind) => {
        linkPending = false;
        linkPrompt.value = { kind, path: link.path };
    };
    const linked = parseLink(link);
    let days = null;
    if (linked && linked.day !== null) {
        if (!onChain) {
            refuse("unreachable");
            return;
        }
        preparing.value = true;
        const [sealed, read] = await Promise.all([
            quietly(seedOfDay(linked.day)),
            quietly(readDays()),
        ]);
        if (current !== generation) {
            return;
        }
        preparing.value = false;
        if (sealed === undefined || !read) {
            refuse("unreachable");
            return;
        }
        if (sealed === null) {
            refuse("invalid");
            return;
        }
        if (blocksLeft(linked.day, read) === null) {
            refuse("expired");
            return;
        }
        linked.seed = sealed;
        days = read;
    }
    const played = linked && replay(game.value, linked.seed, linked.moves);
    if (!played) {
        refuse("invalid");
        return;
    }
    const opened = { kind: "replace", path: link.path, linked, played, days };
    const saved = loadGame();
    if (saved && saved.moves.length > 0 && !continues(saved, linked)) {
        linkPending = false;
        linkPrompt.value = opened;
    } else {
        adopt(opened);
    }
}

function adopt({ path, linked, played, days }) {
    generation++;
    linkPending = false;
    linkPrompt.value = null;
    finishMoves(false);
    gameDay.value = linked.day;
    seed = linked.seed;
    moves.value = linked.moves;
    origin = null;
    cells.value = played.grid;
    piece.value = played.piece;
    saveGame();
    countFrom(days);
    router.replace(path);
}

function leaveLink() {
    const { path } = linkPrompt.value;
    loadOrStart();
    router.replace(path);
}

function answerLink(yes) {
    focusedButton.value = null;
    if (yes) {
        adopt(linkPrompt.value);
    } else {
        leaveLink();
    }
}

const LINK_PROMPTS = {
    replace: "Switch to this land?",
    expired: "This game link has expired.",
    invalid: "This game link is not valid.",
    unreachable: "This game link cannot be opened now.",
};
const linkQuestion = computed(() => linkPrompt.value && LINK_PROMPTS[linkPrompt.value.kind]);
function miniSprite(code, index) {
    if (code !== EMPTY) {
        return spriteOf(code);
    }
    const { linked, played } = linkPrompt.value;
    return isOver(played.grid, linked.moves.length) ? null : props.sprites[index];
}
const linkAnswers = computed(() =>
    linkPrompt.value?.kind === "replace"
        ? [
              { label: "Yes", yes: true },
              { label: "No", yes: false },
          ]
        : [{ label: "OK", yes: false }],
);

watch(
    () => [props.sprites, props.pieces, props.saveKey, props.finish, props.gameLink],
    (next, previous) => {
        if (props.gameLink) {
            openLink(props.gameLink);
            return;
        }
        const leftLink =
            previous?.[4] && next.slice(0, 4).every((value, i) => value === previous[i]);
        if (!leftLink || linkPending || linkPrompt.value) {
            loadOrStart();
        }
    },
    { immediate: true },
);

function savedElsewhere() {
    try {
        return localStorage.getItem(props.saveKey) !== saveOf();
    } catch {
        return false;
    }
}

function onStorage(event) {
    if (!props.saveKey || (event.key !== props.saveKey && event.key !== null)) {
        return;
    }
    if (linkPending || linkPrompt.value || minting() || !savedElsewhere()) {
        return;
    }
    loadOrStart();
}
onMounted(() => window.addEventListener("storage", onStorage));
onBeforeUnmount(() => window.removeEventListener("storage", onStorage));

watch(
    () => props.restartTo,
    (restartTo) => {
        if (restartTo) {
            if (!props.saveKey) {
                newGame();
            }
            router.replace(restartTo);
        }
    },
    { immediate: true },
);

const over = computed(
    () => props.pieces !== null && isOver(arrival.value ?? cells.value, moves.value.length),
);

let mintCheck = 0;
async function checkMinted(sameGame = false) {
    const current = ++mintCheck;
    if (!sameGame || !over.value || gameDay.value === null) {
        minted.value = false;
    }
    if (!over.value || gameDay.value === null) {
        return;
    }
    const account = await connectedAccount();
    const done = account && (await quietly(mintedBy(account, props.cols, gameDay.value, moves.value)));
    if (current === mintCheck) {
        minted.value = done === true;
    }
}
watch(
    () => (over.value && !busy.value && gameDay.value !== null ? cells.value : null),
    () => checkMinted(),
    { immediate: true },
);
let stopAccounts = null;
onMounted(() => (stopAccounts = onAccountChanged(() => checkMinted(true))));
onBeforeUnmount(() => stopAccounts?.());

const MESSAGE_MS = 4000;
const MINT_TEXTS = {
    wallet: "Check MetaMask",
    pending: "Minting",
    failed: "Mint failed",
    sent: "Mint sent",
};
const askingMint = computed(() => mintState.value?.kind === "offer");

function dropMint() {
    mintRun++;
    clearTimeout(messageTimer);
    mintState.value = null;
}
onBeforeUnmount(() => clearTimeout(messageTimer));

function showMessage(kind) {
    mintState.value = { kind };
    clearTimeout(messageTimer);
    messageTimer = setTimeout(() => {
        if (mintState.value?.kind === kind) {
            mintState.value = null;
        }
    }, MESSAGE_MS);
}

async function mintLand() {
    const run = ++mintRun;
    const fromKeyboard = focusedButton.value !== null && focusedButton.value === mintButton.value;
    if (gameDay.value === null) {
        showMessage("failed");
        return;
    }
    const metamask = await findMetaMask();
    if (run !== mintRun) {
        return;
    }
    if (!metamask) {
        showMessage("failed");
        return;
    }
    mintState.value = { kind: "offer" };
    if (fromKeyboard) {
        nextTick(() => focusButton(mintNoButton.value));
    }
}

async function answerMint(yes) {
    const fromKeyboard = focusedButton.value !== null;
    if (yes) {
        mint();
        return;
    }
    dropMint();
    if (fromKeyboard) {
        await nextTick();
        focusButton(mintButton.value);
    }
}

function failureOf(error, sent) {
    if (sent) {
        return "sent";
    }
    return error?.code === REFUSED ? null : "failed";
}

function endMint(kind, tokenId = null) {
    if (kind === "saved" && tokenId !== null) {
        mintState.value = { kind, tokenId };
    } else if (kind === "saved" || kind === null) {
        mintState.value = null;
    } else {
        showMessage(kind);
    }
    if (props.saveKey && savedElsewhere()) {
        loadOrStart();
    } else {
        poll();
    }
}

async function mint() {
    const run = ++mintRun;
    const current = () => run === mintRun;
    const [cols, day, played] = [props.cols, gameDay.value, moves.value];
    let sent = false;
    try {
        mintState.value = { kind: "wallet" };
        const account = await requestAccount();
        if (!current()) {
            return;
        }
        const { refused, transaction } = await prepareMint(account, cols, day, played).catch(
            () => ({ refused: "Unreachable" }),
        );
        if (!current()) {
            return;
        }
        if (refused === "AlreadyMinted") {
            mintCheck++;
            minted.value = true;
            endMint(null);
            return;
        }
        if (refused) {
            endMint("failed");
            return;
        }
        await toPolygon();
        if (!current()) {
            return;
        }
        const hash = await sendTransaction(account, transaction);
        sent = true;
        if (current()) {
            mintState.value = { kind: "pending" };
        }
        const result = await mintedToken(hash);
        if (!current()) {
            return;
        }
        if (!result) {
            endMint("failed");
            return;
        }
        mintCheck++;
        minted.value = true;
        endMint("saved", result.tokenId);
    } catch (error) {
        if (current()) {
            endMint(failureOf(error, sent));
        }
    }
}

const VERSION_LINE = `Castle didakoo v${version}`;

const rowsBelow = (sprite) => sprite.rows.length - 1 - sprite.rows.findLastIndex((row) => /[^.]/.test(row));

const GRIDS = PAGES.filter((page) => page.saveKey)
    .map(({ path, cols = COLS, rows = ROWS }) => ({ path, cols, rows, label: `${cols}×${rows}` }))
    .sort((a, b) => a.cols * a.rows - b.cols * b.rows);

const LOGO_GAP = 4;
const LOGO_SIDE = 4;
const LOGO_ABOVE = (LOGO_SIDE * 6) / 92;
const LOGO_BELOW = (LOGO_SIDE * 5) / 92;
const TITLE_GAP = 8;
const LINE_BELOW = 1.5;
const TITLE_UNITS = {
    wide: 3 * 16 + 2 * 2,
    tall: 11 - LINE_BELOW + LOGO_GAP + LOGO_SIDE + TITLE_GAP + 15,
};
const TITLE_SHARE = { wide: 0.9, tall: (0.2 * TITLE_UNITS.tall) / 17 };
const titleUnit = shallowRef(null);
const pageElement = useTemplateRef("page");
function fitTitle() {
    const ratio = window.devicePixelRatio || 1;
    const text = parseFloat(getComputedStyle(pageElement.value).getPropertyValue("--text"));
    const fit = Math.min(
        (4 * text) / 11,
        (window.innerWidth * TITLE_SHARE.wide) / TITLE_UNITS.wide,
        (window.innerHeight * TITLE_SHARE.tall) / TITLE_UNITS.tall,
    );
    titleUnit.value = Math.max(1, Math.floor(fit * ratio)) / ratio;
}
onMounted(() => {
    fitTitle();
    window.addEventListener("resize", fitTitle);
});
onBeforeUnmount(() => window.removeEventListener("resize", fitTitle));

const STARTING_MS = 2000;
const launching = shallowRef(false);
const starting = computed(() => launching.value || preparing.value);
let launchTimer = null;
function chooseGrid(grid) {
    launching.value = true;
    clearTimeout(launchTimer);
    launchTimer = setTimeout(() => (launching.value = false), STARTING_MS);
    router.push(grid.path);
}
onBeforeUnmount(() => clearTimeout(launchTimer));

const REPO_URL = "https://github.com/didakoo-hub/castle";
const PRIVACY_URL = "./PRIVACY.txt";

const linkPath = computed(
    () =>
        PAGES.find(
            (page) =>
                page.saveKey &&
                (page.cols ?? COLS) === props.cols &&
                (page.rows ?? ROWS) === props.rows,
        )?.path ?? route.path,
);
function linkOfGame() {
    if (seed === null || origin) {
        return null;
    }
    const digits = moves.value.map((cell) => MOVE_DIGITS[cell]).join("");
    const day = gameDay.value ?? seed.slice(2);
    const game = `${linkPath.value.slice(1)}/${day}/${digits}`;
    return new URL(`game/?${game}`, `${location.origin}${location.pathname}`).href;
}

const COPIED_MS = 1500;
const copied = shallowRef(false);
let copiedTimer = null;
async function copyGameLink() {
    const link = linkOfGame();
    try {
        await navigator.clipboard.writeText(link);
    } catch {
        if (!copyByCommand(link)) {
            return;
        }
    }
    copied.value = true;
    clearTimeout(copiedTimer);
    copiedTimer = setTimeout(() => (copied.value = false), COPIED_MS);
}
onBeforeUnmount(() => clearTimeout(copiedTimer));

function copyByCommand(text) {
    const focused = document.activeElement;
    const field = document.createElement("textarea");
    field.value = text;
    field.readOnly = true;
    field.style.position = "fixed";
    field.style.opacity = "0";
    document.body.append(field);
    field.select();
    field.setSelectionRange(0, text.length);
    let done = false;
    try {
        done = document.execCommand("copy");
    } catch {
        done = false;
    }
    field.remove();
    focused?.focus({ preventScroll: true });
    return done;
}

const askingRestart = shallowRef(false);
let focusStartPage = false;
watch(
    () => props.start,
    async (start) => {
        if (start && focusStartPage) {
            focusStartPage = false;
            await nextTick();
            focusButton(firstGridButton());
        }
    },
);
function askRestart() {
    const fromKeyboard = focusedButton.value === restartButton.value;
    askingRestart.value = true;
    if (fromKeyboard) {
        nextTick(() => focusButton(noButton.value));
    }
}
async function answerRestart(yes) {
    const fromKeyboard = focusedButton.value !== null;
    askingRestart.value = false;
    if (yes) {
        focusStartPage = fromKeyboard;
        router.replace(route.meta.restart);
    } else if (fromKeyboard) {
        await nextTick();
        focusButton(restartButton.value);
    }
}
function onOutside(event) {
    if (!controlsElement.value?.contains(event.target)) {
        askingRestart.value = false;
    }
    if (askingMint.value && !mintElement.value?.contains(event.target)) {
        dropMint();
    }
}
function onEscape(event) {
    if (event.key !== "Escape") {
        return;
    }
    if (askingRestart.value) {
        answerRestart(false);
    }
    if (askingMint.value) {
        answerMint(false);
    }
}
function listenWhileAsking(asking) {
    const listen = asking ? document.addEventListener : document.removeEventListener;
    listen.call(document, "pointerdown", onOutside, true);
    listen.call(document, "focusin", onOutside);
    listen.call(document, "keydown", onEscape);
}
watch(() => askingRestart.value || askingMint.value, listenWhileAsking);
onBeforeUnmount(() => listenWhileAsking(false));

const GITHUB_MARK =
    "M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-." +
    "01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.6" +
    "3-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89" +
    "-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1" +
    ".32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51" +
    ".56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-." +
    "01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0 0 16 8c0-4.42-3.58-8-8-8z";

const score = computed(() => scoreOf(cells.value));

const labelLines = computed(() => (props.pieces ? 2 : 0) + (asSaved.value ? 1 : 0));

const isEmpty = (index) => cells.value[index] === EMPTY;
const isOpen = (index) => isEmpty(index) && !over.value;
const canPlace = (index) => piece.value !== EMPTY && !busy.value && isOpen(index);
const spriteAt = (index) =>
    isEmpty(index) ? props.sprites[index] : spriteOf(cells.value[index]);
const shown = (index) => {
    const sprite = spriteAt(index);
    if (!isEmpty(index)) {
        return sprite;
    }
    if (traveling.value || over.value) {
        return null;
    }
    if (index === hovered.value && sprite?.hovered && canPlace(index) && !askingRestart.value) {
        return sprite.hovered;
    }
    return index === cursor.value && sprite?.cursor ? sprite.cursor : sprite;
};

function crumble(time, cell, code, kind) {
    const duration = kind === "vaporized" ? VAPORIZE_MS : DESTROY_MS;
    const bit = { id: effectCount++, cell, sprite: spriteOf(code), kind, duration };
    const gone = () => (debris.value = debris.value.filter((other) => other !== bit));
    timers.push(setTimeout(() => (debris.value = [...debris.value, bit]), time));
    timers.push(setTimeout(gone, time + duration));
    return time + duration;
}

function grow(time, cell, code, from) {
    const growth = {
        id: effectCount++,
        cell,
        sprite: spriteOf(code),
        from: spriteOf(from),
        duration: GROW_MS,
    };
    const others = () => growths.value.filter((other) => other.cell !== cell);
    const grown = () => (growths.value = growths.value.filter((other) => other !== growth));
    timers.push(setTimeout(() => (growths.value = [...others(), growth]), time));
    timers.push(setTimeout(grown, time + GROW_MS));
    return time + GROW_MS;
}

const growthAt = (index) => growths.value.find((growth) => growth.cell === index);

const aroundOf = (index) => {
    const col = index % props.cols;
    const sides = [-1, 0, 1].filter((dx) => col + dx >= 0 && col + dx < props.cols);
    return [-1, 0, 1]
        .flatMap((dy) => sides.map((dx) => index + dy * props.cols + dx))
        .filter((other) => other >= 0 && other < props.cols * props.rows && other !== index);
};
const nearMonster = computed(
    () => new Set(cells.value.flatMap((code, index) => (isMonster(code) ? aroundOf(index) : []))),
);
const sheltered = (index) => roaming.value || nearMonster.value.has(index);

function showTrips(trips, final, swept, grown) {
    if ((trips.length === 0 && swept.length === 0 && !grown) || reducedMotion()) {
        cells.value = final;
        return;
    }
    arrival.value = final;
    busy.value = true;
    traveling.value = trips.length > 0 || grown !== null;
    roaming.value = trips.length > 0;
    const vaporize = (time, gone) =>
        Math.max(time, ...gone.map((bit) => crumble(time, bit.index, bit.code, "vaporized")));
    let end = vaporize(0, swept);
    if (grown) {
        end = Math.max(end, grow(0, grown.index, grown.code, grown.from) + AFTER_GROW_MS);
    }
    let start = 0;
    trips.forEach(({ code, from, way, before, after, swept: tripSwept }, id) => {
        const left = before.map((cell, i) => (i === from ? EMPTY : cell));
        const destroyed = way.slice(0, -1).filter((cell) => !isDark(left[cell]));
        const reached = (step) => {
            const crossed = way.slice(0, step + 1);
            return step === way.length - 1
                ? after
                : left.map((code, i) =>
                      destroyed.includes(i) && crossed.includes(i) ? EMPTY : code,
                  );
        };
        const walker = { id, sprite: spriteOf(code), from };
        timers.push(setTimeout(() => leave(walker, left, way), start));
        way.forEach((cell, step) => {
            const time = start + (step + 1) * TRIP_MS;
            timers.push(setTimeout(() => (cells.value = reached(step)), time));
            if (destroyed.includes(cell) && left[cell] !== EMPTY) {
                end = Math.max(end, crumble(time, cell, left[cell], "destroyed"));
            }
        });
        start += way.length * TRIP_MS;
        timers.push(setTimeout(() => (walkers.value = []), start));
        end = Math.max(end, vaporize(start, tripSwept));
        const to = way.at(-1);
        if (isMonster(after[to])) {
            const larger = code > before[to] ? code : before[to];
            end = Math.max(end, grow(start, to, after[to], larger) + AFTER_GROW_MS);
        }
    });
    timers.push(setTimeout(finishMoves, Math.max(start, end)));
}

async function leave(walker, left, way) {
    cells.value = left;
    walkers.value = [walker];
    await nextTick();
    const element = cellElements[walker.from]?.querySelector(`[data-walker="${walker.id}"]`);
    if (!element) {
        return;
    }
    const start = cellElements[walker.from].getBoundingClientRect();
    const keyframes = [walker.from, ...way].map((cell, step) => {
        const end = cellElements[cell].getBoundingClientRect();
        return {
            transform: `translate(${end.left - start.left}px, ${end.top - start.top}px)`,
            offset: step / way.length,
            easing: `steps(${MOVE_STEPS}, jump-end)`,
        };
    });
    const timing = { duration: way.length * TRIP_MS, fill: "forwards" };
    slides.push(element.animate(keyframes, timing));
}

function finishMoves(show = true) {
    timers.forEach((timer) => clearTimeout(timer));
    timers = [];
    slides.forEach((slide) => slide.cancel());
    slides = [];
    walkers.value = [];
    debris.value = [];
    growths.value = [];
    traveling.value = false;
    roaming.value = false;
    busy.value = false;
    if (show && arrival.value) {
        cells.value = arrival.value;
    }
    arrival.value = null;
}
onBeforeUnmount(() => finishMoves(false));

function place(index) {
    const { placed, swept, grown, trips, final } = playTurn(
        game.value,
        cells.value,
        index,
        piece.value,
    );
    moves.value = [...moves.value, index];
    piece.value = pieceAt(game.value, seed, moves.value.length, final);
    cells.value = placed;
    saveGame();
    showTrips(trips, final, swept, grown);
}

let pressedWhileAsking = false;
const onPress = () => (pressedWhileAsking = askingRestart.value);
onMounted(() => window.addEventListener("pointerdown", onPress, true));
onBeforeUnmount(() => window.removeEventListener("pointerdown", onPress, true));

function onCellClick(index) {
    if (canPlace(index) && !pressedWhileAsking) {
        place(index);
    }
}

const ARROW_STEPS = {
    ArrowUp: [-1, 0],
    ArrowDown: [1, 0],
    ArrowLeft: [0, -1],
    ArrowRight: [0, 1],
};

function emptyCellFrom(from, step) {
    const rowOf = (index) => Math.floor(index / props.cols);
    const colOf = (index) => index % props.cols;
    const candidates = [];
    for (let index = 0; index < props.cols * props.rows; index++) {
        const rows = rowOf(index) - rowOf(from);
        const cols = colOf(index) - colOf(from);
        const [down, right] = step ?? [0, 0];
        const ahead = rows * down + cols * right;
        const aside = step
            ? Math.abs(rows * right) + Math.abs(cols * down)
            : Math.abs(rows) + Math.abs(cols);
        if (isOpen(index) && (!step || ahead > 0)) {
            candidates.push({ index, aside, ahead });
        }
    }
    candidates.sort((a, b) => a.aside - b.aside || a.ahead - b.ahead || a.index - b.index);
    return candidates[0]?.index ?? null;
}

const cellElements = [];
const gridElement = useTemplateRef("grid");
const restartButton = useTemplateRef("restart");
const yesButton = useTemplateRef("restartYes");
const noButton = useTemplateRef("restartNo");
const controlsElement = useTemplateRef("controls");
const mintElement = useTemplateRef("mintLine");
const mintButton = useTemplateRef("mintLand");
const mintYesButton = useTemplateRef("mintYes");
const mintNoButton = useTemplateRef("mintNo");
const linkButton = useTemplateRef("gameLink");
const startInfoButton = useTemplateRef("startInfo");
const startPrivacyButton = useTemplateRef("startPrivacy");
const gridButtons = useTemplateRef("grids");
const answerButtons = useTemplateRef("answers");
const firstGridButton = () =>
    gridButtons.value?.find((button) => button.dataset.grid === GRIDS[0].path) ?? null;

const focusedButton = shallowRef(null);

function focusButton(button) {
    button?.focus({ focusVisible: true });
    focusedButton.value = button ?? null;
}

function beyond(from, to, [down, right]) {
    if (down !== 0) {
        return down > 0 ? to.top >= from.bottom : to.bottom <= from.top;
    }
    return right > 0 ? to.left >= from.right : to.right <= from.left;
}

function emptyCellNear(from, [down, right]) {
    const middleOf = (box) => [(box.top + box.bottom) / 2, (box.left + box.right) / 2];
    const [y, x] = middleOf(from);
    let best = null;
    for (let index = 0; index < props.cols * props.rows; index++) {
        if (!isOpen(index)) {
            continue;
        }
        const [cellY, cellX] = middleOf(cellElements[index].getBoundingClientRect());
        const ahead = (cellY - y) * down + (cellX - x) * right;
        const aside = Math.abs((cellY - y) * right) + Math.abs((cellX - x) * down);
        if (best === null || aside < best.aside || (aside === best.aside && ahead < best.ahead)) {
            best = { index, aside, ahead };
        }
    }
    return best?.index ?? null;
}

function focusTarget(from, step) {
    if (linkPrompt.value) {
        const buttons = answerButtons.value ?? [];
        return buttons.includes(from)
            ? nearestButton(from, buttons, step)
            : (buttons.at(-1) ?? null);
    }
    if (props.start) {
        const buttons = [startInfoButton.value, startPrivacyButton.value, ...(gridButtons.value ?? [])].filter(
            Boolean,
        );
        return buttons.includes(from) ? nearestButton(from, buttons, step) : firstGridButton();
    }
    const buttons = [
        restartButton.value,
        yesButton.value,
        noButton.value,
        mintButton.value,
        mintYesButton.value,
        mintNoButton.value,
        linkButton.value,
    ].filter(Boolean);
    if (buttons.includes(from)) {
        const box = from.getBoundingClientRect();
        const other = nearestButton(from, buttons, step);
        const grid = gridElement.value.getBoundingClientRect();
        const cell = beyond(box, grid, step) ? emptyCellNear(box, step) : null;
        if (cell !== null && (!other || beyond(grid, other.getBoundingClientRect(), step))) {
            return cellElements[cell];
        }
        return other;
    }
    const cell = cellElements.indexOf(from);
    if (cell < 0) {
        const middle = Math.floor(props.rows / 2) * props.cols + Math.floor(props.cols / 2);
        const target = emptyCellFrom(middle);
        return target !== null ? cellElements[target] : (mintButton.value ?? restartButton.value);
    }
    const target = emptyCellFrom(cell, step);
    if (target !== null) {
        return cellElements[target];
    }
    const first = mintButton.value ?? mintNoButton.value ?? restartButton.value;
    if (over.value) {
        return first;
    }
    const grid = gridElement.value.getBoundingClientRect();
    return (
        [first, linkButton.value].find(
            (button) => button && beyond(grid, button.getBoundingClientRect(), step),
        ) ?? null
    );
}

function nearestButton(from, buttons, step) {
    const box = from.getBoundingClientRect();
    const [down, right] = step;
    const ahead = (button) => {
        const other = button.getBoundingClientRect();
        return (other.top - box.top) * down + (other.left - box.left) * right;
    };
    const aside = (button) => {
        const other = button.getBoundingClientRect();
        return down === 0 && (other.bottom <= box.top || other.top >= box.bottom) ? 1 : 0;
    };
    const across = (button) => {
        const other = button.getBoundingClientRect();
        return down === 0
            ? Math.abs(other.top + other.bottom - box.top - box.bottom)
            : Math.abs(other.left + other.right - box.left - box.right);
    };
    return (
        buttons
            .filter((button) => button !== from && beyond(box, button.getBoundingClientRect(), step))
            .sort((a, b) => aside(a) - aside(b) || ahead(a) - ahead(b) || across(a) - across(b))[0] ?? null
    );
}

function onKeydown(event) {
    const step = ARROW_STEPS[event.key];
    if (
        !(props.pieces || props.start) ||
        !step ||
        starting.value ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey
    ) {
        return;
    }
    event.preventDefault();
    const target = focusTarget(document.activeElement, step);
    if (target === null) {
        return;
    }
    target.focus({ focusVisible: true });
    const cell = cellElements.indexOf(target);
    if (cell >= 0) {
        cursor.value = cell;
    } else {
        focusedButton.value = target;
    }
}
onMounted(() => window.addEventListener("keydown", onKeydown));
onBeforeUnmount(() => window.removeEventListener("keydown", onKeydown));

const linkLines = shallowRef(null);
const linkTitleElement = useTemplateRef("gameLinkTitle");
const cornerElement = useTemplateRef("corner");
function fitGameLink() {
    const title = linkTitleElement.value;
    if (!title) {
        return;
    }
    const lineHeight = parseFloat(getComputedStyle(title).lineHeight);
    const top = title.getBoundingClientRect().bottom;
    const gridBottom = gridElement.value.getBoundingClientRect().bottom;
    let limit = cornerElement.value.getBoundingClientRect().top - lineHeight / 2;
    if (top < gridBottom) {
        limit = Math.min(limit, gridBottom);
    }
    linkLines.value = Math.max(0, Math.floor((limit - top) / lineHeight));
}
watch(
    () => [asSaved.value, starting.value, linkPrompt.value, props.cols, props.rows],
    () => nextTick(fitGameLink),
    { flush: "post" },
);
const pageSize = new ResizeObserver(() => fitGameLink());
onMounted(() => {
    pageSize.observe(pageElement.value);
    fitGameLink();
});
onBeforeUnmount(() => pageSize.disconnect());

function onCellFocus(event, index) {
    cursor.value = event.target.matches(":focus-visible") ? index : null;
}

function onButtonFocus(event) {
    focusedButton.value = event.target.matches(":focus-visible") ? event.target : null;
}

const HOVER_TARGETS = ".control, .mint-land, .game-link";
const pointing = shallowRef(false);

function onPointerMove(event) {
    if (event.pointerType === "touch") {
        return;
    }
    pointing.value = true;
    const button = event.target.closest(HOVER_TARGETS);
    if (button && (button !== document.activeElement || focusedButton.value !== null)) {
        button.focus({ preventScroll: true });
        focusedButton.value = null;
    }
    const element = event.target.closest(".cell");
    hovered.value = element && cellElements.indexOf(element);
    if (
        element &&
        canPlace(hovered.value) &&
        !askingRestart.value &&
        (element !== document.activeElement || cursor.value !== null)
    ) {
        element.focus({ preventScroll: true });
        cursor.value = null;
    }
}

watch([focusedButton, cursor], ([button, cell]) => {
    if (button !== null || cell !== null) {
        pointing.value = false;
        hovered.value = null;
    }
});

function onCellKey(event, index) {
    event.preventDefault();
    if (event.repeat) {
        return;
    }
    if (canPlace(index)) {
        place(index);
    }
}
</script>

<template>
    <main
        ref="page"
        class="page"
        :class="{ pointing }"
        @pointermove="onPointerMove"
        @pointerleave="hovered = null"
    >
        <div v-if="start || starting || linkPrompt" class="start">
            <div v-if="linkPrompt?.played && !starting" class="mini-grid" aria-hidden="true">
                <div v-for="(code, index) in linkPrompt.played.grid" :key="index" class="mini-cell">
                    <PixelSprite v-if="miniSprite(code, index)" :sprite="miniSprite(code, index)" />
                </div>
            </div>
            <h1 v-else class="title" :style="titleUnit && { '--unit': `${titleUnit}px` }">
                <span>Castle</span>
                <img class="title-logo" :src="DIDAKOO_LOGO" alt="didakoo" />
                <span class="title-sprites" aria-hidden="true"
                    ><span
                        v-for="(sprite, index) in TITLE_SPRITES"
                        :key="index"
                        class="title-sprite"
                        :style="{ marginBottom: `calc(${-rowsBelow(sprite)} * var(--unit))` }"
                        ><PixelSprite :sprite="sprite" /></span
                ></span>
            </h1>
            <template v-if="linkPrompt && !starting">
                <p class="label" role="alert">{{ linkQuestion }}</p>
                <div class="grids">
                    <button
                        v-for="answer in linkAnswers"
                        :key="answer.label"
                        ref="answers"
                        type="button"
                        class="label control"
                        :class="{ focused: focusedButton?.dataset.answer === answer.label }"
                        :data-answer="answer.label"
                        @click="answerLink(answer.yes)"
                        @focus="onButtonFocus"
                        @blur="focusedButton = null"
                    >
                        {{ answer.label }}
                    </button>
                </div>
            </template>
            <p v-else-if="starting" class="label" role="status">Starting <Dots /></p>
            <p v-else class="label">Choose the size of your new land:</p>
            <div v-if="!linkPrompt || starting" class="start-buttons" :class="{ unseen: starting }">
                <div class="grids">
                    <button
                        v-for="grid in GRIDS"
                        :key="grid.path"
                        ref="grids"
                        type="button"
                        class="label control grid-choice"
                        :class="{ focused: focusedButton?.dataset.grid === grid.path }"
                        :data-grid="grid.path"
                        @click="chooseGrid(grid)"
                        @focus="onButtonFocus"
                        @blur="focusedButton = null"
                    >
                        {{ grid.label }}
                    </button>
                </div>
            </div>
        </div>
        <div
            v-if="!start"
            v-show="!starting && !linkPrompt"
            class="board"
            :class="{ 'with-side-cell': sideCell }"
        >
            <div v-if="sideCell" class="side">
                <div v-if="pieces" class="side-labels">
                    <div ref="controls" class="controls">
                        <template v-if="askingRestart">
                            <p class="label">Restart ?</p>
                            <button
                                ref="restartYes"
                                type="button"
                                class="label control answer"
                                :class="{ focused: focusedButton === yesButton }"
                                @click="answerRestart(true)"
                                @focus="onButtonFocus"
                                @blur="focusedButton = null"
                            >
                                Yes
                            </button>
                            <button
                                ref="restartNo"
                                type="button"
                                class="label control answer"
                                :class="{ focused: focusedButton === noButton }"
                                @click="answerRestart(false)"
                                @focus="onButtonFocus"
                                @blur="focusedButton = null"
                            >
                                No
                            </button>
                        </template>
                        <button
                            v-if="!askingRestart"
                            ref="restart"
                            type="button"
                            class="label control"
                            :class="{ focused: focusedButton === restartButton }"
                            @click="askRestart"
                            @focus="onButtonFocus"
                            @blur="focusedButton = null"
                        >
                            Restart
                        </button>
                    </div>
                    <div v-if="pieces" ref="mintLine" class="first-line">
                        <p class="label" :class="{ unseen: over }">Next item :</p>
                        <template v-if="over">
                            <p v-if="mintState?.kind === 'saved'" class="label mint-line">
                                Minted #{{ mintState.tokenId }}
                            </p>
                            <p v-else-if="minted" class="label mint-line">Already minted</p>
                            <div v-else-if="askingMint" class="mint-line">
                                <p class="label">{{ MINT_POL }} POL ?</p>
                                <button
                                    ref="mintYes"
                                    type="button"
                                    class="label control answer"
                                    :class="{ focused: focusedButton === mintYesButton }"
                                    @click="answerMint(true)"
                                    @focus="onButtonFocus"
                                    @blur="focusedButton = null"
                                >
                                    Yes
                                </button>
                                <button
                                    ref="mintNo"
                                    type="button"
                                    class="label control answer"
                                    :class="{ focused: focusedButton === mintNoButton }"
                                    @click="answerMint(false)"
                                    @focus="onButtonFocus"
                                    @blur="focusedButton = null"
                                >
                                    No
                                </button>
                            </div>
                            <p v-else-if="mintState" class="label mint-line" role="status">
                                {{ MINT_TEXTS[mintState.kind]
                                }}<Dots v-if="MINT_WAITS.has(mintState.kind)" />
                            </p>
                            <button
                                v-else
                                ref="mintLand"
                                type="button"
                                class="mint-land"
                                :class="{ focused: focusedButton === mintButton }"
                                @click="mintLand"
                                @focus="onButtonFocus"
                                @blur="focusedButton = null"
                            >
                                Mint land
                            </button>
                        </template>
                    </div>
                    <p class="label" aria-live="polite">
                        Score : {{ score.toLocaleString("en-US") }}
                    </p>
                    <p v-if="asSaved" class="label">
                        Expires in : <template v-if="expiresIn">{{ expiresIn }}</template
                        ><template v-else-if="gameDay === null">/</template><Dots v-else />
                    </p>
                </div>
                <div class="side-cell">
                    <PixelSprite v-if="piece && !over && !busy" :sprite="spriteOf(piece)" />
                </div>
            </div>
            <div ref="grid" class="grid">
                <div
                    v-for="cell in cols * rows"
                    :key="cell"
                    :ref="(element) => (cellElements[cell - 1] = element)"
                    class="cell"
                    :class="{ placeable: canPlace(cell - 1) }"
                    :role="canPlace(cell - 1) ? 'button' : undefined"
                    :tabindex="pieces ? (canPlace(cell - 1) ? 0 : -1) : undefined"
                    @click="onCellClick(cell - 1)"
                    @focus="onCellFocus($event, cell - 1)"
                    @blur="cursor = null"
                    @keydown.enter="onCellKey($event, cell - 1)"
                    @keydown.space="onCellKey($event, cell - 1)"
                >
                    <GrowingSprite
                        v-if="growthAt(cell - 1)"
                        :key="growthAt(cell - 1).id"
                        :sprite="growthAt(cell - 1).sprite"
                        :from="growthAt(cell - 1).from"
                        :duration="growthAt(cell - 1).duration"
                    />
                    <PixelSprite v-else-if="shown(cell - 1)" :sprite="shown(cell - 1)" />
                    <WalkingPeople
                        v-if="spriteAt(cell - 1)?.people"
                        :count="spriteAt(cell - 1).people"
                        :seed="cell"
                        :ground="spriteAt(cell - 1).ground"
                        :door="spriteAt(cell - 1).door"
                        :sheltered="sheltered(cell - 1)"
                    />
                    <div
                        v-for="walker in walkers.filter((other) => other.from === cell - 1)"
                        :key="walker.id"
                        :data-walker="walker.id"
                        class="walker"
                    >
                        <PixelSprite :sprite="walker.sprite" />
                    </div>
                    <div
                        v-for="bit in debris.filter((other) => other.cell === cell - 1)"
                        :key="bit.id"
                        class="debris"
                    >
                        <DisintegratingSprite
                            :sprite="bit.sprite"
                            :kind="bit.kind"
                            :duration="bit.duration"
                        />
                    </div>
                </div>
            </div>
            <button
                v-if="asSaved && linkOfGame()"
                ref="gameLink"
                type="button"
                class="game-link"
                :class="{ focused: focusedButton === linkButton }"
                @click="copyGameLink"
                @focus="onButtonFocus"
                @blur="focusedButton = null"
            >
                <span ref="gameLinkTitle" class="game-link-title" aria-live="polite">
                    {{ copied ? "Copied" : "Game link :" }}
                </span>
                <span
                    v-show="linkLines !== 0"
                    class="game-link-address"
                    :style="{ WebkitLineClamp: linkLines }"
                    >{{ linkOfGame() }}</span
                >
            </button>
        </div>
        <div ref="corner" class="corner">
            <div class="corner-links">
                <a
                    ref="startInfo"
                    :href="REPO_URL"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="label control info"
                    :class="{ focused: focusedButton === startInfoButton }"
                    @focus="onButtonFocus"
                    @blur="focusedButton = null"
                >
                    Info
                    <svg class="github" viewBox="0 0 16 16" aria-hidden="true">
                        <path :d="GITHUB_MARK" />
                    </svg>
                </a>
                <a
                    ref="startPrivacy"
                    :href="PRIVACY_URL"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="label control"
                    :class="{ focused: focusedButton === startPrivacyButton }"
                    @focus="onButtonFocus"
                    @blur="focusedButton = null"
                >
                    Privacy
                </a>
            </div>
            <p class="label">{{ VERSION_LINE }}</p>
        </div>
    </main>
</template>

<style scoped>
.page {
    --pad: clamp(0.5rem, 2vw, 1.5rem);
    --text: 11px;
    --link-text: var(--text);
    --grid-text: var(--text);

    display: flex;
    align-items: center;
    justify-content: center;
    box-sizing: border-box;
    position: relative;
    height: 100%;
    padding: 0 var(--pad);
    -webkit-user-select: none;
    user-select: none;
}

@media (min-resolution: 2dppx) {
    .page {
        --grid-text: 16.5px;
    }
}

@media (min-resolution: 3dppx) {
    .page {
        --grid-text: calc(44px / 3);
    }
}

@media (min-resolution: 2dppx) and (min-width: 1100px),
    (min-resolution: 2dppx) and (min-width: 640px) and (orientation: portrait) {
    .page {
        --text: 16.5px;
        --link-text: 11px;
        --grid-text: 22px;
    }
}

@media (max-resolution: 1.99dppx) and (min-width: 1280px) {
    .page {
        --text: 22px;
        --grid-text: 33px;
    }
}

.label {
    margin: 0;
    color: #ffffff;
    font-size: var(--text);
    line-height: 1.4;
    white-space: nowrap;
}

.label.grid-choice {
    font-size: var(--grid-text);
}

.side-labels {
    position: absolute;
    top: calc(var(--cell) * (0.12 + 0.76 * 8.5 / 16));
    right: calc(100% + var(--cell) * 0.05);
    transform: translateY(-0.7em);
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 0.5em;
    font-size: var(--text);
}

.corner {
    position: absolute;
    left: 1em;
    bottom: 1em;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 0.5em;
    font-size: var(--text);
}

.corner-links {
    display: flex;
    gap: 3ch;
    font-size: 11px;
}

.corner-links .label {
    font-size: inherit;
}

.corner-links .control.focused::before {
    margin-right: 0.25em;
}

.start {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 1em;
    font-size: var(--text);
}

.start-buttons {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 1em;
}

.start-buttons.unseen {
    visibility: hidden;
}

.grids {
    display: flex;
    gap: 3ch;
}

.title {
    --unit: calc(4 * var(--text) / 11);

    display: flex;
    flex-direction: column;
    align-items: center;
    margin: 0 0 var(--text);
    color: #ffffff;
    font-size: calc(11 * var(--unit));
    font-weight: 400;
    line-height: 1;
    white-space: nowrap;
}

.mini-grid {
    --mini-cell: min(40svh / v-bind(rows), (100vw - 2 * var(--pad)) / (1.5 * v-bind(cols)));

    display: grid;
    grid-template-columns: repeat(v-bind(cols), var(--mini-cell));
    grid-template-rows: repeat(v-bind(rows), var(--mini-cell));
    margin: 0 0 var(--text);
    border-top: 0.1px solid v-bind(lineColor);
    border-left: 0.1px solid v-bind(lineColor);
}

.mini-cell {
    box-sizing: border-box;
    padding: 12%;
    border-right: 0.1px solid v-bind(lineColor);
    border-bottom: 0.1px solid v-bind(lineColor);
}

.title-sprites {
    display: flex;
    align-items: flex-end;
    gap: calc(2 * var(--unit));
    margin-top: calc(v-bind("TITLE_GAP - 1") * var(--unit));
}

.title-sprite {
    width: calc(16 * var(--unit));
    height: calc(16 * var(--unit));
}

.title-logo {
    height: calc(v-bind("(LOGO_SIDE * 103) / 92") * var(--unit));
    margin-top: calc(v-bind("LOGO_GAP - LINE_BELOW - LOGO_ABOVE") * var(--unit));
    margin-bottom: calc(v-bind("-LOGO_BELOW") * var(--unit));
}

.label.unseen {
    visibility: hidden;
}

.first-line {
    position: relative;
}

.mint-land,
.mint-line {
    position: absolute;
    top: 50%;
    right: 0;
    transform: translateY(-50%);
}

.mint-line {
    display: flex;
    align-items: center;
    gap: 2ch;
}

.mint-land {
    padding: 0.25em 0.75em;
    border: 0.1px solid #ffffff;
    background: none;
    color: #ffffff;
    font: inherit;
    line-height: 1.4;
    white-space: nowrap;
    opacity: 0.6;
    cursor: pointer;
    transition: opacity 0.15s;
}

.page.pointing .mint-land:hover {
    opacity: 1;
}

.controls {
    position: absolute;
    right: 0.5em;
    bottom: calc(100% + 1em);
    display: flex;
    align-items: center;
    gap: 2ch;
}

.control {
    position: relative;
    padding: 0;
    border: none;
    background: none;
    font-family: inherit;
    text-decoration: none;
    opacity: 0.6;
    cursor: pointer;
    transition: opacity 0.15s;
}

.page.pointing .control:hover {
    opacity: 1;
}

.info {
    display: flex;
    align-items: center;
    gap: 0.35em;
}

.control:focus,
.mint-land:focus {
    outline: none;
}

.control.focused,
.mint-land.focused,
.game-link.focused {
    opacity: 1;
}

.control.focused::before,
.mint-land.focused::before,
.game-link.focused::before {
    content: "►";
    content: "►" / "";
    position: absolute;
    top: 0;
    right: 100%;
    margin-right: 1ch;
    line-height: 1.4;
}

.answer.focused::before {
    margin-right: 0;
}

.mint-land.focused::before {
    top: 0.25em;
}

.github {
    flex: none;
    width: 1em;
    height: 1em;
    fill: currentColor;
}

.board {
    --line: 0.1px solid v-bind(lineColor);
    --cell: min(80svh / v-bind(rows), (100vw - 2 * var(--pad)) / v-bind(cols));

    display: flex;
    align-items: center;
    justify-content: center;
}

.board.with-side-cell {
    --label-room: calc(12 * var(--text));
    --cell: min(
        80svh / v-bind(rows),
        (100vw - 2 * var(--pad) - 2 * var(--label-room)) / (v-bind(cols) + 2)
    );

    position: relative;
    align-items: flex-start;
    gap: var(--cell);
}

.board.with-side-cell > .side {
    margin-top: var(--cell);
}

.game-link {
    position: absolute;
    top: calc(
        max(
                2 * var(--cell),
                var(--cell) * (1.12 + 0.76 * 8.5 / 16) + 4.5 * var(--text)
            ) + 2 * var(--text)
    );
    left: calc(-1 * var(--label-room));
    width: calc(var(--label-room) + var(--cell));
    padding: 0;
    border: none;
    background: none;
    color: #ffffff;
    font-family: inherit;
    font-size: var(--link-text);
    line-height: 1.4;
    text-align: left;
    opacity: 0.6;
    cursor: pointer;
    transition: opacity 0.15s;
}

.page.pointing .game-link:hover {
    opacity: 1;
}

.game-link:focus {
    outline: none;
}

.game-link-title {
    display: block;
}

.game-link-address {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    overflow: hidden;
    word-break: break-all;
}

@media (orientation: portrait) {
    .board.with-side-cell {
        --below: calc(5.9 * var(--text) + 2.8 * var(--link-text) + 1.4 * 11px);
        --room: calc(100svh - var(--below) - var(--pad));
        --cell: min(
            var(--room) / (v-bind(rows) + 1.5),
            (var(--room) - 3.1 * var(--text)) / (v-bind(rows) + 1.5 - 0.12 - 0.76 * 8.5 / 16),
            (var(--room) - (1.9 * v-bind(labelLines) + 3.9) * var(--text)) / v-bind(rows),
            (100vw - 2 * var(--pad)) / v-bind(cols)
        );
        --above: calc(
            var(--pad) +
                max(
                    0px,
                    3.1 * var(--text) - var(--cell) * (0.12 + 0.76 * 8.5 / 16),
                    (1.9 * v-bind(labelLines) + 3.9) * var(--text) - 1.5 * var(--cell)
                )
        );

        position: relative;
        top: calc(
            var(--above) +
                (100svh - var(--above) - var(--below) - var(--cell) * (v-bind(rows) + 1.5)) / 3 -
                (100svh - var(--cell) * (v-bind(rows) + 1.5)) / 2
        );
        flex-direction: column;
        align-items: center;
        gap: calc(var(--cell) / 2);
    }

    .board.with-side-cell > .side {
        top: min(
            0px,
            calc(
                var(--cell) * (1.38 - 0.76 * 8.5 / 16) - (1.9 * v-bind(labelLines) + 0.8) *
                    var(--text)
            )
        );
        display: flex;
        align-items: flex-start;
        gap: calc(var(--cell) * 0.05);
        height: var(--cell);
        margin-top: 0;
    }

    .board.with-side-cell .side-labels {
        position: relative;
        right: auto;
    }

    .game-link {
        top: calc(100% + 2 * var(--text));
        left: calc(var(--text) - (100vw - var(--cell) * v-bind(cols)) / 2);
        width: calc(100vw - 2 * var(--text));
    }

    .game-link.focused::before {
        margin-right: 0.25em;
    }
}

.side {
    position: relative;
    flex: none;
}

.side-cell {
    box-sizing: border-box;
    width: var(--cell);
    aspect-ratio: 1;
    padding: calc(var(--cell) * 0.12);
    border: 0.1px solid #000000;
}

.grid {
    flex: none;
    display: grid;
    grid-template-columns: repeat(v-bind(cols), minmax(0, 1fr));
    grid-template-rows: repeat(v-bind(rows), minmax(0, 1fr));
    box-sizing: border-box;
    width: calc(var(--cell) * v-bind(cols));
    aspect-ratio: v-bind(cols) / v-bind(rows);
    border-top: var(--line);
    border-left: var(--line);
}

.cell {
    position: relative;
    padding: 12%;
    border-right: var(--line);
    border-bottom: var(--line);
}

.cell.placeable {
    cursor: pointer;
}

.walker,
.debris {
    position: absolute;
    inset: 0;
    z-index: 2;
    box-sizing: border-box;
    padding: 12%;
    pointer-events: none;
}

.debris {
    z-index: 1;
}

.cell:focus {
    outline: none;
}
</style>
