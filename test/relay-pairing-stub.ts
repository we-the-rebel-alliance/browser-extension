import crypto from "node:crypto"
import fs from "node:fs"
import path from "node:path"

const CONTEXT = new TextDecoder().decode(
  new Uint8Array([
    111, 112, 101, 110, 99, 111, 100, 101, 45, 98, 114, 111, 119, 115, 101, 114, 45, 112, 97, 105, 114, 105, 110, 103, 45, 118, 51,
  ]),
)
const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"
const CODE_LENGTH = 8
const CODE_KEY_ITERATIONS = 100_000
const CODE_KEY_SALT = `${CONTEXT}|code`
const PAIRING_CODE_TTL_MS = 10 * 60_000
const MAX_PENDING_CODES = 5

const pairingCodesPath = (root: string) => path.join(root, "pairing-codes.json")
const browserTokensPath = (root: string) => path.join(root, "browser-tokens.json")
export const legacyPairingCodePath = (root: string) => path.join(root, "extension-pairing")

type PendingCodes = { codes: { key: string; expiresAt: number }[]; failures: number }
type BrowserPairing = { readonly token: string; readonly pairedAt: number }

export type HandshakeTranscript = {
  readonly port: number
  readonly extensionNonce: string
  readonly relayNonce: string
  readonly extensionKey: string
  readonly relayKey: string
}

function writeJson(file: string, value: unknown) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, JSON.stringify(value, null, 2) + "\n", { mode: 0o600 })
}

function readPendingCodes(root: string, now: number): PendingCodes {
  try {
    const value = JSON.parse(fs.readFileSync(pairingCodesPath(root), "utf8")) as Partial<PendingCodes>
    const codes = Array.isArray(value.codes)
      ? value.codes.filter((entry) => typeof entry?.key === "string" && typeof entry.expiresAt === "number" && entry.expiresAt >= now)
      : []
    return { codes, failures: typeof value.failures === "number" ? value.failures : 0 }
  } catch {
    return { codes: [], failures: 0 }
  }
}

export function pairingCodeKey(code: string): string {
  return crypto.pbkdf2Sync(code, CODE_KEY_SALT, CODE_KEY_ITERATIONS, 32, "sha256").toString("hex")
}

export function mintPairingCode(root: string): string {
  const now = Date.now()
  const code = Array.from(crypto.randomBytes(CODE_LENGTH), (byte) => CROCKFORD[byte & 31]!).join("")
  const pending = readPendingCodes(root, now)
  pending.codes.push({ key: pairingCodeKey(code), expiresAt: now + PAIRING_CODE_TTL_MS })
  writeJson(pairingCodesPath(root), { codes: pending.codes.slice(-MAX_PENDING_CODES), failures: 0 })
  return code
}

export function pendingPairingCodeKeys(root: string): string[] {
  return readPendingCodes(root, Date.now()).codes.map((entry) => entry.key)
}

export function consumePairingCode(key: string, root: string): void {
  const pending = readPendingCodes(root, Date.now())
  writeJson(pairingCodesPath(root), { codes: pending.codes.filter((entry) => entry.key !== key), failures: 0 })
}

export function readBrowserPairings(root: string): Record<string, BrowserPairing> {
  try {
    return JSON.parse(fs.readFileSync(browserTokensPath(root), "utf8")) as Record<string, BrowserPairing>
  } catch {
    return {}
  }
}

export function browserToken(key: string, root: string): string | undefined {
  return readBrowserPairings(root)[key]?.token
}

export function issueBrowserToken(key: string, root: string, now = Date.now(), token = crypto.randomBytes(32).toString("base64url")): string {
  const pairings = readBrowserPairings(root)
  writeJson(browserTokensPath(root), { ...pairings, [key]: { token, pairedAt: now } })
  return token
}

function pairingEndpoint(port: number): string {
  return `127.0.0.1:${port}/extension`
}

export function pairingProof(token: string, role: "relay" | "extension", port: number, ownNonce: string, peerNonce: string): string {
  return crypto.createHmac("sha256", token).update(`${CONTEXT}|${role}|${pairingEndpoint(port)}|${peerNonce}|${ownNonce}`).digest("base64url")
}

export function ecdhExchange(peerPublicKey: string): { readonly publicKey: string; readonly secret: Buffer } | undefined {
  const peer = Buffer.from(peerPublicKey, "base64url")
  if (peer.length !== 65 || peer[0] !== 4) return undefined
  const ecdh = crypto.createECDH("prime256v1")
  const publicKey = ecdh.generateKeys().toString("base64url")
  try {
    return { publicKey, secret: ecdh.computeSecret(peer) }
  } catch {
    return undefined
  }
}

export function pairingSessionKey(material: string, secret: Buffer, transcript: HandshakeTranscript): Buffer {
  return crypto
    .createHmac("sha256", material)
    .update(`${CONTEXT}|session|${pairingEndpoint(transcript.port)}|${transcript.extensionNonce}|${transcript.relayNonce}|${transcript.extensionKey}|${transcript.relayKey}|`)
    .update(secret)
    .digest()
}

export function sessionProof(sessionKey: Buffer, role: "relay" | "extension"): string {
  return crypto.createHmac("sha256", sessionKey).update(`${CONTEXT}|proof|${role}`).digest("base64url")
}

export function wrapToken(sessionKey: Buffer, token: string): string {
  const mask = crypto.createHmac("sha256", sessionKey).update(`${CONTEXT}|wrap`).digest()
  return Buffer.from(Buffer.from(token, "base64url").map((byte, index) => byte ^ mask[index]!)).toString("base64url")
}
