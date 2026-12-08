import { existsSync } from "node:fs";
import { defineConfig, loadEnv } from "vite";
import vue from "@vitejs/plugin-vue";
import { metaCsp } from "./scripts/csp.js";
import { loaderHtml, loaderStyle } from "./scripts/loader.js";

const CHARSET = '<meta charset="UTF-8">';
const APP = '<div id="app"></div>';
const HEAD_END = "</head>";
const INLINE = /\.(svg|woff2)$/;
const DEV_PAGES = "virtual:dev-pages";
const DEV_PAGES_ID = `\0${DEV_PAGES}`;
const DEV_PAGES_FILE = "src/dev/pages.js";

export default defineConfig(({ command, mode }) => {
    const { VITE_RPC_URL } = loadEnv(mode, process.cwd(), "VITE_");
    return {
        base: "./",
        build: { assetsInlineLimit: (file) => INLINE.test(file) || undefined },
        plugins: [
            vue(),
            {
                name: "loader",
                transformIndexHtml(html) {
                    if (!html.includes(APP) || !html.includes(HEAD_END)) {
                        throw new Error(`index.html has no ${APP} or ${HEAD_END} to put the loader in`);
                    }
                    return html
                        .replace(HEAD_END, `    <style>\n${loaderStyle()}        </style>\n    ${HEAD_END}`)
                        .replace(APP, `<div id="app">${loaderHtml()}</div>`);
                },
            },
            {
                name: "dev-pages",
                resolveId(id) {
                    return id === DEV_PAGES ? DEV_PAGES_ID : null;
                },
                load(id) {
                    if (id !== DEV_PAGES_ID) {
                        return null;
                    }
                    return command === "serve" && existsSync(DEV_PAGES_FILE)
                        ? `export { DEV_PAGES } from "/${DEV_PAGES_FILE}";`
                        : "export const DEV_PAGES = [];";
                },
            },
            {
                name: "game-page",
                apply: "serve",
                configureServer(server) {
                    server.middlewares.use((request, response, next) => {
                        request.url = request.url.replace(/^\/game\/(?=\?|$)/, "/game/index.html");
                        next();
                    });
                },
            },
            {
                name: "csp",
                apply: "build",
                transformIndexHtml(html) {
                    if (!html.includes(CHARSET)) {
                        throw new Error(`index.html has no ${CHARSET} to put the policy after`);
                    }
                    return html.replace(CHARSET, `${CHARSET}\n        ${metaCsp(VITE_RPC_URL)}`);
                },
            },
        ],
    };
});
