import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
} from "node:crypto";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;
const AUTH_TAG_LENGTH = 16;
const KEY_VERSION = 1;

function getEncryptionKey() {
  const configuredKey = process.env.GMAIL_TOKEN_ENCRYPTION_KEY;

  if (
    typeof configuredKey !== "string" ||
    !/^[a-fA-F0-9]{64}$/.test(configuredKey)
  ) {
    throw new Error(
      "Gmail token encryption key must contain exactly 64 hexadecimal characters.",
    );
  }

  return Buffer.from(configuredKey, "hex");
}

export function encryptGmailRefreshToken(refreshToken) {
  if (typeof refreshToken !== "string" || !refreshToken.trim()) {
    throw new Error("A valid Gmail refresh token is required.");
  }

  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, getEncryptionKey(), iv);
  const ciphertext = Buffer.concat([
    cipher.update(refreshToken, "utf8"),
    cipher.final(),
  ]);

  return {
    refreshTokenCiphertext: ciphertext.toString("base64"),
    refreshTokenIv: iv.toString("base64"),
    refreshTokenAuthTag: cipher.getAuthTag().toString("base64"),
    encryptionKeyVersion: KEY_VERSION,
  };
}

export function decryptGmailRefreshToken({
  refreshTokenCiphertext,
  refreshTokenIv,
  refreshTokenAuthTag,
  encryptionKeyVersion = KEY_VERSION,
}) {
  if (
    encryptionKeyVersion !== KEY_VERSION ||
    typeof refreshTokenCiphertext !== "string" ||
    typeof refreshTokenIv !== "string" ||
    typeof refreshTokenAuthTag !== "string"
  ) {
    throw new Error("Invalid encrypted Gmail token data.");
  }

  const iv = Buffer.from(refreshTokenIv, "base64");
  const authTag = Buffer.from(refreshTokenAuthTag, "base64");
  const ciphertext = Buffer.from(refreshTokenCiphertext, "base64");

  if (
    iv.length !== IV_LENGTH ||
    authTag.length !== AUTH_TAG_LENGTH ||
    ciphertext.length === 0
  ) {
    throw new Error("Invalid encrypted Gmail token data.");
  }

  const decipher = createDecipheriv(ALGORITHM, getEncryptionKey(), iv);
  decipher.setAuthTag(authTag);

  return Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]).toString("utf8");
}
