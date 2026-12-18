"use strict";

const { getToken, setToken, getServer, setServer, getPluginInstanceId } = require("./storage");
const { normalizeError, PluginError } = require("./errors");

const FIRST_PORT = 38452;
const LAST_PORT = 38462;
const PROTOCOL = "ps-mcp-bridge/3";
const POLL_TIMEOUT_MS = 25_000;
const SUPPORTED_KINDS = new Set(["host.describe", "state.get", "preview.get", "command.execute", "advanced.batchplay", "approval.request", "job.resume", "job.cancel"]);

// UXP 9.3 discards IP-literal manifest origins. The Node bridge still binds
// exclusively to 127.0.0.1; localhost is only the permission-compatible client name.
function baseUrl(port) { return `http://localhost:${port}`; }

async function fetchWithTimeout(url, options = {}, timeoutMs = 1500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try { return await fetch(url, { ...options, signal: controller.signal }); }
  finally { clearTimeout(timer); }
}

async function readJson(response) {
  const text = await response.text();
  if (!text) return null;
  try { return JSON.parse(text); } catch (_) { throw new Error(`服务返回的 JSON 无效 (${response.status})`); }
}

function base64url(bytes) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  let out = "", bits = 0, acc = 0;
  for (const byte of bytes) {
    acc = (acc << 8) | byte;
    bits += 8;
    while (bits >= 6) {
      bits -= 6;
      out += alphabet[(acc >>> bits) & 63];
    }
  }
  if (bits) out += alphabet[(acc << (6 - bits)) & 63];
  return out;
}

function ascii(value) {
  if (!/^[\x00-\x7f]+$/.test(value)) throw new Error("服务认证字段含非 ASCII 字符");
  return Uint8Array.from(value, c => c.charCodeAt(0));
}

function randomChallenge() {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return base64url(bytes);
}

let verifier = "native";
async function discoveryProof(token, protocol, serverId, port, secretGeneration, challenge) {
  const keyBytes = ascii(token);
  const data = ascii([protocol, serverId, String(port), String(secretGeneration), challenge].join("\n"));
  try {
    if (crypto.subtle && typeof crypto.subtle.importKey === "function" && typeof crypto.subtle.sign === "function") {
      const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
      const result = await crypto.subtle.sign("HMAC", key, data);
      verifier = "native";
      return base64url(new Uint8Array(result));
    }
  } catch (_) { /* Some UXP hosts expose WebCrypto without HMAC. */ }
  verifier = "compat";
  return base64url(require("./hmac-sha256").sign(keyBytes, data));
}

function failure(stage) {
  const error = new Error(stage);
  error.discoveryStage = stage;
  throw error;
}

async function probe(port, token) {
  let challenge;
  try { challenge = token ? randomChallenge() : null; } catch (_) { failure("安全随机数不可用"); }
  const suffix = challenge ? `?challenge=${encodeURIComponent(challenge)}` : "";
  const response = await fetchWithTimeout(`${baseUrl(port)}/v1/discovery${suffix}`, { method: "GET" });
  if (!response.ok) failure("HTTP " + response.status);
  const data = await readJson(response);
  if (!data || data.protocol !== PROTOCOL || data.port !== port || !data.serverId) failure("协议或端口不匹配");
  if (token) {
    if (!Number.isInteger(data.secretGeneration) || typeof data.proof !== "string") failure("服务缺少签名");
    let expected;
    try { expected = await discoveryProof(token, data.protocol, data.serverId, data.port, data.secretGeneration, challenge); }
    catch (_) { failure("HMAC-SHA256 计算失败 (" + (verifier === "native" ? "原生" : "兼容") + ")"); }
    if (expected.length !== data.proof.length || expected !== data.proof) failure("服务签名验证失败 (" + (verifier === "native" ? "原生" : "兼容") + ")");
  }
  return data;
}

async function discover() {
  const { servers, failures } = await discoverAllDetailed();
  if (!servers.length && failures.length) {
    const reason = failures[0].error && failures[0].error.message
      ? failures[0].error.message
      : String(failures[0].error || "未知网络错误");
    throw new PluginError("HOST_ERROR", `未找到本地桥接服务 (${reason})`);
  }
  return servers.length ? servers[0] : null;
}

async function discoverAll(existingToken) {
  const { servers } = await discoverAllDetailed(existingToken);
  return servers;
}

async function discoverAllDetailed(existingToken) {
  const token = existingToken === undefined ? await getToken() : existingToken;
  const remembered = getServer();
  const ports = [];
  if (remembered && remembered.port >= FIRST_PORT && remembered.port <= LAST_PORT) ports.push(remembered.port);
  for (let port = FIRST_PORT; port <= LAST_PORT; port += 1) if (!ports.includes(port)) ports.push(port);

  const probed = await Promise.all(ports.map(async (port) => {
    try { return { port, server: await probe(port, token), error: null }; }
    catch (error) { return { port, server: null, error }; }
  }));
  const servers = probed.map((item) => item.server).filter((server) => server && (
    !token || !remembered || !remembered.serverId || server.serverId === remembered.serverId
  ));
  return {
    servers,
    failures: probed.filter((item) => item.error).map(({ port, error }) => ({ port, error }))
  };
}

async function pair(codeValue) {
  const match = typeof codeValue === "string" ? /^(3845[2-9]|3846[0-2])-([A-Za-z0-9_-]{16,128})$/.exec(codeValue.trim()) : null;
  if (!match) throw new PluginError("PRECONDITION_FAILED", "请输入配对窗口显示的完整配对码，包含端口号和连字符。");
  const port = Number(match[1]);
  const code = match[2];
  const server = await probe(port, null);
  if (!server) throw new PluginError("HOST_ERROR", "指定的桥接服务不可用。");
  const response = await fetchWithTimeout(`${baseUrl(server.port)}/v1/pair`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code, pluginInstanceId: getPluginInstanceId() })
  }, 5000);
  const data = await readJson(response);
  if (!response.ok || !data || !data.token || !data.serverId) throw new PluginError("HOST_ERROR", (data && data.error && data.error.message) || (response.status === 429 ? "配对尝试过于频繁，请稍后重试。" : response.status === 401 ? "配对码无效或已过期，请重新获取。" : "配对请求被拒绝。"));
  if (data.serverId !== server.serverId) throw new PluginError("HOST_ERROR", "配对响应与已发现的服务 ID 不一致。");
  await setToken(data.token);
  setServer({ serverId: data.serverId, port: server.port, protocol: PROTOCOL });
  return { serverId: data.serverId, port: server.port };
}

class BridgeClient {
  constructor(dispatch, onStatus) {
    this.dispatch = dispatch;
    this.onStatus = onStatus || (() => {});
    this.running = false;
    this.server = null;
    this.servers = [];
    this.seen = new Map();
    this.requestNonces = new Map();
    this.nonceRequests = new Map();
    this.executionTail = Promise.resolve();
    this.workers = new Map();
    this.generation = 0;
  }

  async start() {
    if (this.running) return;
    this.running = true;
    this.loop().catch((error) => this.onStatus("offline", error.message));
  }

  stop() {
    this.running = false;
    this.generation += 1;
    this.servers = [];
    this.server = null;
    this.workers.clear();
  }

  async reconnect() {
    this.generation += 1;
    this.server = null;
    this.servers = [];
    this.workers.clear();
    if (!this.running) await this.start();
  }

  async loop() {
    while (this.running) {
      try {
        const token = await getToken();
        if (!token) {
          this.servers = [];
          this.server = await discover();
          this.onStatus("offline", this.server ? `发现服务，端口 ${this.server.port} （需要配对）` : "未找到本地桥接服务。");
          await this.delay(1500);
          continue;
        }
        const scan = await discoverAllDetailed(token);
        this.servers = scan.servers;
        this.server = this.servers[0] || null;
        if (!this.server) {
          const fault = scan.failures.find(f => f.error && f.error.discoveryStage);
          throw new Error(fault ? "localhost:" + fault.port + " · " + fault.error.discoveryStage : scan.failures.length < LAST_PORT - FIRST_PORT + 1 ? "已配对的服务 ID 不匹配" : "本地服务未响应 (38452–38462)");
        }
        setServer({ serverId: this.server.serverId, port: this.server.port, protocol: PROTOCOL });
        const ports = this.servers.map((server) => server.port).join(", ");
        this.onStatus("online", `已认证 · 端口 ${ports} · HMAC（${verifier === "native" ? "原生" : "兼容"}）\n服务 ID：${this.server.serverId}`);
        this.syncWorkers(token);
        await this.delay(1500);
      } catch (error) {
        this.onStatus("connecting", error.message || String(error));
        this.server = null;
        this.servers = [];
        await this.delay(1000);
      }
    }
  }

  syncWorkers(token) {
    for (const server of this.servers) {
      if (this.workers.has(server.port)) continue;
      const generation = this.generation;
      const worker = {};
      worker.promise = this.pollWorker(server, token, generation).finally(() => {
        if (this.workers.get(server.port) === worker) this.workers.delete(server.port);
      });
      this.workers.set(server.port, worker);
    }
  }

  async pollWorker(server, token, generation) {
    while (this.running && generation === this.generation && this.servers.some((item) => item.port === server.port)) {
      try {
        await this.pollOnce(server, token, generation);
      } catch (error) {
        this.onStatus("connecting", `localhost:${server.port} · ${error.message || String(error)}`);
        return;
      }
    }
  }

  async pollOnce(server, token, generation = this.generation) {
    const headers = {
      Authorization: `Bearer ${token}`,
      "X-Plugin-Instance": getPluginInstanceId()
    };
    const response = await fetchWithTimeout(`${baseUrl(server.port)}/v1/poll`, { method: "GET", headers }, POLL_TIMEOUT_MS);
    if (!this.running || generation !== this.generation) return;
    if (response.status === 204) return;
    if (response.status === 401 || response.status === 403) throw new Error("认证失败，请解除配对后重新配对。");
    if (!response.ok) throw new Error(`轮询失败 (${response.status})`);
    const request = await readJson(response);
    this.validateRequest(request);
    const requestIdentity = `${server.port}|${request.requestId}`;
    const nonceIdentity = `${server.port}|${request.nonce}`;
    const priorNonce = this.requestNonces.get(requestIdentity);
    const priorRequest = this.nonceRequests.get(nonceIdentity);
    if ((priorNonce && priorNonce !== request.nonce) || (priorRequest && priorRequest !== request.requestId)) {
      throw new Error("重复请求的身份信息不一致");
    }
    this.requestNonces.set(requestIdentity, request.nonce);
    this.nonceRequests.set(nonceIdentity, request.requestId);
    const replayKey = `${server.port}|${request.requestId}|${request.nonce}`;
    let result = this.seen.get(replayKey);
    if (!result) {
      if (this.deadlineMs(request.deadline) <= Date.now()) {
        result = { ok: false, error: { code: "TIMEOUT", message: "Request deadline elapsed before execution" } };
      } else {
        try {
          const data = await this.enqueueDispatch(request.kind, request.payload || {}, server, token, request, this.deadlineMs(request.deadline));
          result = { ok: true, data };
        } catch (error) {
          result = { ok: false, error: normalizeError(error) };
        }
      }
      this.remember(replayKey, result);
    }
    await this.postResult(server, token, request, result);
  }

  enqueueDispatch(kind, payload, server, token, request, deadlineMs) {
    const execute = () => {
      if (!Number.isFinite(deadlineMs) || deadlineMs <= Date.now()) {
        throw new PluginError("TIMEOUT", "Request deadline elapsed while waiting in the Photoshop execution queue");
      }
      return this.dispatch(kind, payload, {
        serverPort: server.port,
        serverId: server.serverId,
        uploadExport: (binary, metadata) => this.uploadExport(server, token, request, binary, metadata),
        downloadImport: (fileName) => this.downloadImport(server, token, request, fileName)
      });
    };
    const queued = this.executionTail.catch(() => {}).then(execute);
    this.executionTail = queued.catch(() => {});
    return queued;
  }

  async uploadExport(server, token, request, binary, metadata = {}) {
    if (!token || !request || typeof request.requestId !== "string" || typeof request.nonce !== "string") {
      throw new PluginError("HOST_ERROR", "Export upload is not bound to an authenticated bridge request");
    }
    const name = String(metadata.name || "");
    const format = String(metadata.format || "");
    const url = `${baseUrl(server.port)}/v1/export?name=${encodeURIComponent(name)}&format=${encodeURIComponent(format)}`;
    const response = await fetchWithTimeout(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "X-Plugin-Instance": getPluginInstanceId(),
        "X-Request-Id": request.requestId,
        "X-Request-Nonce": request.nonce,
        "X-Overwrite-Approved": metadata.overwriteApproved === true ? "true" : "false",
        "Content-Type": "application/octet-stream"
      },
      body: binary
    }, 180000);
    const data = await response.json().catch(() => null);
    if (!response.ok || !data || data.ok !== true) {
      const error = data && data.error;
      throw new PluginError(error && error.code || "HOST_ERROR", error && error.message || `Default export upload failed (${response.status})`);
    }
    return data.result || {};
  }

  async downloadImport(server, token, request, fileName) {
    if (!token || !request || typeof request.requestId !== "string" || typeof request.nonce !== "string") {
      throw new PluginError("HOST_ERROR", "Import download is not bound to an authenticated bridge request");
    }
    const name = String(fileName || "");
    if (!name || name.length > 255 || /[\\/:*?"<>|\x00-\x1f]/.test(name)) {
      throw new PluginError("PRECONDITION_FAILED", "Invalid default import file name");
    }
    const query = `request_id=${encodeURIComponent(request.requestId)}&nonce=${encodeURIComponent(request.nonce)}&file_name=${encodeURIComponent(name)}`;
    const response = await fetchWithTimeout(`${baseUrl(server.port)}/v1/import?${query}`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        "X-Plugin-Instance": getPluginInstanceId()
      }
    }, 180000);
    if (!response.ok) {
      const data = await readJson(response).catch(() => null);
      const error = data && data.error;
      throw new PluginError(error && error.code || "HOST_ERROR", error && error.message || `Default import download failed (${response.status})`);
    }
    const binary = await response.arrayBuffer();
    if (!(binary instanceof ArrayBuffer) || binary.byteLength === 0) throw new PluginError("HOST_ERROR", "Default import download returned no bytes");
    return binary;
  }

  validateRequest(request) {
    if (!request || typeof request.requestId !== "string" || typeof request.nonce !== "string" || !(typeof request.deadline === "string" || typeof request.deadline === "number") || typeof request.kind !== "string") {
      throw new Error("请求缺少标识、随机数、截止时间或类型");
    }
    if (!Number.isFinite(this.deadlineMs(request.deadline))) throw new Error("请求截止时间无效");
    if (!SUPPORTED_KINDS.has(request.kind)) throw new Error(`不允许的请求类型：${request.kind}`);
  }

  deadlineMs(value) {
    return typeof value === "number" ? value : Date.parse(value);
  }

  remember(key, result) {
    this.seen.set(key, result);
    while (this.seen.size > 128) {
      const oldest = this.seen.keys().next().value;
      this.seen.delete(oldest);
    }
    while (this.requestNonces.size > 256) {
      const requestIdentity = this.requestNonces.keys().next().value;
      const nonce = this.requestNonces.get(requestIdentity);
      const separator = requestIdentity.indexOf("|");
      const scopedNonce = `${requestIdentity.slice(0, separator)}|${nonce}`;
      const requestId = requestIdentity.slice(separator + 1);
      this.requestNonces.delete(requestIdentity);
      if (this.nonceRequests.get(scopedNonce) === requestId) this.nonceRequests.delete(scopedNonce);
    }
  }

  async postResult(server, token, request, result) {
    const response = await fetchWithTimeout(`${baseUrl(server.port)}/v1/result`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "X-Plugin-Instance": getPluginInstanceId(),
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ requestId: request.requestId, nonce: request.nonce, ...result })
    }, 5000);
    if (!response.ok) throw new Error(`发送结果失败 (${response.status})`);
  }

  async postJobDecision(jobId, decision, body, issuingPort) {
    const target = this.servers.find((server) => server.port === issuingPort) || (this.server && (!issuingPort || this.server.port === issuingPort) ? this.server : null);
    if (!target) throw new Error(`发起请求的服务未连接${issuingPort ? `，端口 ${issuingPort}` : ""}`);
    if (decision !== "resume" && decision !== "cancel") throw new Error("无效的审批操作");
    if (!/^[A-Za-z0-9._:-]{1,160}$/.test(jobId)) throw new Error("任务 ID 无效");
    const token = await getToken();
    if (!token) throw new Error("尚未与服务配对");
    const response = await fetchWithTimeout(`${baseUrl(target.port)}/v1/jobs/${encodeURIComponent(jobId)}/${decision}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "X-Plugin-Instance": getPluginInstanceId(),
        "Content-Type": "application/json"
      },
      body: JSON.stringify(body || {})
    }, 5000);
    const data = await readJson(response);
    if (!response.ok) throw new Error((data && data.error && data.error.message) || `${decision === 'resume' ? '继续任务' : '取消任务'}失败 (${response.status})`);
    return data;
  }

  async unpairAll() {
    const token = await getToken();
    if (!token) return { rotated: 0 };
    const servers = await discoverAll(token);
    if (!servers.length) throw new Error("没有可用于解除配对的已认证服务");
    const outcomes = await Promise.allSettled(servers.map(async (server) => {
      const response = await fetchWithTimeout(`${baseUrl(server.port)}/v1/unpair`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "X-Plugin-Instance": getPluginInstanceId(),
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ pluginInstanceId: getPluginInstanceId() })
      }, 5000);
      if (!response.ok) throw new Error(`无法重置配对凭据，端口 ${server.port} (${response.status})`);
      return server.port;
    }));
    const failures = outcomes.filter((outcome) => outcome.status === "rejected");
    if (failures.length) throw new Error(failures.map((outcome) => outcome.reason.message || String(outcome.reason)).join("; "));
    return { rotated: outcomes.length, ports: outcomes.map((outcome) => outcome.value) };
  }

  resumeJob(jobId, issuingPort, result = { approved: true }) {
    return this.postJobDecision(jobId, "resume", { ok: true, result }, issuingPort);
  }

  cancelJob(jobId, issuingPort, result = { approved: false }) {
    return this.postJobDecision(jobId, "cancel", { ok: false, result }, issuingPort);
  }

  delay(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }
}

module.exports = { BridgeClient, discover, discoverAll, pair, probe, discoveryProof, FIRST_PORT, LAST_PORT, PROTOCOL };
