import { GAME_ADDRESS, MINT_POL, RPC_URLS } from "./chain.js";

const env = import.meta.env ?? {};
const urls = env.VITE_RPC_URL ? [env.VITE_RPC_URL] : RPC_URLS;
const address = env.VITE_GAME_ADDRESS || GAME_ADDRESS;

export const onChain = /^0x[0-9a-fA-F]{40}$/.test(address ?? "");

const HISTORY_BLOCKS = 8191n;
const SAMPLE_BLOCKS = 10_000n;
const BLOCK_MS = 1500;
const RPC_MS = 4000;
const RECEIPT_MS = 180_000;
const RECEIPT_POLL_MS = 1500;

export const MINT_FEE = BigInt(MINT_POL) * 10n ** 18n;
const MAX_GAS = 2n ** 25n;

const GAME_ABI = [
    "function DAY_BLOCKS() view returns (uint256)",
    "function latestDay() view returns (uint256)",
    "function previousDay() view returns (uint256)",
    "function seedOf(uint256 day) view returns (bytes32)",
    "function mintedBy(address minter, uint256 cols, uint256 day, bytes moves) view returns (bool)",
    "function mint(uint256 cols, uint256 day, bytes moves) payable returns (uint256 tokenId)",
    "event Minted(uint256 indexed tokenId, address indexed minter, uint256 indexed day)",
    "error MintClosed()",
    "error WrongFee()",
    "error SeedClosed()",
    "error NotOver()",
    "error FeeNotSent()",
    "error AlreadyMinted()",
    "error BadSize()",
    "error IllegalMove(uint256 turn)",
];

let connecting = null;
function connect() {
    connecting ??= import("./viem.js").then(
        (viem) => ({
            viem,
            abi: viem.parseAbi(GAME_ABI),
            client: viem.createClient({
                transport: viem.fallback(
                    urls.map((url) => viem.http(url, { timeout: RPC_MS })),
                    { retryCount: 0 },
                ),
            }),
        }),
        (error) => {
            connecting = null;
            throw error;
        },
    );
    return connecting;
}

async function read(functionName, args = []) {
    const { viem, abi, client } = await connect();
    return viem.readContract(client, { address, abi, functionName, args });
}

async function blockAt(blockNumber) {
    const { viem, client } = await connect();
    return viem.getBlock(client, blockNumber === undefined ? {} : { blockNumber });
}

let dayBlocks = null;
let sample = null;
const seeds = new Map();

export async function seedOfDay(day) {
    if (!seeds.has(day)) {
        const seed = await read("seedOf", [BigInt(day)]);
        if (BigInt(seed) === 0n) {
            return null;
        }
        seeds.set(day, seed);
    }
    return seeds.get(day);
}

export async function readDays() {
    const [blocks, latest, previous, head] = await Promise.all([
        dayBlocks ?? read("DAY_BLOCKS"),
        read("latestDay"),
        read("previousDay"),
        blockAt(),
    ]);
    dayBlocks = blocks;
    if (!sample || sample.number > head.number) {
        const number = head.number > SAMPLE_BLOCKS ? head.number - SAMPLE_BLOCKS : 0n;
        sample = await blockAt(number);
    }
    const span = Number(head.number - sample.number);
    const measured = (Number(head.timestamp - sample.timestamp) * 1000) / span;
    return {
        latest: Number(latest),
        previous: Number(previous),
        head: head.number,
        dayBlocks: blocks,
        blockMs: span > 0 && measured > 0 ? measured : BLOCK_MS,
        readAt: Date.now(),
    };
}

export async function latestSeed() {
    const days = await readDays();
    const seed = days.latest > 0 ? await seedOfDay(days.latest) : null;
    return seed && { day: days.latest, seed, days };
}

export function blocksLeft(day, { latest, previous, head, dayBlocks }) {
    if (day <= 0 || (day !== latest && day !== previous)) {
        return null;
    }
    const current = head / dayBlocks;
    const pending = current > BigInt(latest) && head - current * dayBlocks < HISTORY_BLOCKS;
    const next = pending ? current : current + 1n;
    const closing = (day === latest ? next + 1n : next) * dayBlocks;
    return closing > head ? closing - head : 0n;
}

export const endOf = (left, days) => days.readAt + Number(left) * days.blockMs;

export function quietly(promise, ms = RPC_MS * 2) {
    let timer;
    const late = new Promise((resolve) => (timer = setTimeout(resolve, ms)));
    return Promise.race([promise.catch(() => undefined), late]).finally(() => clearTimeout(timer));
}

async function mintArgs(cols, day, moves) {
    const { viem } = await connect();
    return [BigInt(cols), BigInt(day), viem.toHex(Uint8Array.from(moves))];
}

export async function mintedBy(account, cols, day, moves) {
    return read("mintedBy", [account, ...(await mintArgs(cols, day, moves))]);
}

export async function prepareMint(account, cols, day, moves) {
    const { viem, abi, client } = await connect();
    const args = await mintArgs(cols, day, moves);
    try {
        await viem.simulateContract(client, {
            address,
            abi,
            functionName: "mint",
            args,
            account,
            value: MINT_FEE,
        });
    } catch (error) {
        const reverted =
            error instanceof viem.BaseError &&
            error.walk((cause) => cause instanceof viem.ContractFunctionRevertedError);
        if (!reverted) {
            throw error;
        }
        return { refused: reverted.data?.errorName ?? "Reverted" };
    }
    const data = viem.encodeFunctionData({ abi, functionName: "mint", args });
    const transaction = { to: address, data, value: viem.toHex(MINT_FEE) };
    const params = [{ from: account, ...transaction }];
    const needed = BigInt(await client.request({ method: "eth_estimateGas", params }));
    const padded = (needed * 11n) / 10n;
    return { transaction: { ...transaction, gas: viem.toHex(padded < MAX_GAS ? padded : MAX_GAS) } };
}

export async function mintedToken(hash) {
    const { viem, abi, client } = await connect();
    const receipt = await viem.waitForTransactionReceipt(client, {
        hash,
        timeout: RECEIPT_MS,
        pollingInterval: RECEIPT_POLL_MS,
    });
    if (receipt.status !== "success") {
        return null;
    }
    const [minted] = viem.parseEventLogs({ abi, logs: receipt.logs, eventName: "Minted" });
    return { tokenId: minted?.args.tokenId ?? null };
}
