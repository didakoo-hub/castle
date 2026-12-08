export const COLS = 6;
export const ROWS = 7;

export const neighborsOf = (index, cols = COLS, rows = ROWS) =>
    [
        index - cols,
        index % cols > 0 ? index - 1 : -1,
        index % cols < cols - 1 ? index + 1 : -1,
        index + cols,
    ].filter((next) => next >= 0 && next < cols * rows);

export const groupOf = (cells, index, sprite, cols = COLS, rows = ROWS) => {
    const group = new Set([index]);
    const stack = [index];
    while (stack.length > 0) {
        for (const next of neighborsOf(stack.pop(), cols, rows)) {
            if (cells[next] === sprite && !group.has(next)) {
                group.add(next);
                stack.push(next);
            }
        }
    }
    return group;
};
