"use strict";

const { entrypoints } = require("uxp");
const { BridgeClient, discover, pair } = require("./lib/bridge");
const { dispatch, onApprovalRequest, markApprovalJob } = require("./lib/commands");
const { connectInstalledPlugin, clearToken, clearServer, chooseExportFolder, getExportFolder } = require("./lib/storage");

const zh = require("./lib/zh-cn");

let client;
let lastServer;
let pendingApproval;

function byId(id) { return document.getElementById(id); }

function status(kind, detail) {
  const badge = byId("connectionBadge");
  if (!badge) return;
  badge.className = `badge ${kind}`;
  badge.textContent = kind === "online" ? "已连接" : kind === "connecting" ? "连接中" : "离线";
  byId("connectionDetail").textContent = detail || "";
}

function activity(message) {
  const now = new Date().toLocaleTimeString();
  const node = byId("activity");
  if (node) node.textContent = `[${now}] ${message}`;
}

async function refreshExportFolder() {
  const folder = await getExportFolder();
  byId("exportFolderDetail").textContent = folder ? `当前目录：${folder.name}` : "尚未选择导出目录。";
}

function showManualPairing(show) {
  byId("manualPairing").classList[show ? "remove" : "add"]("hidden");
  byId("unpairButton").classList[show ? "add" : "remove"]("hidden");
}

async function initialize() {
  showManualPairing(!(await connectInstalledPlugin()));
  byId("pairButton").addEventListener("click", async () => {
    try {
      status("connecting", "正在配对…");
      const result = await pair(byId("pairCode").value || "");
      byId("pairCode").value = "";
      showManualPairing(false);
      activity(`已配对：${result.serverId}`);
      await client.reconnect();
    } catch (error) {
      status("offline", error.message);
      activity(`配对失败：${error.message}`);
    }
  });

  byId("reconnectButton").addEventListener("click", async () => {
    try {
      lastServer = await discover();
      activity(lastServer ? `已找到服务，端口 ${lastServer.port}` : "未找到桥接服务。");
      await client.reconnect();
    } catch (error) { activity(`重新连接失败：${error.message}`); }
  });

  byId("unpairButton").addEventListener("click", async () => {
    try {
      activity("正在撤销配对凭据…");
      const result = await client.unpairAll();
      await clearToken();
      clearServer();
      showManualPairing(true);
      lastServer = null;
      await client.reconnect();
      status("offline", "已解除配对。");
      activity(`已重置 ${result.rotated} 个服务的凭据，并清除本地配对信息。`);
    } catch (error) {
      activity(`解除配对失败，已保留本地凭据。原因：${error.message}`);
    }
  });

  byId("chooseExportFolderButton").addEventListener("click", async () => {
    try {
      const folder = await chooseExportFolder();
      activity(`已选择导出目录：${folder.name}`);
      await refreshExportFolder();
    } catch (error) {
      activity(`未选择目录：${error.message}`);
    }
  });

  byId("approveJobButton").addEventListener("click", async () => {
    if (!pendingApproval) return;
    const job = pendingApproval;
    try {
      const result = job.kind === "user_assisted" ? { completed: true } : { approved: true };
      await client.resumeJob(job.jobId, job.serverPort, result);
      markApprovalJob(job.jobId, "completed");
      activity((job.kind === "user_assisted" ? "已完成：" : "已同意：") + zh.label(job));
      pendingApproval = null;
      renderPendingApproval();
    } catch (error) { activity(`发送确认结果失败：${error.message}`); }
  });

  byId("rejectJobButton").addEventListener("click", async () => {
    if (!pendingApproval) return;
    const job = pendingApproval;
    try {
      const result = job.kind === "user_assisted" ? { completed: false } : { approved: false };
      await client.cancelJob(job.jobId, job.serverPort, result);
      markApprovalJob(job.jobId, "cancelled");
      activity((job.kind === "user_assisted" ? "已取消：" : "已拒绝：") + zh.label(job));
      pendingApproval = null;
      renderPendingApproval();
    } catch (error) { activity(`发送拒绝结果失败：${error.message}`); }
  });

  onApprovalRequest((job) => {
    pendingApproval = job;
    renderPendingApproval();
    activity((job.kind === "user_assisted" ? "等待手动操作：" : "等待审批：") + zh.label(job));
  });

  await refreshExportFolder();
  try {
    lastServer = await discover();
  } catch (error) {
    lastServer = null;
    status("offline", error.message || String(error));
  }
  client = new BridgeClient(async (kind, payload, context) => {
    activity(`正在执行：${zh.action(kind, payload)}`);
    const result = await dispatch(kind, payload, context);
    activity(`已完成：${zh.action(kind, payload)}`);
    return result;
  }, status);
  await client.start();
}

function renderPendingApproval() {
  const card = byId("pendingApprovalCard");
  if (!pendingApproval) {
    document.body.classList.remove("approval-mode");
    card.classList.add("hidden");
    return;
  }
  document.body.classList.add("approval-mode");
  byId("pendingApprovalLabel").textContent = zh.label(pendingApproval);
  byId("pendingApprovalTitle").textContent = pendingApproval.kind === "user_assisted" ? "等待手动操作" : "等待审批";
  byId("pendingApprovalRisk").textContent = pendingApproval.kind === "user_assisted"
    ? `手动操作：${pendingApproval.commandId}`
    : `命令：${pendingApproval.commandId} · 风险：${zh.risk(pendingApproval.risk)}`;
  byId("pendingApprovalInstruction").textContent = pendingApproval.instruction || "";
  const consequence = byId("pendingApprovalConsequence");
  const digest = byId("pendingApprovalDigest");
  if (pendingApproval.kind === "approval") {
    consequence.textContent = `操作影响：${zh.consequence(pendingApproval.consequence, pendingApproval)}`;
    digest.textContent = `审批范围摘要：${pendingApproval.scopeDigest}`;
    consequence.classList.remove("hidden");
    digest.classList.remove("hidden");
  } else {
    consequence.textContent = "";
    digest.textContent = "";
    consequence.classList.add("hidden");
    digest.classList.add("hidden");
  }
  byId("approveJobButton").textContent = pendingApproval.kind === "user_assisted" ? "完成" : "同意";
  byId("rejectJobButton").textContent = pendingApproval.kind === "user_assisted" ? "取消" : "拒绝";
  card.classList.remove("hidden");
}

entrypoints.setup({
  panels: {
    photoshopFullMcpPanel: {
      show() {
        if (!client) initialize().catch((error) => status("offline", error.message));
      },
      hide() {},
      destroy() { if (client) client.stop(); }
    }
  }
});
