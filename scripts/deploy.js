#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath, pathToFileURL } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, "..");

const args = process.argv.slice(2);
const getArg = (flag) => {
  const idx = args.indexOf(flag);
  return idx !== -1 ? args[idx + 1] : undefined;
};
const hasFlag = (flag) => args.includes(flag);

const host = getArg("--host") || process.env.DEPLOY_HOST;
if (!host) {
  console.error("Missing target IP/host. Pass --host <ip> or set DEPLOY_HOST.");
  process.exit(1);
}

const user = getArg("--user") || process.env.DEPLOY_USER || "ubuntu";
const pemPath =
  getArg("--pem") ||
  process.env.DEPLOY_PEM ||
  path.join(os.homedir(), "Downloads", "Mt5-linux.pem");

const distArg = getArg("--dist") || process.env.DEPLOY_DIST;
const distDir = distArg
  ? path.resolve(process.cwd(), distArg)
  : path.join(projectRoot, "dist");

if (!fs.existsSync(distDir) || !fs.statSync(distDir).isDirectory()) {
  console.error(`dist directory not found at: ${distDir}`);
  process.exit(1);
}

const tunnelService =
  getArg("--tunnel-service") || process.env.TUNNEL_SERVICE || "privakit-quick-tunnel.service";
const restartTunnel = !(hasFlag("--no-restart-tunnel") || hasFlag("--keep-tunnel"));
const strictSmoke = hasFlag("--strict-smoke");
const tunnelTimeoutMs = Number(getArg("--tunnel-timeout") || 30000);
const smokeTimeoutMs = Number(getArg("--smoke-timeout") || 12000);

const urlFile = path.resolve(
  getArg("--url-file") || process.env.TUNNEL_URL_FILE || path.join(projectRoot, ".cloudflare-tunnel.url")
);

const remoteBase = "/home/ubuntu/privakit";
const remoteSite = `${remoteBase}/site`;

const now = new Date();
const stamp = [
  now.getFullYear(),
  String(now.getMonth() + 1).padStart(2, "0"),
  String(now.getDate()).padStart(2, "0"),
].join("");
const tag = getArg("--tag") || process.env.DEPLOY_TAG || `${stamp}-room-qr`;
const rollbackDir = `${remoteBase}/.rollback-${tag}`;

const sshBaseArgs = [
  "-i",
  pemPath,
  "-o",
  "BatchMode=yes",
  "-o",
  "StrictHostKeyChecking=accept-new",
];

const URL_REGEX = /^https:\/\/[a-zA-Z0-9.-]+trycloudflare\.com$/i;

function readPersistedTunnelUrl() {
  try {
    if (!fs.existsSync(urlFile)) return "";
    const content = fs.readFileSync(urlFile, "utf8").trim();
    return URL_REGEX.test(content) ? content : "";
  } catch {
    return "";
  }
}

function persistTunnelUrl(url) {
  fs.mkdirSync(path.dirname(urlFile), { recursive: true });
  fs.writeFileSync(urlFile, `${url}\n`, "utf8");
}

function run(cmd, cmdArgs, label) {
  console.log(`\n==> ${label}`);
  return execFileSync(cmd, cmdArgs, {
    stdio: ["inherit", "pipe", "pipe"],
    encoding: "utf8",
  });
}

function runInherit(cmd, cmdArgs, label) {
  console.log(`\n==> ${label}`);
  execFileSync(cmd, cmdArgs, { stdio: "inherit" });
}

function queryJournalTunnelUrl() {
  const cmd = [
    `systemctl is-active ${tunnelService}`,
    `journalctl -u ${tunnelService} -n 80 --no-pager | grep -Eo 'https://[a-zA-Z0-9.-]+trycloudflare.com' | tail -1 || true`,
  ].join("; ");

  const out = run("ssh", [...sshBaseArgs, `${user}@${host}`, cmd], `Reading ${tunnelService} URL`);
  const lines = out
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const active = lines[0] === "active";
  const url = lines.find((l) => URL_REGEX.test(l)) || "";
  return { active, url, raw: out };
}

async function resolveAndPersistTunnelUrl() {
  const persistedUrl = readPersistedTunnelUrl();
  let previousJournalUrl = persistedUrl;

  if (restartTunnel) {
    try {
      const current = queryJournalTunnelUrl();
      if (current.url) previousJournalUrl = current.url;
    } catch {
      // Keep persistedUrl if pre-restart query fails
    }

    runInherit(
      "ssh",
      [...sshBaseArgs, `${user}@${host}`, `sudo -n systemctl restart ${tunnelService}`],
      `Restarting ${tunnelService}`
    );
  }

  const deadline = Date.now() + Math.max(tunnelTimeoutMs, 45000);
  let lastRaw = "";
  let latestActiveUrl = "";

  while (Date.now() < deadline) {
    try {
      const { active, url, raw } = queryJournalTunnelUrl();
      lastRaw = raw;
      if (active && url) {
        latestActiveUrl = url;
        if (!restartTunnel || url !== previousJournalUrl) {
          persistTunnelUrl(url);
          return url;
        }
      }
    } catch (err) {
      lastRaw = err.message || String(err);
    }

    await new Promise((r) => setTimeout(r, 2000));
  }

  if (latestActiveUrl) {
    const probe = await checkEndpoint(`${latestActiveUrl}/`);
    if (probe.ok) {
      persistTunnelUrl(latestActiveUrl);
      return latestActiveUrl;
    }
  }

  throw new Error(
    `Timed out waiting for a healthy rotated trycloudflare.com URL from ${tunnelService}.\nLast output:\n${lastRaw}`
  );
}


async function checkEndpoint(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), smokeTimeoutMs);
  const started = Date.now();
  try {
    const res = await fetch(url, {
      method: "GET",
      redirect: "follow",
      signal: controller.signal,
    });
    return {
      url,
      ok: res.status >= 200 && res.status < 400,
      status: res.status,
      ms: Date.now() - started,
    };
  } catch (err) {
    return {
      url,
      ok: false,
      status: "ERR",
      ms: Date.now() - started,
      error: err.message || String(err),
    };
  } finally {
    clearTimeout(timer);
  }
}

async function runPostDeploySmokeCheck(tunnelUrl) {
  console.log(`\n==> Post-deploy smoke check (${tunnelUrl})`);
  const targets = [
    `${tunnelUrl}/`,
    `${tunnelUrl}/transfer`,
    `${tunnelUrl}/text-share`,
  ];

  const results = await Promise.all(targets.map(checkEndpoint));
  let failures = 0;

  for (const r of results) {
    if (r.ok) {
      console.log(`  PASS  HTTP ${r.status}  ${r.url}  (${r.ms}ms)`);
    } else {
      failures += 1;
      console.warn(
        `  FAIL  HTTP ${r.status}  ${r.url}  (${r.ms}ms)${r.error ? ` - ${r.error}` : ""}`
      );
    }
  }

  if (failures > 0 && strictSmoke) {
    throw new Error(`Post-deploy smoke check failed on ${failures} endpoint(s).`);
  }
}

export async function deploy() {
  console.log(`Deploying ${distDir} -> ${user}@${host}:${remoteSite}`);

  // 1. Rollback backup
  const backupCmd = `mkdir -p ${rollbackDir} && cp -a ${remoteSite}/. ${rollbackDir}/`;
  runInherit("ssh", [...sshBaseArgs, `${user}@${host}`, backupCmd], `Creating rollback backup (${rollbackDir})`);

  // 2. Upload dist contents safely
  const distEntries = fs.readdirSync(distDir).map((entry) => path.join(distDir, entry));
  if (distEntries.length === 0) {
    throw new Error(`No files found inside ${distDir}`);
  }
  runInherit(
    "scp",
    ["-r", ...sshBaseArgs, ...distEntries, `${user}@${host}:${remoteSite}/`],
    `Uploading ${distEntries.length} item(s) from ${distDir} to ${remoteSite}/`
  );

  // 3. Restart web service & local remote smoke checks
  const verifyCmd = [
    "sudo -n systemctl restart privakit-web.service",
    "sleep 1",
    "systemctl is-active privakit-web.service privakit-signaling.service",
    "curl -sS -o /dev/null -w 'local transfer HTTP %{http_code}\\n' http://127.0.0.1:8083/transfer",
    "curl -sS -o /dev/null -w 'local text share HTTP %{http_code}\\n' http://127.0.0.1:8083/text-share",
    `grep -l 'Scan to join this room' ${remoteSite}/assets/P2P-*.js || true`,
    `ls -lh ${remoteSite}/assets/P2P-*.js`,
  ].join("; ");

  const verifyOutput = run("ssh", [...sshBaseArgs, `${user}@${host}`, verifyCmd], "Restarting & verifying remote services");
  process.stdout.write(verifyOutput);

  // 4. Resolve & persist Cloudflare tunnel URL
  const tunnelUrl = await resolveAndPersistTunnelUrl();

  // 5. Post-deploy smoke check over the public tunnel URL
  await runPostDeploySmokeCheck(tunnelUrl);

  console.log(`\nRollback saved at: ${rollbackDir}`);
  console.log(`Persisted tunnel URL: ${urlFile}`);
  console.log(`CLOUDFLARE_TUNNEL_URL=${tunnelUrl}`);
  return tunnelUrl;
}

const isMain =
  Boolean(process.argv[1]) &&
  pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (isMain) {
  deploy().catch((err) => {
    console.error(err.message || err);
    process.exit(1);
  });
}
