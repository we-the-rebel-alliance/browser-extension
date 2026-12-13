export function buildBrand(
  brandFile: string,
  options?: { version?: string; out?: string },
): {
  brand: import("../src/shared/brand").BrandProfile & { readonly unpackedExtensionId: string }
  distRoot: string
  unpackedDir: string
  storeZip: string
  storeDir: string
}
