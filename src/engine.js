import { groupOf, neighborsOf } from "./grid.js";
import { below, stream } from "./seed.js";

export const ELEMENTS = [
    null,
    "bush-small",
    "bush-medium",
    "tree",
    "house-small",
    "house-medium",
    "tower",
    "castle-small",
    "castle-large",
    "palace",
    "golden-palace",
    "temple",
    "monster",
    "big-monster",
    "giant-monster",
    "dark-tower",
    "dark-citadel",
];
export const EMPTY = 0;
export const SMALL_BUSH = 1;
export const MEDIUM_BUSH = 2;
export const TREE = 3;
export const SMALL_HOUSE = 4;
export const MEDIUM_HOUSE = 5;
export const TOWER = 6;
export const SMALL_CASTLE = 7;
export const LARGE_CASTLE = 8;
export const PALACE = 9;
export const GOLDEN_PALACE = 10;
export const TEMPLE = 11;
export const MONSTER = 12;
export const BIG_MONSTER = 13;
export const GIANT_MONSTER = 14;
export const DARK_TOWER = 15;
export const DARK_CITADEL = 16;

export const POINTS = [
    0,
    ...Array.from({ length: TEMPLE }, (_, level) => 4 ** level),
    -10,
    -20,
    -30,
    5000,
    500000,
];

export const scoreOf = (grid) => grid.reduce((total, code) => total + POINTS[code], 0);

export const isMonster = (code) => code >= MONSTER && code <= GIANT_MONSTER;

export const isDark = (code) => code === DARK_TOWER || code === DARK_CITADEL;

export const MAX_TURNS = 2800;

export const isOver = (grid, turns) => turns >= MAX_TURNS || !grid.includes(EMPTY);

const mergedOf = (code) =>
    (code >= SMALL_BUSH && code < TEMPLE) || (code >= MONSTER && code < DARK_CITADEL)
        ? code + 1
        : EMPTY;

const mergeSize = (code) => (code === DARK_TOWER ? 4 : isMonster(code) ? 2 : 3);

const sweptBy = (made, code) =>
    made === DARK_CITADEL && (isMonster(code) || (code >= SMALL_BUSH && code <= SMALL_CASTLE));

const riseOf = (grid) =>
    Math.max(0, ...grid.filter((code) => code <= TEMPLE).map((code) => code - MEDIUM_HOUSE));

function itemOf({ code, rises }, grid) {
    if (isMonster(code)) {
        return code;
    }
    const lowest = grid.includes(DARK_CITADEL) ? TREE : SMALL_BUSH;
    return Math.max(lowest, rises ? code + riseOf(grid) : code);
}

const grownAlone = (code) => (code === MONSTER ? BIG_MONSTER : EMPTY);

function pairedOf(still, coming) {
    if (still === coming) {
        return mergedOf(still);
    }
    const pair = (one, other) =>
        (still === one && coming === other) || (still === other && coming === one);
    if (pair(BIG_MONSTER, MONSTER)) {
        return GIANT_MONSTER;
    }
    return pair(GIANT_MONSTER, MONSTER) ? DARK_TOWER : EMPTY;
}

const SETUP = [
    {
        min: 5,
        max: 5,
        pick: [
            { code: SMALL_BUSH, weight: 30 },
            { code: MEDIUM_BUSH, weight: 30 },
            { code: TREE, weight: 30 },
            { code: SMALL_HOUSE, weight: 10 },
        ],
    },
];
const PIECES = [
    { code: SMALL_BUSH, weight: 462, rises: true },
    { code: MEDIUM_BUSH, weight: 154, rises: true },
    { code: TREE, weight: 77, rises: true },
    { code: SMALL_BUSH, weight: 198 },
    { code: MEDIUM_BUSH, weight: 66 },
    { code: TREE, weight: 33 },
    { code: MONSTER, weight: 10 },
];
export const GAME_6X7 = { cols: 6, rows: 7, pieces: PIECES, setup: SETUP };
export const GAME_5X6 = { cols: 5, rows: 6, pieces: PIECES, setup: SETUP };

export function startGrid(game, seed) {
    const grid = Array(game.cols * game.rows).fill(EMPTY);
    const random = stream(seed, "setup");
    for (const { min, max, pick } of game.setup) {
        const count = min === max ? min : min + below(random, max - min + 1);
        const total = pick.reduce((sum, { weight }) => sum + weight, 0);
        for (let placed = 0; placed < count; placed++) {
            let rest = pick.length > 1 ? below(random, total) : 0;
            const { code } = pick.find(({ weight }) => (rest -= weight) < 0);
            const fits = (index) =>
                groupOf(grid, index, code, game.cols, game.rows).size < mergeSize(code);
            const spots = grid.flatMap((cell, index) =>
                cell === EMPTY && fits(index) ? [index] : [],
            );
            if (spots.length > 0) {
                grid[spots[below(random, spots.length)]] = code;
            }
        }
    }
    return grid;
}

export function pieceAt(game, seed, turn, grid) {
    const total = game.pieces.reduce((sum, { weight }) => sum + weight, 0);
    let rest = below(stream(seed, `piece${turn}`), total);
    const piece = game.pieces.find(({ weight }) => (rest -= weight) < 0);
    return itemOf(piece, grid);
}

function mergeAt(game, grid, index, swept = []) {
    let result = grid;
    for (let merged = mergedOf(result[index]); merged; merged = mergedOf(result[index])) {
        const code = result[index];
        if (isMonster(code)) {
            break;
        }
        const group = groupOf(result, index, code, game.cols, game.rows);
        if (group.size < mergeSize(code)) {
            break;
        }
        result = result.map((cell, i) => {
            if (i === index) {
                return merged;
            }
            const sweeping = sweptBy(merged, cell);
            if (!group.has(i) && sweeping) {
                swept.push({ index: i, code: cell });
            }
            return group.has(i) || sweeping ? EMPTY : cell;
        });
    }
    return result;
}

function wayTo(game, grid, from, to) {
    const worth = (i) => (i === to || isDark(grid[i]) ? 0 : Math.max(0, POINTS[grid[i]]));
    const best = new Map([[from, { previous: null, damage: 0 }]]);
    let edge = [from];
    while (!best.has(to)) {
        const next = new Map();
        for (const cell of edge) {
            for (const neighbor of neighborsOf(cell, game.cols, game.rows)) {
                if (best.has(neighbor)) {
                    continue;
                }
                const damage = best.get(cell).damage + worth(neighbor);
                if (!next.has(neighbor) || damage < next.get(neighbor).damage) {
                    next.set(neighbor, { previous: cell, damage });
                }
            }
        }
        next.forEach((way, cell) => best.set(cell, way));
        edge = [...next.keys()];
    }
    const cells = [];
    for (let cell = to; cell !== from; cell = best.get(cell).previous) {
        cells.unshift(cell);
    }
    return { cells, damage: best.get(to).damage };
}

const byWay = (a, b) => a.way.cells.length - b.way.cells.length || a.way.damage - b.way.damage;

const crossedBy = (grid, from, way) =>
    grid.map((code, i) => ((i === from || way.cells.includes(i)) && !isDark(code) ? EMPTY : code));

function gatherAt(game, grid, index, trips) {
    let result = grid;
    while (isMonster(result[index])) {
        const still = result[index];
        const [coming] = result
            .flatMap((code, from) =>
                from !== index && pairedOf(still, code) !== EMPTY
                    ? [{ from, identical: code === still, way: wayTo(game, result, from, index) }]
                    : [],
            )
            .sort((a, b) => b.identical - a.identical || byWay(a, b) || a.from - b.from);
        if (!coming) {
            break;
        }
        const { from, way } = coming;
        const code = result[from];
        const merged = pairedOf(still, code);
        const crossed = crossedBy(result, from, way);
        crossed[index] = merged;
        const swept = [];
        const after = mergeAt(game, crossed, index, swept);
        trips.push({ code, from, way: way.cells, before: result, after, swept });
        result = after;
    }
    return result;
}

function gatherAll(game, grid, trips) {
    let result = grid;
    for (let count = -1; count !== trips.length; ) {
        count = trips.length;
        const stills = result
            .flatMap((cell, index) => (isMonster(cell) ? [index] : []))
            .sort((a, b) => result[a] - result[b] || a - b);
        for (const index of stills) {
            result = gatherAt(game, result, index, trips);
            if (trips.length > count) {
                break;
            }
        }
    }
    return result;
}

function leaveFrom(game, grid, index, trips) {
    const [{ way }] = grid
        .flatMap((code, to) =>
            code === DARK_CITADEL ? [{ way: wayTo(game, grid, index, to) }] : [],
        )
        .sort(byWay);
    const after = crossedBy(grid, index, way);
    trips.push({ code: grid[index], from: index, way: way.cells, before: grid, after, swept: [] });
    return after;
}

export function playTurn(game, grid, index, piece) {
    const leaving = isMonster(piece) && grid.includes(DARK_CITADEL);
    const alone = !leaving && !grid.some(isMonster);
    const grownInto = alone ? grownAlone(piece) : EMPTY;
    const arrived = grownInto || piece;
    const placed = grid.map((cell, i) => (i === index ? arrived : cell));
    const swept = [];
    const trips = [];
    const merged = isMonster(arrived) ? placed : mergeAt(game, placed, index, swept);
    const settled = (leaving ? leaveFrom : gatherAt)(game, merged, index, trips);
    const final = gatherAll(game, settled, trips);
    const grown = grownInto ? { index, code: grownInto, from: piece } : null;
    return { placed: trips[0]?.before ?? final, swept, grown, trips, final };
}

export function replay(game, seed, moves, start = null) {
    if (moves.length > MAX_TURNS) {
        return null;
    }
    let grid = start ? start.grid : startGrid(game, seed);
    let piece = start ? start.piece : pieceAt(game, seed, 0, grid);
    for (const [turn, index] of moves.entries()) {
        if (!Number.isInteger(index) || grid[index] !== EMPTY || piece === EMPTY) {
            return null;
        }
        grid = playTurn(game, grid, index, piece).final;
        piece = pieceAt(game, seed, turn + 1, grid);
    }
    return { grid, piece };
}
