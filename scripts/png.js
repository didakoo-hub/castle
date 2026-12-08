import { crc32, deflateSync } from "node:zlib";
import { PALETTE } from "../src/sprites/palette.js";

export const rgbOf = (sprite, key) => {
    const hex = sprite.colors?.[key] ?? PALETTE[key];
    return [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16));
};

export function spritePaths(sprite) {
    const paths = new Map();
    sprite.rows.forEach((row, y) => {
        for (const { 0: run, index: x } of row.matchAll(/([^.])\1*/g)) {
            const hex = `#${rgbOf(sprite, run[0])
                .map((value) => value.toString(16).padStart(2, "0"))
                .join("")}`;
            paths.set(hex, `${paths.get(hex) ?? ""}M${x} ${y}h${run.length}v1h-${run.length}z`);
        }
    });
    return [...paths].map(([hex, d]) => `<path fill="${hex}" d="${d}"/>`).join("");
}

function chunk(type, data) {
    const typeAndData = Buffer.concat([Buffer.from(type, "ascii"), data]);
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(typeAndData));
    return Buffer.concat([length, typeAndData, crc]);
}

export function encodePng(width, height, pixels) {
    const header = Buffer.alloc(13);
    header.writeUInt32BE(width, 0);
    header.writeUInt32BE(height, 4);
    header.set([8, 6, 0, 0, 0], 8);
    return Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        chunk("IHDR", header),
        chunk("IDAT", deflateSync(pixels)),
        chunk("IEND", Buffer.alloc(0)),
    ]);
}
