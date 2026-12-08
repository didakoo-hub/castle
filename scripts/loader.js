import { readFileSync } from "node:fs";
import { TREE } from "../src/engine.js";
import { ELEMENT_SPRITES } from "../src/pages.js";
import { spritePaths } from "./png.js";

const SPRITE = ELEMENT_SPRITES[TREE];
const SIDE = SPRITE.rows.length;

export const loaderStyle = () => readFileSync(new URL("../src/loader.css", import.meta.url), "utf8");

export const loaderHtml = () =>
    `<div class="loader" role="status">` +
    `<svg viewBox="0 0 ${SIDE} ${SIDE}" shape-rendering="crispEdges" aria-hidden="true">${spritePaths(SPRITE)}</svg>` +
    `<p>Loading <span class="dots" aria-hidden="true">` +
    `<span class="point">.</span><span class="point">.</span><span class="point">.</span></span></p>` +
    `</div>`;
