"use strict";
// Share validated asset stamps across launches. JARs, native files and indexes
// are always hashed on first access in a process. Never trust a size alone.
const fs = require("node:fs");
const fsp = fs.promises;
const path = require("node:path");
const crypto = require("node:crypto");
const os = require("node:os");

const binaryStamps = new Map();
const MiB = 1024 ** 2;
const lanes = Math.max(2, Math.min(8, os.availableParallelism()));
const concurrency = { libraries: lanes, assets: Math.min(24, lanes * 3) };

async function eachLimit(items, limit, visit) {
  let next = 0, failure;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (!failure && next < items.length) {
      const i = next++;
      try { await visit(items[i], i); }
      catch (error) { failure ??= error; }
    }
  }));
  if (failure) throw failure;
}

async function stamp(file, size) {
  try {
    const stat = await fsp.stat(file, { bigint: true });
    if (!stat.isFile() || (size !== undefined && stat.size !== BigInt(size))) return null;
    return [stat.size, stat.dev, stat.ino, stat.mtimeNs, stat.ctimeNs].join(":");
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
}

async function digest(file, algo = "sha1", size = Infinity) {
  const hash = crypto.createHash(algo);
  if (size < MiB) hash.update(await fsp.readFile(file));
  else for await (const chunk of fs.createReadStream(file, { highWaterMark: 256 * 1024 })) hash.update(chunk);
  return hash.digest("hex");
}

async function readAssetCache(root, hash, force = false) {
  const file = path.join(root, ".lml-checks", hash + ".json");
  let prior = {}, checkedAt = Date.now();
  if (!force) {
    try {
      const old = JSON.parse(await fsp.readFile(file, "utf8"));
      const age = checkedAt - old.checkedAt;
      if (old.schema === 1 && old.index === hash && age >= 0 && age < 7 * 86400000 && old.stamps) {
        prior = old.stamps;
        checkedAt = old.checkedAt;
      }
    } catch { /* Missing or interrupted cache, revalidate the files. */ }
  }
  let changed = false;
  return {
    get: key => prior[key],
    set(key, value) { prior[key] = value; changed = true; },
    async save() {
      if (!changed) return;
      const tmp = file + "." + crypto.randomUUID();
      try {
        await fsp.mkdir(path.dirname(file), { recursive: true });
        await fsp.writeFile(tmp, JSON.stringify({ schema: 1, index: hash, checkedAt, stamps: prior }));
        await fsp.rename(tmp, file);
      } catch { await fsp.rm(tmp, { force: true }).catch(() => {}); }
    }
  };
}

function record(file, expected, current, cache) {
  if (cache) cache.set(expected.sha1, current);
  else {
    if (binaryStamps.size > 4096) binaryStamps.delete(binaryStamps.keys().next().value);
    binaryStamps.set(file, expected.sha1 + ":" + current);
  }
}

async function verify(file, expected, cache, fresh = false) {
  const { size, sha1 } = expected;
  if ((size !== undefined && (!Number.isSafeInteger(size) || size < 0)) || !/^[a-f\d]{40}$/i.test(sha1))
    throw Error("檔案校驗資料不完整");
  const current = await stamp(file, size);
  if (!current) return false;
  if (!fresh && (cache ? cache.get(sha1) === current : binaryStamps.get(file) === sha1 + ":" + current)) return true;
  if (await digest(file, "sha1", size) !== sha1 || await stamp(file, size) !== current) return false;
  record(file, expected, current, cache);
  return true;
}

async function rememberDownload(file, expected, cache) {
  const current = await stamp(file, expected.size);
  if (current) record(file, expected, current, cache);
}

function heapMb(modCount, available = os.freemem(), total = os.totalmem()) {
  // No startup heap reservation. Keep physical memory available for textures,
  // native libraries, the OS and other programs, even with a big pack.
  const free = Math.floor(available / MiB), physical = Math.floor(total / MiB);
  const target = modCount >= 250 ? 8192 : modCount >= 120 ? 6144 : modCount >= 50 ? 5120 : 4096;
  const budget = Math.min(physical * 0.6, free * 0.72, Math.max(512, free - 1536), target);
  return Math.max(512, Math.floor(budget / 256) * 256);
}
module.exports = { verify, rememberDownload, digest, readAssetCache, eachLimit, concurrency, heapMb };
