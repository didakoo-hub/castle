import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { RPC_URLS } from "../src/chain.js";

export function cspContent(rpcUrl) {
    const origins = [...new Set((rpcUrl ? [rpcUrl] : RPC_URLS).map((url) => new URL(url).origin))];
    return [
        "default-src 'self'",
        "script-src 'self'",
        "style-src 'self' 'unsafe-inline'",
        "img-src 'self' data:",
        "font-src 'self' data:",
        `connect-src 'self' ${origins.join(" ")}`,
        "object-src 'none'",
        "base-uri 'none'",
        "form-action 'none'",
    ].join("; ");
}

export const metaCsp = (rpcUrl) => `<meta http-equiv="Content-Security-Policy" content="${cspContent(rpcUrl)}">`;

if (process.argv[1] === fileURLToPath(import.meta.url)) {
    const at = process.argv.indexOf("--check");
    if (at < 0) {
        console.log(cspContent(process.env.VITE_RPC_URL));
    } else {
        const page = readFileSync(process.argv[at + 1] ?? "dist/index.html", "utf8");
        const ok = page.includes(metaCsp(process.env.VITE_RPC_URL));
        console.log(ok ? "The page carries the policy" : "The page lacks the policy, or carries another");
        process.exit(ok ? 0 : 1);
    }
}
