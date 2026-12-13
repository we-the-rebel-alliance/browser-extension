import type { BrandProfile } from "../src/shared/brand"

export function extensionIdOf(key: string | undefined): string | undefined
export function loadBrand(brandFile: string, root?: string): BrandProfile & { readonly unpackedExtensionId: string }
export function buildThemeCss(brand: BrandProfile): string
