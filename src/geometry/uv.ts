import * as THREE from "three";

/**
 * UV alignment for the lim-wood grain, applied directly on geometry buffers.
 *
 * Poly Haven `rough_wood` has its fibre running along the image **V** axis, so
 * every timber member must map its long axis to V. The fixes live here and are
 * applied per geometry — never by rotating the shared texture — because the
 * same material covers X, Y and Z beams, curved tubes, lathe profiles and
 * extruded brackets. UVs are scaled to physical metres at 0.8 m per repeat.
 */

/** Metres of real timber covered by one UV repeat. */
export const UV_TILE_METRES = 0.8;

export type UVAxis = 0 | 1 | 2;
type Axis = UVAxis;

/**
 * Rewrite a BoxGeometry's UVs from local positions and per-face normals:
 * V always runs along the member's long axis L, U across the in-plane axis P.
 * `forceLongAxis` overrides L (the square floor deck forces X).
 */
export function alignBoxUV<T extends THREE.BufferGeometry>(
  geometry: T,
  tile: number = UV_TILE_METRES,
  forceLongAxis?: UVAxis,
): T {
  const pos = geometry.attributes.position;
  const nor = geometry.attributes.normal;
  const uv = geometry.attributes.uv as THREE.BufferAttribute | undefined;
  if (pos === undefined || nor === undefined || uv === undefined) {
    return geometry;
  }
  geometry.computeBoundingBox();
  const box = geometry.boundingBox;
  if (box === null) {
    return geometry;
  }
  const size = box.getSize(new THREE.Vector3());
  const dims = [size.x, size.y, size.z];
  let longAxis: Axis;
  if (forceLongAxis !== undefined) {
    longAxis = forceLongAxis;
  } else {
    const max = Math.max(...dims);
    const sorted = [...dims].sort((a, b) => b - a);
    if (sorted[0] - sorted[1] < sorted[0] * 0.01) {
      longAxis = 0;
    } else {
      longAxis = dims.indexOf(max) as Axis;
    }
  }

  for (let k = 0; k < pos.count; k += 1) {
    const nx = Math.abs(nor.getX(k));
    const ny = Math.abs(nor.getY(k));
    const nz = Math.abs(nor.getZ(k));
    const normalAxis: Axis = nx >= ny && nx >= nz ? 0 : ny >= nz ? 1 : 2;
    let planeAxis: Axis = 0;
    for (const axis of [0, 1, 2] as Axis[]) {
      if (axis !== normalAxis && axis !== longAxis) {
        planeAxis = axis;
        break;
      }
    }
    const p = [pos.getX(k), pos.getY(k), pos.getZ(k)];
    uv.setXY(k, p[planeAxis] / tile, p[longAxis] / tile);
  }
  uv.needsUpdate = true;
  return geometry;
}


/**
 * Physical metre scaling for non-wood boxes (stone, plaster, brick, glazed
 * panels): keep V vertical on every side face so vertical rain streaks in the
 * plaster map run down the walls, and U along the wall's length. Top and
 * bottom faces map X/Z.
 */
export function alignBoxFacesUV<T extends THREE.BufferGeometry>(
  geometry: T,
  tile: number = UV_TILE_METRES,
): T {
  const pos = geometry.attributes.position;
  const nor = geometry.attributes.normal;
  const uv = geometry.attributes.uv as THREE.BufferAttribute | undefined;
  if (pos === undefined || nor === undefined || uv === undefined) {
    return geometry;
  }
  for (let k = 0; k < pos.count; k += 1) {
    const nx = Math.abs(nor.getX(k));
    const ny = Math.abs(nor.getY(k));
    const nz = Math.abs(nor.getZ(k));
    const normalAxis: Axis = nx >= ny && nx >= nz ? 0 : ny >= nz ? 1 : 2;
    const p = [pos.getX(k), pos.getY(k), pos.getZ(k)];
    if (normalAxis === 1) {
      uv.setXY(k, p[0] / tile, p[2] / tile);
    } else if (normalAxis === 0) {
      uv.setXY(k, p[2] / tile, p[1] / tile);
    } else {
      uv.setXY(k, p[0] / tile, p[1] / tile);
    }
  }
  uv.needsUpdate = true;
  return geometry;
}

/**
 * TubeGeometry writes U along the tube length and V around the circumference.
 * Swap them so V runs along the member, then scale both to metres.
 */
export function alignTubeUV<T extends THREE.BufferGeometry>(
  geometry: T,
  length: number,
  radius: number,
  tile: number = UV_TILE_METRES,
): T {
  const uv = geometry.attributes.uv as THREE.BufferAttribute | undefined;
  if (uv === undefined) {
    return geometry;
  }
  const circumference = 2 * Math.PI * radius;
  for (let k = 0; k < uv.count; k += 1) {
    const u = uv.getX(k);
    const v = uv.getY(k);
    uv.setXY(k, v * (circumference / tile), u * (length / tile));
  }
  uv.needsUpdate = true;
  return geometry;
}

/**
 * CylinderGeometry already has U around the circumference and V along the
 * height; scale both to physical metres.
 */
export function scaleCylinderUV<T extends THREE.BufferGeometry>(
  geometry: T,
  radius: number,
  height: number,
  tile: number = UV_TILE_METRES,
): T {
  return scaleUV(
    geometry,
    (2 * Math.PI * radius) / tile,
    height / tile,
  );
}

/**
 * LatheGeometry has U around the revolution and V along the vertical profile;
 * scale U by the largest circumference and V by the profile height.
 */
export function alignLatheUV<T extends THREE.BufferGeometry>(
  geometry: T,
  maxRadius: number,
  height: number,
  tile: number = UV_TILE_METRES,
): T {
  return scaleUV(
    geometry,
    (2 * Math.PI * maxRadius) / tile,
    height / tile,
  );
}

/**
 * ExtrudeGeometry UVs are raw metre shape coordinates. Remap from the local
 * position so the grain runs along the bracket arm (+x).
 */
export function alignBracketUV<T extends THREE.BufferGeometry>(
  geometry: T,
  tile: number = UV_TILE_METRES,
): T {
  const pos = geometry.attributes.position;
  const uv = geometry.attributes.uv as THREE.BufferAttribute | undefined;
  if (pos === undefined || uv === undefined) {
    return geometry;
  }
  for (let k = 0; k < pos.count; k += 1) {
    uv.setXY(
      k,
      (pos.getY(k) + pos.getZ(k)) / tile,
      pos.getX(k) / tile,
    );
  }
  uv.needsUpdate = true;
  return geometry;
}

/**
 * Planar metre UVs for extruded shapes (medallions, flames, dragons): map
 * local (x, y) to metres at `tile` metres per repeat, optionally pre-scaled by
 * the mesh scale the shape is drawn at. V stays vertical so the plaster rain
 * streaks run down the piece instead of stretching across it.
 */
export function alignPlanarUV<T extends THREE.BufferGeometry>(
  geometry: T,
  tile: number = UV_TILE_METRES,
  scaleX = 1,
  scaleY = 1,
): T {
  const pos = geometry.attributes.position;
  const uv = geometry.attributes.uv as THREE.BufferAttribute | undefined;
  if (pos === undefined || uv === undefined) {
    return geometry;
  }
  for (let k = 0; k < pos.count; k += 1) {
    uv.setXY(k, (pos.getX(k) * scaleX) / tile, (pos.getY(k) * scaleY) / tile);
  }
  uv.needsUpdate = true;
  return geometry;
}

/** Scale both UV axes of a roof surface (U along the eave, V up the slope). */
export function scaleRoofSurfaceUV<T extends THREE.BufferGeometry>(
  geometry: T,
  eaveWidth: number,
  slopeLength: number,
  tile: number = UV_TILE_METRES,
): T {
  return scaleUV(geometry, eaveWidth / tile, slopeLength / tile);
}

function scaleUV<T extends THREE.BufferGeometry>(
  geometry: T,
  uScale: number,
  vScale: number,
): T {
  const uv = geometry.attributes.uv as THREE.BufferAttribute | undefined;
  if (uv === undefined) {
    return geometry;
  }
  for (let k = 0; k < uv.count; k += 1) {
    uv.setXY(k, uv.getX(k) * uScale, uv.getY(k) * vScale);
  }
  uv.needsUpdate = true;
  return geometry;
}
