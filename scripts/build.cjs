"use strict";
const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");
const crypto = require("node:crypto");
const { execFileSync } = require("node:child_process");
const root = path.resolve(__dirname, "..");
const { version } = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const manifest = JSON.parse(fs.readFileSync(path.join(root, "extension", "manifest.json"), "utf8"));
if (manifest.version !== version) {
  throw new Error(`extension/manifest.json version ${manifest.version} does not match package.json version ${version}`);
}
const files = ["manifest.json", "popup.html", "popup.css", "popup.js", "dictionary.js", "translate.js", "autostart.js"];
const packaged = [...files, "LICENSE", "README.md"];
const out = path.join(root, "dist", "langfuse-zh-ui");
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
for (const file of packaged) fs.copyFileSync(path.join(root, file === "LICENSE" || file === "README.md" ? file : path.join("extension", file)), path.join(out, file));
const archive = path.join(root, "dist", `langfuse-zh-ui-${version}.zip`);
if (fs.existsSync(archive)) fs.unlinkSync(archive);

// The CI image ships Info-ZIP. Local Windows checkouts often do not, so fall
// back to a tiny dependency-free ZIP writer (deflate + central directory).
function writeZipFallback(targetArchive, dir, names) {
  const crcTable = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crcTable[n] = c;
  }
  const crc32 = (buf) => {
    let crc = -1;
    for (let i = 0; i < buf.length; i++) crc = (crc >>> 8) ^ crcTable[(crc ^ buf[i]) & 0xff];
    return (crc ^ -1) >>> 0;
  };
  const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16LE(n & 0xffff, 0); return b; };
  const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0, 0); return b; };
  const now = new Date();
  const dosTime = ((now.getHours() & 0x1f) << 11) | ((now.getMinutes() & 0x3f) << 5) | ((now.getSeconds() >> 1) & 0x1f);
  const dosDate = (((now.getFullYear() - 1980) & 0x7f) << 9) | (((now.getMonth() + 1) & 0xf) << 5) | (now.getDate() & 0x1f);
  const local = [];
  const central = [];
  let offset = 0;
  for (const name of names) {
    const data = fs.readFileSync(path.join(dir, name));
    const compressed = zlib.deflateRawSync(data, { level: 9 });
    const nameBuf = Buffer.from(name, "utf8");
    const crc = crc32(data);
    const localHeader = Buffer.concat([u32(0x04034b50), u16(20), u16(0), u16(8), u16(dosTime), u16(dosDate), u32(crc), u32(compressed.length), u32(data.length), u16(nameBuf.length), u16(0), nameBuf]);
    local.push(localHeader, compressed);
    central.push(Buffer.concat([u32(0x02014b50), u16(20), u16(20), u16(0), u16(8), u16(dosTime), u16(dosDate), u32(crc), u32(compressed.length), u32(data.length), u16(nameBuf.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(offset), nameBuf]));
    offset += localHeader.length + compressed.length;
  }
  const centralBuf = Buffer.concat(central);
  const eocd = Buffer.concat([u32(0x06054b50), u16(0), u16(0), u16(packaged.length), u16(packaged.length), u32(centralBuf.length), u32(offset), u16(0)]);
  fs.writeFileSync(targetArchive, Buffer.concat([...local, centralBuf, eocd]));
}

function writeZip(targetArchive, dir, names) {
  try {
    execFileSync("zip", ["-q", targetArchive, ...names], { cwd: dir });
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    writeZipFallback(targetArchive, dir, names);
  }
}

writeZip(archive, out, packaged);

// AI 分发包：包含同一份扩展文件，以及给 AI 助手看的安装说明和文件校验清单。
const aiInstallDoc = path.join(root, "AI_INSTALL.md");
if (!fs.existsSync(aiInstallDoc)) throw new Error("AI_INSTALL.md is required for the AI bundle");
const aiOut = path.join(root, "dist", `langfuse-zh-ui-${version}-ai`);
const aiArchive = path.join(root, "dist", `langfuse-zh-ui-${version}-ai.zip`);
fs.rmSync(aiOut, { recursive: true, force: true });
fs.mkdirSync(aiOut, { recursive: true });
for (const name of packaged) fs.copyFileSync(path.join(out, name), path.join(aiOut, name));
fs.copyFileSync(aiInstallDoc, path.join(aiOut, "AI_INSTALL.md"));
const hashedFiles = [...packaged, "AI_INSTALL.md"].sort();
const checksumLines = hashedFiles.map((name) => {
  const digest = crypto.createHash("sha256").update(fs.readFileSync(path.join(aiOut, name))).digest("hex");
  return `${digest}  ${name}`;
});
fs.writeFileSync(path.join(aiOut, "SHA256SUMS.txt"), checksumLines.join("\n") + "\n");
const aiFiles = [...packaged, "AI_INSTALL.md", "SHA256SUMS.txt"];
if (fs.existsSync(aiArchive)) fs.unlinkSync(aiArchive);
writeZip(aiArchive, aiOut, aiFiles);
const aiArchiveSha = crypto.createHash("sha256").update(fs.readFileSync(aiArchive)).digest("hex");
fs.writeFileSync(aiArchive + ".sha256", aiArchiveSha + "  " + path.basename(aiArchive) + "\n");
console.log(archive);
console.log(aiArchive);
console.log(aiArchive + ".sha256");
