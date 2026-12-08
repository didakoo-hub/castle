const WAVE = [
    [[1, 0], [2, 0]],
    [[1, 0], [2, -1]],
    [[1, -1], [2, -1]],
    [[1, -1], [2, 0]],
];
const WAVES = {
    1: [[[1, 0]], ...WAVE.slice(1)],
    2: WAVE,
};
const FRAME_COUNT = 4;
const CYCLE_MS = 2000;

export function withWavingFlags(sprite) {
    const width = sprite.rows[0].length;
    const grid = [Array(width).fill("."), ...sprite.rows.map((row) => [...row])];
    const flags = [];
    grid.forEach((row, y) =>
        row.forEach((key, x) => {
            if (key !== "T" || row[x + 1] !== "f") return;
            let length = 0;
            while (row[x + 1 + length] === "f") row[x + 1 + length++] = ".";
            flags.push({ x, y, wave: WAVES[Math.min(length, 2)] });
        }),
    );
    if (flags.length === 0) return sprite;

    const free = (x, y) => grid[y]?.[x] === ".";
    const frames = Array.from({ length: FRAME_COUNT }, (_, frame) => {
        const rows = grid.map((row) => [...row]);
        flags.forEach((flag, i) => {
            for (const [dx, dy] of flag.wave[(frame + 2 * i) % FRAME_COUNT]) {
                if (free(flag.x + dx, flag.y + dy)) rows[flag.y + dy][flag.x + dx] = "f";
            }
        });
        return rows.map((row) => row.join(""));
    });
    return { ...sprite, frames, frameTop: -1, frameMs: CYCLE_MS / FRAME_COUNT };
}
