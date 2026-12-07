const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const launcher = require("../electron/launcher.cjs");

const versionId = "1.21.1";
const root = path.resolve(__dirname, "../verification/game-data");
let lastStage;
launcher.init({
  userData: root,
  send(_channel, { stage }) {
    if (stage === lastStage) return;
    lastStage = stage;
    console.log(stage);
  },
});

async function verify() {
  const version = await launcher.downloadVersion(versionId);
  const client = fs.readFileSync(path.join(root, "versions", versionId, `${versionId}.jar`));
  const sha1 = crypto.createHash("sha1").update(client).digest("hex");
  assert.equal(sha1, version.downloads.client.sha1);
  assert.equal(client.length, version.downloads.client.size);
  const index = JSON.parse(fs.readFileSync(path.join(root, "assets", "indexes", `${version.assetIndex.id}.json`)));
  const assetCount = Object.keys(index.objects).length;
  assert(assetCount > 0);
  for (const { hash, size } of Object.values(index.objects)) {
    assert.equal(fs.statSync(path.join(root, "assets", "objects", hash.slice(0, 2), hash)).size, size);
  }
  console.log(JSON.stringify({ versionId, clientBytes: client.length, sha1, assetCount, root }));
}

verify().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
