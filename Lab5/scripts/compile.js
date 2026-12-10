import fs from "node:fs";
import solc from "solc";

const source = fs.readFileSync(
    "contracts/Casino.sol",
    "utf8"
);

const input = {
    language: "Solidity",
    sources: {
        "Casino.sol": {
            content: source
        }
    },
    settings: {
        optimizer: {
            enabled: true,
            runs: 200
        },
        evmVersion: "shanghai",
        outputSelection: {
            "*": {
                "*": ["abi", "evm.bytecode.object"]
            }
        }
    }
};

const output = JSON.parse(
    solc.compile(JSON.stringify(input))
);

for (const issue of output.errors ?? []) {
    console.log(issue.formattedMessage);
}

if (output.errors?.some(e => e.severity === "error")) {
    process.exit(1);
}

const contract = output.contracts["Casino.sol"]["Casino"];

fs.mkdirSync("artifacts", { recursive: true });

fs.writeFileSync(
    "artifacts/Casino.json",
    JSON.stringify({
        abi: contract.abi,
        bytecode: "0x" + contract.evm.bytecode.object
    }, null, 2)
);

console.log("Compiler:", solc.version());
console.log("Casino contract compiled successfully.");
console.log("ABI and bytecode saved to artifacts/Casino.json");
