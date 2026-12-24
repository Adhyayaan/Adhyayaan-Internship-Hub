// buf breaking against main. Contracts that do not exist on main yet have nothing to break.
import { execFileSync } from "node:child_process";
const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { stdio: "inherit", ...opts });
const against = process.env.BUF_AGAINST ?? "main";
let onMain = false;
try { execFileSync("git", ["cat-file", "-e", `${against}:lib/contracts/buf.yaml`], { stdio: "ignore" }); onMain = true; } catch {}
if (!onMain) { console.log(`No contracts on ${against} yet: nothing to compare.`); process.exit(0); }
run("buf", ["breaking", "--against", `../../.git#ref=${against},subdir=lib/contracts`]);
