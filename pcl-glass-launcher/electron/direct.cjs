const { PeerConnection } = require("node-datachannel");
const { randomBytes } = require("node:crypto");

const iceServers = ["stun:stun.l.google.com:19302", "stun:stun.cloudflare.com:3478"];
const maxControl = 32768;

function createDirect({ initiator, signal, verified, fail, servers = iceServers }) {
  const connection = new PeerConnection("LML", { iceServers: servers, maxMessageSize: 65536 });
  let channel;
  let closed = false;
  let receiver;
  let probeSeen = false;
  let nonce;
  const queued = [];
  function send(event) { if (!closed) signal(event); }
  function bind(dc) {
    channel = dc;
    dc.onError(() => { if (!closed) fail(); });
    dc.onClosed(() => { if (!closed) fail(); });
    dc.onMessage(message => {
      if (closed) return;
      if (receiver) { receiver(message); return; }
      if (typeof message !== "string") return;
      if (!initiator && /^probe:[0-9a-f]{32}$/.test(message)) {
        probeSeen = true;
        dc.sendMessage("echo:" + message.slice(6));
      }
      if (initiator && !probeSeen && nonce && message === "echo:" + nonce) {
        probeSeen = true;
        verified();
      }
    });
    if (initiator) dc.onOpen(() => {
      if (closed) return;
      nonce = randomBytes(16).toString("hex");
      dc.sendMessage("probe:" + nonce);
    });
  }
  connection.onLocalDescription((sdp, type) => send({ type, sdp }));
  connection.onLocalCandidate((candidate, mid) => send({ type: "ice", candidate, mid }));
  connection.onStateChange(state => { if (state === "failed" && !closed) fail(); });
  connection.onDataChannel(bind);
  if (initiator) bind(connection.createDataChannel("minecraft"));

  return {
    receive(message) {
      if (closed) return;
      if (message.type === "ice" && typeof message.candidate === "string" && message.candidate.length < 2048 &&
          typeof message.mid === "string" && message.mid.length < 64) {
        if (connection.remoteDescription()) connection.addRemoteCandidate(message.candidate, message.mid);
        else if (queued.length < 32) queued.push(message);
      }
      const descriptionType = initiator ? "answer" : "offer";
      if (message.type === descriptionType && typeof message.sdp === "string" && message.sdp.length < maxControl &&
          !connection.remoteDescription()) {
        connection.setRemoteDescription(message.sdp, descriptionType);
        for (const candidate of queued.splice(0)) connection.addRemoteCandidate(candidate.candidate, candidate.mid);
      }
    },
    verified: () => probeSeen && channel?.isOpen(),
    attach(socket, onReady, waitForReady) {
      if (!probeSeen || !channel?.isOpen()) throw Error("Direct channel was not verified");
      let pending = 0;
      let buffered = 0;
      let ended = false;
      let ready = !waitForReady;
      const stop = () => { ended = true; socket.destroy(); };
      socket.on("error", stop);
      const sendBytes = bytes => {
        socket.pause();
        try {
          for (let offset = 0; offset < bytes.length; offset += 16384) {
            pending++;
            channel.sendMessageBinary(bytes.subarray(offset, offset + 16384));
          }
        } catch { stop(); }
      };
      const activate = () => {
        socket.on("data", sendBytes);
        onReady();
        socket.resume();
      };
      receiver = message => {
        if (ended) return;
        if (message === "ready" && !ready) {
          ready = true;
          activate();
          return;
        }
        if (message === "ack" && pending > 0) {
          if (--pending === 0) socket.resume();
          return;
        }
        if (!ready || !Buffer.isBuffer(message)) { stop(); return; }
        buffered += message.length;
        if (buffered > 256 * 1024) { stop(); return; }
        socket.write(message, error => {
          buffered -= message.length;
          if (error || ended || !channel.isOpen()) { stop(); return; }
          try { channel.sendMessage("ack"); } catch { stop(); }
        });
      };
      if (ready) {
        channel.sendMessage("ready");
        activate();
      }
    },
    close() {
      if (closed) return;
      closed = true;
      channel?.close();
      connection.close();
    },
  };
}

module.exports = { createDirect, maxControl };
