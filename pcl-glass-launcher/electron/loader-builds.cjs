"use strict";
const fs = require("node:fs/promises");
const path = require("node:path");
const crypto = require("node:crypto");

const base = {
  fabric: "https://meta.fabricmc.net/v2/versions/loader/",
  quilt: "https://meta.quiltmc.org/v3/versions/loader/"
};
const forge = "https://files.minecraftforge.net/net/minecraftforge/forge/";
const neo = "https://maven.neoforged.net/releases/net/neoforged/neoforge/";
const validBuild = /^[0-9][0-9A-Za-z_+.-]{0,100}$/;
const inflight = new Map();

function neoPrefix(game) {
  const [major, minor, patch = 0] = game.split(".").map(Number);
  if (major === 1 && (minor < 20 || (minor === 20 && patch < 2)))
    throw Error("NeoForge 請選擇 Minecraft 1.20.2 或更新的正式版");
  return (major === 1 ? "" : major + ".") + minor + "." + patch + ".";
}

function validate(game, loader) {
  if (!/^[\w][\w.-]{0,85}$/.test(game) || game.includes("..") ||
      !["fabric","quilt","forge","neoforge"].includes(loader)) throw Error("無效的版本或模組載入器");
  if (!base[loader]) {
    if (!/^\d+\.\d+(?:\.\d+)?$/.test(game)) throw Error("請選擇 Minecraft 正式版");
    if (loader === "neoforge") neoPrefix(game);
    if (loader === "forge" && game.startsWith("1.") && Number(game.split(".")[1]) < 17)
      throw Error("此安裝程式的 Forge 支援從 Minecraft 1.17 起");
  }
}

const compare = new Intl.Collator("en", {numeric:true, sensitivity:"base"}).compare;
function order(a, b) {
  const main = v => v.split(/[-+]/)[0];
  return compare(main(b.version), main(a.version)) || Number(b.stable) - Number(a.stable) || compare(b.version, a.version);
}
function normalize(game, loader, data, promos = {}) {
  validate(game, loader);
  const list = new Map();
  function add(version, stable = !version?.includes("-")) {
    if (typeof version !== "string" || !validBuild.test(version) || version.includes("..")) return;
    list.set(version, { version, stable: !!stable });
  }
  let pick;
  if (base[loader]) {
    for (const row of data) if (row?.loader?.version) add(row.loader.version, row.loader.stable ?? undefined);
  } else if (loader === "forge") {
    for (const value of data[game] || []) if (value.startsWith(game + "-")) add(value.slice(game.length + 1));
    pick = promos[game + "-recommended"] || promos[game + "-latest"];
  } else {
    const prefix = neoPrefix(game);
    for (const m of data.matchAll(/<version>([\w+.-]+)<\/version>/g))
      if (m[1].startsWith(prefix) && /^\d+(?:-[\w.-]+)?$/.test(m[1].slice(prefix.length))) add(m[1]);
  }
  const rows = [...list.values()].sort(order);
  if (!rows.length) throw Error("找不到 " + game + " 的 " + loader + " 載入器版本");
  return { builds:rows, recommended:list.has(pick) ? pick : (rows.find(v => v.stable) || rows[0]).version };
}

async function request(url, json = true) {
  const response = await fetch(url, { signal:AbortSignal.timeout(15000), headers:{"User-Agent":"LeoLauncher/1.13.1"} });
  if (!response.ok) throw Error("無法取得載入器清單 HTTP " + response.status);
  return json ? response.json() : response.text();
}

async function readRemote(game, loader) {
  if (base[loader]) return normalize(game, loader, await request(base[loader] + game));
  if (loader === "neoforge") return normalize(game, loader, await request(neo + "maven-metadata.xml", false));
  const [versions, promotions] = await Promise.all([
    request(forge + "maven-metadata.json"),
    request(forge + "promotions_slim.json").catch(() => ({}))
  ]);
  return normalize(game, loader, versions, promotions.promos);
}

async function catalog(root, game, loader, refresh = false) {
  validate(game, loader);
  const dir = path.join(root, ".lml-loaders");
  const file = path.join(dir, loader + "-" + game + ".json");
  let old;
  try {
    const cached = JSON.parse(await fs.readFile(file, "utf8"));
    if (cached.game === game && cached.loader === loader && cached.builds?.length &&
        cached.builds.every(b => validBuild.test(b.version) && !b.version.includes("..")) &&
        cached.builds.some(b => b.version === cached.recommended)) old = cached;
  } catch { /* fetch a new catalog */ }
  if (old && !refresh && Date.now() - old.time < 3600000 && old.time <= Date.now()) return old;
  if (!inflight.has(file)) {
    inflight.set(file, readRemote(game, loader).then(async result => {
      const data = { ...result, loader, game, time:Date.now() };
      const tmp = file + "." + crypto.randomUUID();
      try {
        await fs.mkdir(dir, {recursive:true});
        await fs.writeFile(tmp, JSON.stringify(data));
        await fs.rename(tmp, file);
      } catch { await fs.rm(tmp, {force:true}).catch(() => {}); }
      return data;
    }).finally(() => inflight.delete(file)));
  }
  try { return await inflight.get(file); }
  catch (error) { if (old) return {...old, stale:true}; throw error; }
}

async function resolveBuild(root, game, loader, pin = "") {
  if (pin && (typeof pin !== "string" || !validBuild.test(pin) || pin.includes(".."))) throw Error("無效的載入器版本");
  let info = await catalog(root, game, loader);
  if (!pin) return info.recommended;
  if (!info.builds.some(b => b.version === pin) && !info.stale) info = await catalog(root, game, loader, true);
  if (!info.builds.some(b => b.version === pin)) throw Error(game + " 的 " + loader + " 清單找不到 " + pin + "，請重新選擇");
  return pin;
}

module.exports = { catalog, resolveBuild, normalize, base, neoPrefix };
