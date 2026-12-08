const fs = require("node:fs");
const path = require("node:path");
const { createHash, randomUUID } = require("node:crypto");
const { Transform, Readable } = require("node:stream");
const { pipeline } = require("node:stream/promises");
const { setTimeout: delay } = require("node:timers/promises");

const releaseRoot = "https://github.com/leo2776/Leo_mc/releases/download/";
const metadataUrl = "https://api.github.com/repos/leo2776/Leo_mc/releases/latest";

async function sha256(file) {
  const hash = createHash("sha256");
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
  return hash.digest("hex");
}

function selectAsset(release, currentVersion) {
  const match = /^v(\d+\.\d+\.\d+)$/.exec(release.tag_name);
  if (!match || release.draft || release.prerelease) return null;
  const [version] = match.slice(1);
  if (version.localeCompare(currentVersion, "en", { numeric: true }) < 0) return null;
  const name = "LeoLauncher-" + version + "-win-x64.exe";
  const url = releaseRoot + release.tag_name + "/" + name;
  const asset = release.assets?.find(item => item.name === name && item.browser_download_url === url);
  if (!asset || asset.state !== "uploaded" || !/^sha256:[a-f0-9]{64}$/.test(asset.digest ?? "") ||
      !Number.isSafeInteger(asset.size) || asset.size < 1 || asset.size > 1024 ** 3) return null;
  return { version, name, url, size: asset.size, digest: asset.digest.slice(7) };
}

async function downloadAsset(asset, temporary, send) {
  let lastProgress = -1;
  const progress = bytes => {
    const percent = Math.min(99, Math.floor(bytes / asset.size * 100));
    if (percent !== lastProgress) {
      lastProgress = percent;
      send(percent);
    }
  };

  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const partial = await fs.promises.stat(temporary).catch(error => {
        if (error.code !== "ENOENT") throw error;
        return null;
      });
      let bytes = partial?.size ?? 0;
      if (bytes < asset.size) {
        const response = await fetch(asset.url, {
          headers: bytes ? { Range: "bytes=" + bytes + "-" } : {},
          signal: AbortSignal.timeout(600000),
        });
        const url = new URL(response.url);
        if (url.protocol !== "https:" || !["github.com", "release-assets.githubusercontent.com", "objects.githubusercontent.com"].includes(url.hostname)) {
          await response.body?.cancel();
          throw Error("更新來源不符");
        }
        const resume = bytes > 0 && response.status === 206 &&
          response.headers.get("content-range") === ("bytes " + bytes + "-" + (asset.size - 1) + "/" + asset.size);
        if (!(response.body && (response.status === 200 || resume))) {
          await response.body?.cancel();
          throw Object.assign(Error("GitHub HTTP " + response.status), {
            retry: response.status >= 500 || [206, 408, 416, 429].includes(response.status),
            reset: [206, 416].includes(response.status),
          });
        }
        if (!resume) bytes = 0;
        progress(bytes);
        const meter = new Transform({
          transform(chunk, _encoding, next) {
            bytes += chunk.length;
            if (bytes > asset.size) return next(Error("更新檔大小不符"));
            progress(bytes);
            next(null, chunk);
          },
        });
        await pipeline(Readable.fromWeb(response.body), meter, fs.createWriteStream(temporary, { flags: resume ? "a" : "w" }));
      }
      if (bytes < asset.size) throw Object.assign(Error("下載未完成"), { retry: true });
      if (bytes !== asset.size || await sha256(temporary) !== asset.digest) throw Error("更新檔驗證失敗");
      return;
    } catch (error) {
      if (!error.retry && !(error instanceof TypeError) && !["TimeoutError", "AbortError"].includes(error.name)) throw error;
      if (attempt === 3) throw Error("更新下載中斷，請重試。", { cause: error });
      if (error.reset) await fs.promises.rm(temporary, { force: true });
      await delay(750 * (attempt + 1));
    }
  }
}

function createUpdater({ app, shell, portableExe, send }) {
  let candidate = null;
  let prepared = null;
  let downloading = false;

  async function check() {
    if (!app.isPackaged || !portableExe || process.platform !== "win32" || process.arch !== "x64") {
      return { current: app.getVersion(), supported: false, available: null };
    }
    const response = await fetch(metadataUrl, { signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw Error("GitHub HTTP " + response.status);
    const asset = selectAsset(await response.json(), app.getVersion());
    candidate = asset && (asset.version !== app.getVersion() || await sha256(portableExe) !== asset.digest) ? asset : null;
    return { current: app.getVersion(), supported: true, available: candidate?.version ?? null };
  }

  async function download() {
    if (!candidate || downloading) throw Error("目前沒有可下載的更新");
    const asset = candidate;
    downloading = true;
    prepared = null;
    const folder = path.dirname(portableExe);
    let target = path.join(folder, asset.name);
    if (fs.existsSync(target)) target = path.join(folder, "LeoLauncher-" + asset.version + "-" + asset.digest.slice(0, 12) + "-win-x64.exe");
    const temporary = path.join(folder, ".leo-update-" + randomUUID() + ".part");
    try {
      if (fs.existsSync(target) && await sha256(target) !== asset.digest) {
        target = path.join(folder, "LeoLauncher-" + asset.version + "-" + randomUUID() + "-win-x64.exe");
      }
      if (!fs.existsSync(target)) {
        await downloadAsset(asset, temporary, send);
        await fs.promises.rename(temporary, target);
      }
      if (await sha256(target) !== asset.digest) throw Error("更新檔驗證失敗");
      send(100);
      prepared = { target, digest: asset.digest };
    } finally {
      downloading = false;
      await fs.promises.rm(temporary, { force: true }).catch(() => {});
    }
  }

  async function restart() {
    if (!prepared || await sha256(prepared.target) !== prepared.digest) throw Error("更新檔驗證失敗");
    app.releaseSingleInstanceLock();
    try {
      const error = await shell.openPath(prepared.target);
      if (error) throw Error(error);
    } catch (error) {
      app.requestSingleInstanceLock();
      throw error;
    }
    app.quit();
  }
  return { check, download, restart };
}

module.exports = { createUpdater, selectAsset };
