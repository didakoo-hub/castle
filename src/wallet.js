import { CHAIN_ID, RPC_URLS } from "./chain.js";

const METAMASK = new Set(["io.metamask", "io.metamask.mobile"]);
const ANNOUNCE_MS = 500;
const CHAIN_HEX = `0x${CHAIN_ID.toString(16)}`;
const UNKNOWN_CHAIN = 4902;

export const REFUSED = 4001;

let metamask = null;
let detach = null;
const listeners = new Set();

function onAnnounce(event) {
    const { info, provider } = event.detail ?? {};
    const usable = METAMASK.has(info?.rdns) && typeof provider?.request === "function";
    if (!usable || provider === metamask) {
        return;
    }
    detach?.();
    metamask = provider;
    const changed = (accounts) => {
        const account = Array.isArray(accounts) ? (accounts[0] ?? null) : null;
        listeners.forEach((listener) => listener(account));
    };
    provider.on?.("accountsChanged", changed);
    detach = () => provider.removeListener?.("accountsChanged", changed);
}

window.addEventListener("eip6963:announceProvider", onAnnounce);
window.dispatchEvent(new Event("eip6963:requestProvider"));

export function findMetaMask() {
    if (metamask) {
        return Promise.resolve(metamask);
    }
    return new Promise((resolve) => {
        const done = () => {
            clearTimeout(timer);
            window.removeEventListener("eip6963:announceProvider", found);
            resolve(metamask);
        };
        const found = () => metamask && done();
        const timer = setTimeout(done, ANNOUNCE_MS);
        window.addEventListener("eip6963:announceProvider", found);
        window.dispatchEvent(new Event("eip6963:requestProvider"));
    });
}

export function onAccountChanged(listener) {
    listeners.add(listener);
    return () => listeners.delete(listener);
}

export async function connectedAccount() {
    const provider = await findMetaMask();
    if (!provider) {
        return null;
    }
    try {
        const accounts = await provider.request({ method: "eth_accounts" });
        return Array.isArray(accounts) ? (accounts[0] ?? null) : null;
    } catch {
        return null;
    }
}

export async function requestAccount() {
    const accounts = await metamask.request({ method: "eth_requestAccounts" });
    const account = Array.isArray(accounts) ? accounts[0] : null;
    if (!account) {
        throw Object.assign(new Error("No account"), { code: REFUSED });
    }
    return account;
}

const onPolygon = async () =>
    Number(await metamask.request({ method: "eth_chainId" })) === CHAIN_ID;

const unknownChain = (error) =>
    error?.code === UNKNOWN_CHAIN || error?.data?.originalError?.code === UNKNOWN_CHAIN;

export async function toPolygon() {
    if (await onPolygon()) {
        return;
    }
    const chainId = CHAIN_HEX;
    try {
        await metamask.request({ method: "wallet_switchEthereumChain", params: [{ chainId }] });
    } catch (error) {
        if (!unknownChain(error)) {
            throw error;
        }
        await metamask.request({
            method: "wallet_addEthereumChain",
            params: [
                {
                    chainId,
                    chainName: "Polygon",
                    nativeCurrency: { name: "POL", symbol: "POL", decimals: 18 },
                    rpcUrls: [...RPC_URLS],
                    blockExplorerUrls: ["https://polygonscan.com"],
                },
            ],
        });
    }
    if (!(await onPolygon())) {
        throw new Error("Not on Polygon");
    }
}

export function sendTransaction(from, transaction) {
    return metamask.request({
        method: "eth_sendTransaction",
        params: [{ from, chainId: CHAIN_HEX, ...transaction }],
    });
}
