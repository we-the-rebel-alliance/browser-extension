export type ReleaseAssetDigest = {
  name: string
  bytes: number
  sha256: string
}

export type ReleaseAssetLink = ReleaseAssetDigest & {
  url: string
}

export type ReleaseBrandRecord = {
  id: string
  name: string
  unpackedExtensionId: string
  defaultPort: number
  zip: ReleaseAssetLink
  unpackedTarball: ReleaseAssetLink
  pin: ReleaseAssetLink
}

export type ReleaseManifest = {
  schema: 1
  repository: string | null
  tag: string
  version: string
  commit: string
  upstream: {
    repository: string
    tag: string
    commit: string
    treeSha256: string
    protocolVersion: number
    relayVersion: string | null
  }
  brands: Record<string, ReleaseBrandRecord>
  assets: ReleaseAssetDigest[]
}

export function packageRelease(options: {
  all?: boolean
  brand?: string
  primary?: string
  tag?: string
  repository?: string
  commit?: string
  out: string
  distDir?: string
  "dry-run"?: boolean
}): {
  outDir: string
  assetNames: string[]
  sums: string
  manifest: ReleaseManifest
  brands: Record<string, ReleaseBrandRecord>
}
