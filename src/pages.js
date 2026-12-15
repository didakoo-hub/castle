import {
    ELEMENTS,
    GAME_5X6,
    GAME_6X7,
    MONSTER,
    SMALL_BUSH,
    SMALL_CASTLE,
    TEMPLE,
    TREE,
} from "./engine.js";
import { CREATURES } from "./sprites/creatures.js";
import { KINGDOM } from "./sprites/kingdom.js";
import { PALETTE } from "./sprites/palette.js";
import { VILLAGE } from "./sprites/village.js";

const DETAIL_KEYS = new Set(["y", "d", "n"]);

const monochrome = (sprite, color) => {
    const recolor = (rows) =>
        rows.map((row) => row.replace(/[^.]/g, (pixel) => (DETAIL_KEYS.has(pixel) ? "K" : "#")));
    return {
        ...sprite,
        id: `${sprite.id}-mono`,
        rows: recolor(sprite.rows),
        frames: sprite.frames?.map(recolor),
        colors: { "#": color },
    };
};

const silhouettes = (sprites, colors) => sprites.map((sprite, i) => monochrome(sprite, colors[i]));

const VILLAGE_COLORS = [
    "#00c800",
    PALETTE.G,
    PALETTE.g,
    "#ff5a5a",
    "#2979ff",
    PALETTE.y,
    "#ff8000",
    "#e60000",
];
const CREATURE_COLORS = [
    "#a64dff",
    "#a64dff",
    "#a64dff",
];
const KINGDOM_COLORS = [
    "#d8b0ff",
    "#ffd700",
    "#e000ff",
    "#5a00e0",
    "#ffd0a0",
];

const SIDE_MONO = silhouettes(VILLAGE.side, VILLAGE_COLORS);
const onCanvas = (sprite, size) => {
    const width = sprite.rows[0].length;
    const height = sprite.rows.length;
    if (width > size || height > size) return { ...sprite, box: size };
    const left = Math.floor((size - width) / 2);
    const top = size - height;
    const widen = (row) => ".".repeat(left) + row + ".".repeat(size - width - left);
    return {
        ...sprite,
        rows: [...Array(top).fill(".".repeat(size)), ...sprite.rows.map(widen)],
        frames: sprite.frames?.map((frame) => frame.map(widen)),
        frameTop: sprite.frames ? (sprite.frameTop ?? 0) + top : undefined,
    };
};
const CREATURE_CANVAS = 20;
const CREATURES_MONO = silhouettes(CREATURES, CREATURE_COLORS).map((sprite) =>
    onCanvas(sprite, CREATURE_CANVAS),
);

const SOURCES = [...VILLAGE.side, ...KINGDOM, ...CREATURES];
const SILHOUETTES = [...SIDE_MONO, ...silhouettes(KINGDOM, KINGDOM_COLORS), ...CREATURES_MONO];
const silhouetteOf = (id) => SILHOUETTES[SOURCES.findIndex((sprite) => sprite.id === id)];

const MARK_CANVAS = 64;
const MARK_SIDE = 6;
const OUTLINE_SIDE = 22;
const OUTLINE_WIDTH = 2;
const CURSOR_WIDTH = 1;
const centeredRun = (x, length) => {
    const start = (MARK_CANVAS - length) / 2;
    return x >= start && x < start + length;
};
const markRows = (width = 0) =>
    Array.from({ length: MARK_CANVAS }, (_, y) =>
        Array.from({ length: MARK_CANVAS }, (_, x) => {
            const dot = centeredRun(x, MARK_SIDE) && centeredRun(y, MARK_SIDE);
            const inner = OUTLINE_SIDE - 2 * width;
            const outline =
                width > 0 &&
                centeredRun(x, OUTLINE_SIDE) &&
                centeredRun(y, OUTLINE_SIDE) &&
                !(centeredRun(x, inner) && centeredRun(y, inner));
            return dot || outline ? "W" : ".";
        }).join(""),
    );
const EMPTY_MARK = {
    id: "empty-mark",
    name: "Empty cell",
    empty: true,
    rows: markRows(),
    hovered: { id: "empty-mark-hovered", name: "Empty cell under the mouse", rows: markRows(OUTLINE_WIDTH) },
    cursor: { id: "empty-mark-cursor", name: "Empty cell under the cursor", rows: markRows(CURSOR_WIDTH) },
};

const centered = (sprite) => {
    const { rows } = sprite;
    const height = rows.length;
    const width = rows[0].length;
    const filledRows = rows.flatMap((row, y) => (/[^.]/.test(row) ? [y] : []));
    const filledCols = [...Array(width).keys()].filter((x) => rows.some((row) => row[x] !== "."));
    const top = filledRows[0];
    const left = filledCols[0];
    const dy = Math.ceil((height - (filledRows.at(-1) - top + 1)) / 2) - top;
    const dx = Math.floor((width - (filledCols.at(-1) - left + 1)) / 2) - left;
    const shiftRow = (row) =>
        dx > 0 ? ".".repeat(dx) + row.slice(0, width - dx) : row.slice(-dx) + ".".repeat(-dx);
    return {
        ...sprite,
        rows: rows.map((_, y) => rows[y - dy] ?? ".".repeat(width)).map(shiftRow),
        frames: sprite.frames?.map((frame) => frame.map(shiftRow)),
        frameTop: sprite.frames ? (sprite.frameTop ?? 0) + dy : undefined,
        ground: sprite.people ? (sprite.ground ?? height) + dy : sprite.ground,
    };
};

const withDoor = (sprite) => {
    const row = sprite.people ? sprite.rows[sprite.ground - 1] : "";
    return row.includes("K") ? { ...sprite, door: [row.indexOf("K"), row.lastIndexOf("K")] } : sprite;
};

export const ELEMENT_SPRITES = ELEMENTS.map((id) => id && withDoor(centered(silhouetteOf(id))));
export const MERGE_CHAIN = ELEMENT_SPRITES.slice(SMALL_BUSH, TEMPLE + 1);
export const MONSTER_CHAIN = ELEMENT_SPRITES.slice(MONSTER);
export const LOGO = ELEMENT_SPRITES[SMALL_CASTLE];
export const TITLE_SPRITES = [ELEMENT_SPRITES[TREE], LOGO, ELEMENT_SPRITES[TREE]];
export const MARKED = Array(GAME_6X7.cols * GAME_6X7.rows).fill(EMPTY_MARK);
const MARKED_SMALL = Array(GAME_5X6.cols * GAME_5X6.rows).fill(EMPTY_MARK);

export const PLAYABLE = {
    lineColor: "#000000",
    sideCell: true,
    elements: ELEMENT_SPRITES,
};

export const PAGES = [
    { path: "/", start: true },
    {
        path: "/6x7",
        sprites: MARKED,
        ...PLAYABLE,
        ...GAME_6X7,
        saveKey: "castle.game-6x7",
    },
    {
        path: "/5x6",
        sprites: MARKED_SMALL,
        ...PLAYABLE,
        ...GAME_5X6,
        saveKey: "castle.game-5x6",
    },
];
