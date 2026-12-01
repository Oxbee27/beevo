import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  decryptGmailRefreshToken,
  encryptGmailRefreshToken,
} from "../src/utils/gmail-token-encryption.js";

const ENV_KEY = "GMAIL_TOKEN_ENCRYPTION_KEY";
const ORIGINAL_KEY = process.env[ENV_KEY];

const TEST_KEY = "0123456789abcdef".repeat(4);
const TEST_TOKEN = "test-google-gmail-refresh-token";

describe("Gmail refresh token encryption", () => {
  beforeEach(() => {
    process.env[ENV_KEY] = TEST_KEY;
  });

  afterEach(() => {
    if (ORIGINAL_KEY === undefined) {
      delete process.env[ENV_KEY];
    } else {
      process.env[ENV_KEY] = ORIGINAL_KEY;
    }
  });

  it("encrypts a refresh token without exposing its plaintext", () => {
    const encrypted = encryptGmailRefreshToken(TEST_TOKEN);

    expect(encrypted.refreshTokenCiphertext).not.toBe(TEST_TOKEN);
    expect(encrypted.refreshTokenCiphertext).not.toContain(TEST_TOKEN);
    expect(encrypted.refreshTokenIv).toBeTruthy();
    expect(encrypted.refreshTokenAuthTag).toBeTruthy();
    expect(encrypted.encryptionKeyVersion).toBe(1);
  });

  it("decrypts an encrypted refresh token", () => {
    const encrypted = encryptGmailRefreshToken(TEST_TOKEN);

    expect(decryptGmailRefreshToken(encrypted)).toBe(TEST_TOKEN);
  });

  it("uses a new random IV for each encryption", () => {
    const first = encryptGmailRefreshToken(TEST_TOKEN);
    const second = encryptGmailRefreshToken(TEST_TOKEN);

    expect(first.refreshTokenIv).not.toBe(second.refreshTokenIv);
    expect(first.refreshTokenCiphertext).not.toBe(
      second.refreshTokenCiphertext,
    );
    expect(decryptGmailRefreshToken(first)).toBe(TEST_TOKEN);
    expect(decryptGmailRefreshToken(second)).toBe(TEST_TOKEN);
  });

  it("rejects an empty refresh token", () => {
    expect(() => encryptGmailRefreshToken("")).toThrow(
      "A valid Gmail refresh token is required.",
    );
  });

  it("rejects a missing encryption key", () => {
    delete process.env[ENV_KEY];

    expect(() => encryptGmailRefreshToken(TEST_TOKEN)).toThrow(
      "Gmail token encryption key must contain exactly 64 hexadecimal characters.",
    );
  });

  it("rejects a malformed encryption key", () => {
    process.env[ENV_KEY] = "invalid-key";

    expect(() => encryptGmailRefreshToken(TEST_TOKEN)).toThrow(
      "Gmail token encryption key must contain exactly 64 hexadecimal characters.",
    );
  });

  it("rejects a token encrypted with another key", () => {
    const encrypted = encryptGmailRefreshToken(TEST_TOKEN);
    process.env[ENV_KEY] = "abcdef0123456789".repeat(4);

    expect(() => decryptGmailRefreshToken(encrypted)).toThrow();
  });

  it("rejects tampered ciphertext", () => {
    const encrypted = encryptGmailRefreshToken(TEST_TOKEN);
    const tampered = {
      ...encrypted,
      refreshTokenCiphertext: Buffer.from(
        encrypted.refreshTokenCiphertext,
        "base64",
      )
        .map((byte, index) => (index === 0 ? byte ^ 1 : byte))
        .toString("base64"),
    };

    expect(() => decryptGmailRefreshToken(tampered)).toThrow();
  });

  it("rejects tampered authentication tags", () => {
    const encrypted = encryptGmailRefreshToken(TEST_TOKEN);
    const tampered = {
      ...encrypted,
      refreshTokenAuthTag: Buffer.alloc(16, 0).toString("base64"),
    };

    expect(() => decryptGmailRefreshToken(tampered)).toThrow();
  });

  it("rejects unsupported encryption key versions", () => {
    const encrypted = encryptGmailRefreshToken(TEST_TOKEN);

    expect(() =>
      decryptGmailRefreshToken({
        ...encrypted,
        encryptionKeyVersion: 2,
      }),
    ).toThrow("Invalid encrypted Gmail token data.");
  });

  it("rejects malformed encrypted data", () => {
    expect(() =>
      decryptGmailRefreshToken({
        refreshTokenCiphertext: "invalid",
        refreshTokenIv: "invalid",
        refreshTokenAuthTag: "invalid",
      }),
    ).toThrow("Invalid encrypted Gmail token data.");
  });
});
