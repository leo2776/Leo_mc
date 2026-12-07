const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { setTimeout: pause } = require("node:timers/promises");

const port = Number(process.argv[2]);
const game = path.resolve(process.argv[3]);
const jar = path.join(game, "versions", "1.21.1", "1.21.1.jar");
const output = path.resolve(__dirname, "../verification/sync-ui.png");

async function until(label, check, timeout = 30000) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const result = await check();
    if (result) return result;
    await pause(250);
  }
  throw new Error(`Timed out: ${label}`);
}

async function verify() {
  const endpoint = await until("desktop window", async () => {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/list`);
      return (await response.json()).find((page) => page.type === "page" && page.url.startsWith("http://127.0.0.1:"));
    } catch {
      return false;
    }
  });
  const ws = new WebSocket(endpoint.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener("open", resolve, { once: true });
    ws.addEventListener("error", reject, { once: true });
  });
  let serial = 0;
  function command(method, params = {}) {
    const id = ++serial;
    return new Promise((resolve, reject) => {
      const accept = (event) => {
        const response = JSON.parse(event.data);
        if (response.id !== id) return;
        ws.removeEventListener("message", accept);
        if (response.error) reject(new Error(response.error.message));
        else resolve(response.result);
      };
      ws.addEventListener("message", accept);
      ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async function evaluate(expression) {
    const { result, exceptionDetails } = await command("Runtime.evaluate", { expression, returnByValue: true });
    if (exceptionDetails) throw new Error(result.description || exceptionDetails.text);
    return result.value;
  }
  function click(label) {
    return until(label, () => evaluate(`(() => {
      const button = [...document.querySelectorAll("button")].find((item) => item.textContent.trim() === ${JSON.stringify(label)});
      if (!button) return false;
      button.click();
      return true;
    })()`));
  }
  try {
    await click("离线游玩");
    await click("以离线身份进入");
    await click("完成设置，进入启动器");
    await click("同步備份");
    await until("sync page", () => evaluate('document.querySelector(".sync-status")?.textContent === "離線模式"'));
    const screenshot = await command("Page.captureScreenshot", { format: "png" });
    fs.writeFileSync(output, Buffer.from(screenshot.data, "base64"));
    await click("下载");
    await until("click version download", () => evaluate(`(() => {
      const label = [...document.querySelectorAll("div")].find((item) => item.children.length === 0 && item.textContent.trim() === "1.21.1");
      if (!label) return false;
      const button = label.parentElement.parentElement.querySelector("button");
      if (!button || button.textContent.trim() !== "下载") return false;
      button.click();
      return true;
    })()`));
    await until("Minecraft download completion", async () => {
      const status = await evaluate(`(() => {
        const label = [...document.querySelectorAll("div")].find((item) => item.children.length === 0 && item.textContent.trim() === "1.21.1");
        const row = label?.parentElement.parentElement;
        return { finished: row?.querySelector("button")?.textContent.trim() === "已下载", error: row?.querySelector("[role=alert]")?.textContent };
      })()`);
      if (status.error) throw new Error(status.error);
      return status.finished;
    }, 240000);
    const sha1 = crypto.createHash("sha1").update(fs.readFileSync(jar)).digest("hex");
    assert.equal(sha1, "30c73b1c5da787909b2f73340419fdf13b9def88");
    console.log(`Desktop UI: sync page rendered and Minecraft 1.21.1 downloaded. SHA-1 ${sha1}`);
    await command("Browser.close").catch(() => {});
  } finally {
    ws.close();
  }
}

verify().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
