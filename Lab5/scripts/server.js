import express from "express";
import fs from "node:fs";
import ganache from "ganache";
import { ethers } from "ethers";
import { randomInt } from "node:crypto";

const app = express();
const PORT = 8080;

app.use(express.json());
app.use(express.static("frontend"));

const rpc = ganache.provider({
    chain: {
        chainId: 31337,
        hardfork: "shanghai"
    },
    wallet: {
        totalAccounts: 101,
        defaultBalance: 1000
    },
    logging: {
        quiet: true
    }
});

const provider = new ethers.BrowserProvider(
    rpc, undefined, { cacheTimeout: -1 }
);

provider.pollingInterval = 100;

const owner = await provider.getSigner(0);

const players = [];

for (let i = 1; i <= 100; i++) {
    players.push(await provider.getSigner(i));
}

const artifact = JSON.parse(
    fs.readFileSync("artifacts/Casino.json", "utf8")
);

const factory = new ethers.ContractFactory(
    artifact.abi,
    artifact.bytecode,
    owner
);

const casino = await factory.deploy(
    ethers.parseEther("0.1")
);

await casino.waitForDeployment();

let queue = Promise.resolve();

function serialize(task) {
    const result = queue.then(task);
    queue = result.catch(() => {});
    return result;
}

async function getState() {
    return {
        round: Number(await casino.round()),
        numberOfBets: Number(await casino.numberOfBets()),
        maxAmountOfBets: Number(await casino.maxAmountOfBets()),
        minimumBet: ethers.formatEther(
            await casino.minimumBet()
        ),
        totalBet: ethers.formatEther(
            await casino.totalBet()
        ),
        numberWinner: Number(await casino.numberWinner()),
        contractAddress: await casino.getAddress(),
        chainId: 31337
    };
}

app.get("/api/state", async (req, res) => {
    try {
        res.json(await serialize(getState));
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

app.get("/api/players", async (req, res) => {
    try {
        const accounts = await serialize(async () => {
            const result = [];

            for (let i = 0; i < players.length; i++) {
                const address = await players[i].getAddress();

                result.push({
                    id: i + 1,
                    address,
                    participated:
                        await casino.checkPlayerExists(address),
                    reward: ethers.formatEther(
                        await casino.pendingRewards(address)
                    )
                });
            }

            return result;
        });

        res.json(accounts);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

app.post("/api/bet", async (req, res) => {
    if (!req.is("application/json")) {
        return res.status(415).json({
            error: "JSON required"
        });
    }

    try {
        const result = await serialize(async () => {
            const playerId = Number(req.body.player);
            const number = Number(req.body.number);

            if (!Number.isInteger(playerId) ||
                playerId < 1 || playerId > 100) {
                throw new Error("Invalid player");
            }

            if (!Number.isInteger(number) ||
                number < 1 || number > 10) {
                throw new Error("Invalid number");
            }

            const tx = await casino
                .connect(players[playerId - 1])
                .bet(number, {
                    value: ethers.parseEther("0.1")
                });

            await tx.wait();

            let settlementHash = null;

            if (await casino.numberOfBets() === 100n) {
                const settlement = await casino.settleRound(
                    randomInt(1, 11),
                    { gasLimit: 8000000 }
                );

                await settlement.wait();
                settlementHash = settlement.hash;
            }

            return {
                success: true,
                transactionHash: tx.hash,
                settlementHash,
                state: await getState()
            };
        });

        res.json(result);
    } catch (error) {
        res.status(400).json({
            error: error.shortMessage || error.message
        });
    }
});

app.post("/api/claim", async (req, res) => {
    if (!req.is("application/json")) {
        return res.status(415).json({
            error: "JSON required"
        });
    }

    try {
        const result = await serialize(async () => {
            const playerId = Number(req.body.player);

            if (!Number.isInteger(playerId) ||
                playerId < 1 || playerId > 100) {
                throw new Error("Invalid player");
            }

            const tx = await casino
                .connect(players[playerId - 1])
                .claimReward();

            await tx.wait();

            return {
                success: true,
                transactionHash: tx.hash
            };
        });

        res.json(result);
    } catch (error) {
        res.status(400).json({
            error: error.shortMessage || error.message
        });
    }
});

app.listen(PORT, "127.0.0.1", async () => {
    console.log("Casino DApp server started");
    console.log("URL: http://127.0.0.1:" + PORT);
    console.log("Chain ID: 31337");
    console.log("Contract:", await casino.getAddress());
    console.log("Demo accounts: 100");
    console.log("Private blockchain - TEST ETH ONLY");
});
