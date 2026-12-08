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

const mergedOf = (code) =>
    (code >= SMALL_BUSH && code < TEMPLE) || (code >= MONSTER && code < DARK_CITADEL)
        ? code + 1
        : EMPTY;

const mergeSize = (code) => (code === DARK_TOWER ? 4 : isMonster(code) ? 2 : 3);

const sweptBy = (made, code) =>
    made === DARK_CITADEL && (isMonster(code) || (code >= SMALL_BUSH && code <= SMALL_CASTLE));

const bans = (code, piece) =>
    code === DARK_CITADEL && (piece === MONSTER || piece === SMALL_BUSH || piece === MEDIUM_BUSH);

const grownAlone = (code) => (code === MONSTER ? BIG_MONSTER : EMPTY);

const BREAKS_UP_TO = {
    [MONSTER]: SMALL_HOUSE,
    [BIG_MONSTER]: MEDIUM_HOUSE,
    [GIANT_MONSTER]: TOWER,
};

const sturdyFor = (monster, code) =>
    (code > BREAKS_UP_TO[monster] && code <= TEMPLE) || code >= DARK_TOWER;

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
const piecesWithMonster = (monster) => [
    { code: SMALL_BUSH, weight: 670 - monster },
    { code: MEDIUM_BUSH, weight: 220 },
    { code: TREE, weight: 110 },
    { code: MONSTER, weight: monster },
];
export const GAME_6X7 = { cols: 6, rows: 7, pieces: piecesWithMonster(30), setup: SETUP };
export const GAME_5X6 = { cols: 5, rows: 6, pieces: piecesWithMonster(3), setup: SETUP };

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
    const offered = game.pieces.filter(({ code }) => !grid.some((cell) => bans(cell, code)));
    const total = offered.reduce((sum, { weight }) => sum + weight, 0);
    if (total === 0) {
        return EMPTY;
    }
    let rest = below(stream(seed, `piece${turn}`), total);
    return offered.find(({ weight }) => (rest -= weight) < 0).code;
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
    const monster = grid[from];
    const blocked = (i) => i !== to && (sturdyFor(monster, grid[i]) || isMonster(grid[i]));
    const worth = (i) => (i === to ? 0 : POINTS[grid[i]]);
    const best = new Map([[from, { previous: null, damage: 0 }]]);
    let edge = [from];
    while (edge.length > 0 && !best.has(to)) {
        const next = new Map();
        for (const cell of edge) {
            for (const neighbor of neighborsOf(cell, game.cols, game.rows)) {
                if (best.has(neighbor) || blocked(neighbor)) {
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
    if (!best.has(to)) {
        return null;
    }
    const cells = [];
    for (let cell = to; cell !== from; cell = best.get(cell).previous) {
        cells.unshift(cell);
    }
    return { cells, damage: best.get(to).damage };
}

function zoneOf(game, grid, index) {
    const monster = grid[index];
    const zone = new Set([index]);
    const stack = [index];
    while (stack.length > 0) {
        for (const next of neighborsOf(stack.pop(), game.cols, game.rows)) {
            if (!zone.has(next) && !sturdyFor(monster, grid[next])) {
                zone.add(next);
                stack.push(next);
            }
        }
    }
    return zone;
}

function walledOff(game, grid, index, drawn) {
    const distance = (from) =>
        Math.abs(Math.floor(from / game.cols) - Math.floor(index / game.cols)) +
        Math.abs((from % game.cols) - (index % game.cols));
    const walled = drawn
        .filter(({ from }) => !zoneOf(game, grid, from).has(index))
        .sort(
            (a, b) =>
                b.identical - a.identical || distance(a.from) - distance(b.from) || a.from - b.from,
        )[0];
    if (!walled) {
        return null;
    }
    return zoneOf(game, grid, index).size < zoneOf(game, grid, walled.from).size
        ? index
        : walled.from;
}

function gatherAt(game, grid, index, trips) {
    let result = grid;
    while (isMonster(result[index])) {
        const still = result[index];
        const drawn = result.flatMap((cell, from) =>
            from !== index && pairedOf(still, cell) !== EMPTY
                ? [{ from, identical: cell === still }]
                : [],
        );
        const coming = drawn
            .flatMap((monster) => {
                const way = wayTo(game, result, monster.from, index);
                return way ? [{ ...monster, way }] : [];
            })
            .sort(
                (a, b) =>
                    b.identical - a.identical ||
                    a.way.cells.length - b.way.cells.length ||
                    a.way.damage - b.way.damage ||
                    a.from - b.from,
            )[0];
        if (!coming) {
            const walled = walledOff(game, result, index, drawn);
            if (walled === null) {
                break;
            }
            const code = result[walled];
            const after = result.map((cell, i) => (i === walled ? EMPTY : cell));
            const swept = [{ index: walled, code }];
            trips.push({ code, from: walled, way: [], before: result, after, swept });
            result = after;
            continue;
        }
        const { from, way } = coming;
        const code = result[from];
        const merged = pairedOf(still, code);
        const left = (i) => i === from || way.cells.includes(i);
        const swept = [];
        const after = mergeAt(
            game,
            result.map((cell, i) => (i === index ? merged : left(i) ? EMPTY : cell)),
            index,
            swept,
        );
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

export function playTurn(game, grid, index, piece) {
    const alone = !grid.some(isMonster);
    const grownInto = alone ? grownAlone(piece) : EMPTY;
    const arrived = grownInto || piece;
    const placed = grid.map((cell, i) => (i === index ? arrived : cell));
    const swept = [];
    const trips = [];
    const merged = isMonster(arrived) ? placed : mergeAt(game, placed, index, swept);
    const final = gatherAll(game, gatherAt(game, merged, index, trips), trips);
    const grown = grownInto ? { index, code: grownInto, from: piece } : null;
    return { placed: trips[0]?.before ?? final, swept, grown, trips, final };
}

export function replay(game, seed, moves, start = null) {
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
