import { describe, expect, test } from "bun:test"
import { readdirSync, readFileSync } from "node:fs"
import path from "node:path"

const root = path.resolve(import.meta.dir, "..")

describe("GitHub Actions workflows", () => {
  test("every uses: pin uses a valid 40-char commit SHA, or @master for a CI-class reusable workflow", () => {
    const workflowDir = path.join(root, ".github", "workflows")
    const files = readdirSync(workflowDir).filter((name) => name.endsWith(".yml") || name.endsWith(".yaml"))
    expect(files.length).toBeGreaterThan(0)
    // The organisation's CI-class reusable workflows are called at @master, protected by `.github`'s own required
    // `ci` check; release-class reusable workflows always pin a 40-char commit SHA.
    const ciClassReusable = /^we-the-rebel-alliance\/\.github\/\.github\/workflows\/reusable-(?!.*release)[A-Za-z0-9_-]+\.yml@master$/
    for (const file of files) {
      const content = readFileSync(path.join(workflowDir, file), "utf8")
      const matches = [...content.matchAll(/uses:\s*([^\s#]+)/g)]
      expect(matches.length).toBeGreaterThan(0)
      for (const [, ref] of matches) {
        if (ciClassReusable.test(ref)) continue
        expect(ref).toMatch(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+(?:\/[A-Za-z0-9_.-]+)*@[0-9a-f]{40}$/)
      }
    }
  })

  test("release.yml packages all brands, brand-guards both dists, attests, and verifies SHA256SUMS", () => {
    const releaseYml = readFileSync(path.join(root, ".github", "workflows", "release.yml"), "utf8")
    expect(releaseYml).toContain("node scripts/release.mjs")
    expect(releaseYml).toContain("--all")
    expect(releaseYml).toContain("node scripts/brand-guard.mjs --dist dist/normal --brand brands/normal.json")
    expect(releaseYml).toContain("node scripts/brand-guard.mjs --dist dist/acme --brand brands/acme.json")
    expect(releaseYml).toContain("${{ runner.temp }}/release/*.zip")
    expect(releaseYml).toContain("${{ runner.temp }}/release/*.tar.gz")
    expect(releaseYml).toContain("${{ runner.temp }}/release/*.json")
    expect(releaseYml).toContain("actions/download-artifact@9000827ccba6bdab643e8b6fd33ac0654aef8333")
    expect(releaseYml).toContain('--repo "$GITHUB_REPOSITORY"')
    expect(releaseYml).toContain("sha256sum --check SHA256SUMS")
  })
})
