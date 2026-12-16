import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { config } from "./env.js";

const KEY_FILE = path.join(config.dataDir, ".machine-key");
let machineKey: Buffer | null = null;

function getMachineKey(): Buffer {
  if (machineKey) return machineKey;
  fs.mkdirSync(config.dataDir, { recursive: true });
  if (fs.existsSync(KEY_FILE)) {
    machineKey = Buffer.from(fs.readFileSync(KEY_FILE, "utf8").trim(), "base64");
  } else {
    machineKey = crypto.randomBytes(32);
    fs.writeFileSync(KEY_FILE, machineKey.toString("base64"), { mode: 0o600 });
  }
  return machineKey;
}

/** Encrypt a provider key at rest. AES-256-GCM, key lives on this machine only. */
export function seal(plain: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", getMachineKey(), iv);
  const enc = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1.${iv.toString("base64url")}.${enc.toString("base64url")}.${tag.toString("base64url")}`;
}

export function open(sealed: string): string | null {
  try {
    const [version, ivB64, dataB64, tagB64] = sealed.split(".");
    if (version !== "v1") return null;
    const decipher = crypto.createDecipheriv(
      "aes-256-gcm",
      getMachineKey(),
      Buffer.from(ivB64, "base64url"),
    );
    decipher.setAuthTag(Buffer.from(tagB64, "base64url"));
    const plain = Buffer.concat([
      decipher.update(Buffer.from(dataB64, "base64url")),
      decipher.final(),
    ]);
    return plain.toString("utf8");
  } catch {
    return null;
  }
}

export function hint(key: string): string {
  if (key.length <= 10) return "••••";
  return `${key.slice(0, 4)}••••${key.slice(-4)}`;
}
