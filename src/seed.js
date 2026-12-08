export function randomSeed() {
    const bytes = globalThis.crypto.getRandomValues(new Uint8Array(32));
    return `0x${[...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("")}`;
}

export const isSeed = (seed) => typeof seed === "string" && /^0x[0-9a-fA-F]{64}$/.test(seed);

const bytesOf = (seed) =>
    Array.from({ length: 32 }, (_, i) => parseInt(seed.slice(2 + 2 * i, 4 + 2 * i), 16));

export function stream(seed, domain) {
    const words = [0x9e3779b9, 0x243f6a88, 0xb7e15162, 0x85ebca6b];
    const input = [...bytesOf(seed), 0, ...new TextEncoder().encode(domain)];
    input.forEach((byte, i) => {
        words[i & 3] = Math.imul(words[i & 3] ^ byte, 0x01000193) >>> 0;
    });
    const state = { a: words[0], b: words[1], c: words[2], d: words[3] };
    for (let i = 0; i < 12; i++) {
        draw(state);
    }
    return state;
}

export function draw(stream) {
    const { a, b, c, d } = stream;
    let t = (a + b) >>> 0;
    stream.a = (b ^ (b >>> 9)) >>> 0;
    stream.b = (c + (c << 3)) >>> 0;
    const next = ((c << 21) | (c >>> 11)) >>> 0;
    stream.d = (d + 1) >>> 0;
    t = (t + stream.d) >>> 0;
    stream.c = (next + t) >>> 0;
    return t;
}

export const below = (stream, n) => Math.floor((draw(stream) * n) / 4294967296);
