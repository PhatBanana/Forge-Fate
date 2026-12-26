/** §274: three ships this file and `@types/three` does not describe it. The two calls `miniFile.ts` makes. */
declare module 'three/examples/jsm/libs/meshopt_simplifier.module.js' {
  export const MeshoptSimplifier: {
    ready: Promise<void>;
    /** The new index list, and how far the shape moved. */
    simplifyWithAttributes(
      index: Uint32Array, places: Float32Array, placesStride: number,
      attributes: Float32Array, attributesStride: number, weights: number[],
      locked: Uint8Array | null, most: number, error: number, flags?: 'Prune'[],
    ): [Uint32Array<ArrayBuffer>, number];
    simplifySloppy(
      index: Uint32Array, places: Float32Array, placesStride: number,
      locked: Uint8Array | null, most: number, error: number,
    ): [Uint32Array<ArrayBuffer>, number];
  };
}
