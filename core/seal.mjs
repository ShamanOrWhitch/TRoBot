import { spawn } from "node:child_process";
/* The key of the robot is locked by Windows itself (DPAPI): it opens only for this user on this computer, and without a password,
   so after the light has gone out the robot can go on. A copy of the file on another computer is of no use. The secret goes
   through the pipe and never stands in a command line. */
const run = (verb, text) => new Promise((ok, no) => {
  if (process.platform !== "win32") return no(Error("Замок ключа сделан только для Windows"));
  const code = `$ErrorActionPreference='Stop';Add-Type -AssemblyName System.Security;$i=[Console]::In.ReadLine();$e=[Text.Encoding]::UTF8.GetBytes('TroBot');[Console]::Out.Write([Convert]::ToBase64String([Security.Cryptography.ProtectedData]::${verb}([Convert]::FromBase64String($i),$e,'CurrentUser')))`;
  const p = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", code], { windowsHide: true, stdio: ["pipe", "pipe", "ignore"] }); let out = ""; const clock = setTimeout(() => p.kill(), 30000); p.stdout.on("data", (d) => { out += d; }); p.on("error", no); p.on("close", (n) => { clearTimeout(clock); n === 0 && out ? ok(out.trim()) : no(Error("Windows не открыла замок ключа")); }); p.stdin.end(text + "\n");
});
export const seal = async (bytes) => run("Protect", Buffer.from(bytes).toString("base64"));
export const unseal = async (text) => Buffer.from(await run("Unprotect", text), "base64");
