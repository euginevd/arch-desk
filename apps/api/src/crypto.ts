import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

// Seals a test endpoint's token at rest: AES-256-GCM under a key derived from ENDPOINT_KEY,
// bound to the system it belongs to, so a sealed token copied to another system won't open.
// Format: v1.<iv>.<tag>.<ciphertext>, each base64url.

export interface Sealer {
  seal(plain: string, systemId: string): string;
  open(sealed: string, systemId: string): string;
}

export function sealer(secret: string): Sealer {
  const key = createHash("sha256").update(`arcvault-desk/endpoint-token/v1:${secret}`).digest();
  const aad = (systemId: string) => Buffer.from(`system:${systemId}`);
  return {
    seal(plain, systemId) {
      const iv = randomBytes(12);
      const cipher = createCipheriv("aes-256-gcm", key, iv);
      cipher.setAAD(aad(systemId));
      const ciphertext = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
      return ["v1", iv, cipher.getAuthTag(), ciphertext]
        .map((part) => (typeof part === "string" ? part : part.toString("base64url")))
        .join(".");
    },
    open(sealed, systemId) {
      const [version, iv, tag, ciphertext] = sealed.split(".");
      if (version !== "v1" || !iv || !tag || ciphertext === undefined) {
        throw new Error("The stored token isn't in a format this API can open.");
      }
      const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64url"));
      decipher.setAAD(aad(systemId));
      decipher.setAuthTag(Buffer.from(tag, "base64url"));
      return Buffer.concat([
        decipher.update(Buffer.from(ciphertext, "base64url")),
        decipher.final(),
      ]).toString("utf8");
    },
  };
}

/** The sealer from the settings, or null without a key: endpoints can't be added or tested. */
export const sealerFrom = (config: { ENDPOINT_KEY?: string }): Sealer | null =>
  config.ENDPOINT_KEY ? sealer(config.ENDPOINT_KEY) : null;
