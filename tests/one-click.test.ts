import assert from "node:assert/strict";
import { test } from "node:test";
import { existsSync } from "node:fs";
import { mkdtemp, mkdir, readFile, readdir, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { runInNewContext } from "node:vm";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { loadConfig, provisionPlugin } from "../src/config.js";

test("automatic setup imports the account credential, authenticates, cleans up and reconnects", async () => {
  const tmp = await mkdtemp(join(tmpdir(), "ps-mcp-profile-"));
  const installed = process.env.PS_MCP_TEST_INSTALL;
  const profile = installed || tmp;
  const local = join(profile, "Local");
  const data = join(local, "PS_MCP");
  const roaming = join(profile, "Roaming");
  const plugin = join(roaming, "Adobe/UXP/Plugins/External/com.codex.photoshop-full-mcp");
  const file = join(plugin, "local-setup.json");
  const secure = new Map();
  const settings = new Map();
  const client = new Client({ name: "auto-connect-test", version: "1" });
  try {
    if (!installed) {
      await mkdir(plugin, { recursive: true });
      await provisionPlugin(data, plugin);
      const first = await loadConfig({dataDir:data});
      await provisionPlugin(data, plugin);
      const second = await loadConfig({dataDir:data});
      assert.ok(first.bridgeToken === second.bridgeToken && first.pairedPluginInstanceId === second.pairedPluginInstanceId);
    }
    const folder = { getEntries: async () => (await readdir(plugin)).map(name => ({
      name, read: () => readFile(join(plugin, name), "utf8")
    })) };
    const storage = {
      formats: {}, localFileSystem: { getPluginFolder: async () => folder },
      secureStorage: { getItem: (k:string) => secure.get(k), setItem: (k:string,v:unknown) => secure.set(k,v) }
    };
    const localStorage = { getItem: (k:string) => settings.get(k), setItem: (k:string,v:unknown) => settings.set(k,v) };
    const source = installed ? plugin : resolve("apps/uxp-plugin");
    const modules: Record<string, any> = { uxp: {storage} };
    for (const name of ["storage","errors","bridge"]) {
      const module = { exports: {} };
      runInNewContext(await readFile(join(source,"lib",name+".js"),"utf8"), {
        module, require: (id:string) => modules[id], localStorage, fetch, crypto, setTimeout, clearTimeout, AbortController
      });
      modules["./"+name] = module.exports;
    }
    const store = modules["./storage"];
    assert.ok(existsSync(file));
    assert.equal(await store.connectInstalledPlugin(), true);
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: installed ? [join(data,"app/versions/2.0.1/runtime/dist/src/index.js")] : ["--import","tsx",resolve("src/index.ts")],
      env: {...process.env, LOCALAPPDATA:local, APPDATA:roaming, PS_MCP_DATA_DIR:data,
        PS_MCP_APPROVAL_MODE:"panel", PS_MCP_PORT_START:"41530", PS_MCP_PORT_END:"41539"},
      stderr:"pipe"
    });
    await client.connect(transport);
    const host = async () => (await client.callTool({name:"photoshop_host_describe",arguments:{}})).structuredContent as any;
    const state = await host();
    assert.equal(state.approvalMode,"panel");
    assert.equal(state.bridge.paired,true);
    const port = state.bridge.port;
    const url = "http://127.0.0.1:"+port+"/v1/poll";
    assert.equal((await fetch(url)).status,401);
    assert.ok(existsSync(file));
    const token = await store.getToken();
    const server = await modules["./bridge"].probe(port, token);
    assert.equal(server.serverId,store.getServer().serverId);
    const response = await fetch(url, {headers:{
      Authorization:"Bearer "+token, "X-Plugin-Instance":store.getPluginInstanceId()
    }});
    assert.equal(response.status,204);
    for(let n=0; n<30 && existsSync(file); n++) await new Promise(r=>setTimeout(r,50));
    assert.ok(!existsSync(file));
    assert.equal(await store.connectInstalledPlugin(),true);
    assert.ok(await store.getToken() === token);
  } finally {
    await client.close();
    await rm(tmp,{recursive:true,force:true});
  }
});
