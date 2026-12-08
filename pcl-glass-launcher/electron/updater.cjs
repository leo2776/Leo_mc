const fs = require("node:fs");
const path = require("node:path");
const { createHash, randomUUID } = require("node:crypto");
const { Transform, Readable } = require("node:stream");
const { pipeline } = require("node:stream/promises");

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
      if (!fs.existsSync(target)) {
        const response = await fetch(asset.url, { signal: AbortSignal.timeout(600000) });
        if (!response.ok || !response.body || !["github.com", "release-assets.githubusercontent.com", "objects.githubusercontent.com"].includes(new URL(response.url).hostname)) {
          throw Error("GitHub 下載失敗");
        }
        let bytes = 0;
        let lastProgress = -1;
        const hash = createHash("sha256");
        const meter = new Transform({
          transform(chunk, _encoding, next) {
            bytes += chunk.length;
            if (bytes > asset.size) return next(Error("更新檔大小不符"));
            hash.update(chunk);
            const progress = Math.floor(bytes / asset.size * 100);
            if (progress !== lastProgress) {
              lastProgress = progress;
              send(progress);
            }
            next(null, chunk);
          },
        });
        await pipeline(Readable.fromWeb(response.body), meter, fs.createWriteStream(temporary, { flags: "wx" }));
        if (bytes !== asset.size || hash.digest("hex") !== asset.digest) throw Error("更新檔驗證失敗");
        await fs.promises.link(temporary, target);
      }
      if (await sha256(target) !== asset.digest) throw Error("更新檔驗證失敗");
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
