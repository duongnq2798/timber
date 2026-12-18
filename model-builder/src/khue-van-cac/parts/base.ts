import { WOOD_LIGHT, WOOD_MID, fmt } from "../../load-data";
import { KVC_PAVING_THICKNESS, type KvcDimensions } from "../data";
import { CORNER_SIGNS, slab, type KvcPart } from "../script";

/** Inset of the brick paving from the plinth edge (a stone kerb shows around it). */
export const PAVING_INSET = 0.05;
/** Stone base block (chân tảng) under each pillar: projection and height. */
export const PILLAR_BASE_PROJECTION = 0.06;
export const PILLAR_BASE_HEIGHT = 0.2;
/** Raised plaster bands (gờ) near the top and bottom of every pillar shaft. */
export const PILLAR_BAND_PROJECTION = 0.03;
export const PILLAR_BAND_HEIGHT = 0.08;
/** Recessed carved panel on each pillar face (cloud reliefs). */
export const PILLAR_PANEL_MARGIN = 0.12;
export const PILLAR_PANEL_DEPTH = 0.02;
/** Plaster capital on each pillar head under the red beams. */
export const CAPITAL_PROJECTION = 0.05;
export const CAPITAL_HEIGHT = 0.12;
export const BEAM_WIDTH = 0.3;
export const JOIST_WIDTH = 0.24;
/** Carved fascia (diềm) around the gallery floor edge. */
export const FASCIA_PROJECTION = 0.02;
export const FASCIA_HEIGHT = 0.15;
/** Overlap that welds members of one part into a single shell. */
export const WELD = 0.01;

/** Raised brick-paved base with three stone steps at both ends of the main axis. */
export function plinthPart(d: KvcDimensions): KvcPart {
  const side = 2 * d.planHalf;
  const core = d.plinthTop - KVC_PAVING_THICKNESS;
  const steps = [-1, 1].flatMap((sy) =>
    Array.from({ length: d.stepsCount }, (_, i) => {
      const depth = d.stepTread * (d.stepsCount - i) + WELD;
      const y = sy * (d.planHalf + depth / 2 - WELD);
      return slab(d.stepsWidth, depth, 0, y, 0, d.stepRiser * (i + 1));
    }),
  );
  return {
    name: "plinth",
    tone: WOOD_LIGHT,
    pieces: [
      {
        material: "limestone",
        comment: "Stone plinth core and the three-step flights on the -y and +y axis.",
        members: [slab(side, side, 0, 0, 0, core), ...steps],
      },
      {
        material: "brick_tread",
        comment: "Bát Tràng brick paving on top of the plinth.",
        members: [
          slab(side - 2 * PAVING_INSET, side - 2 * PAVING_INSET, 0, 0, core - WELD, d.plinthTop),
        ],
      },
    ],
  };
}

function pillarShaft(d: KvcDimensions, x: number, y: number): string {
  const w = d.pillarWidth;
  const z0 = d.plinthTop + PILLAR_BASE_HEIGHT - WELD;
  const panelH = d.pillarTop - z0 - 2 * (PILLAR_BAND_HEIGHT + PILLAR_PANEL_MARGIN);
  const panelW = w - 2 * PILLAR_PANEL_MARGIN;
  const zc = (z0 + d.pillarTop) / 2;
  const off = w / 2;
  const cuts = [
    slab(panelW, 2 * PILLAR_PANEL_DEPTH, x, y - off, zc - panelH / 2, zc + panelH / 2),
    slab(panelW, 2 * PILLAR_PANEL_DEPTH, x, y + off, zc - panelH / 2, zc + panelH / 2),
    slab(2 * PILLAR_PANEL_DEPTH, panelW, x - off, y, zc - panelH / 2, zc + panelH / 2),
    slab(2 * PILLAR_PANEL_DEPTH, panelW, x + off, y, zc - panelH / 2, zc + panelH / 2),
  ];
  return `${slab(w, w, x, y, z0, d.pillarTop)} | ${cuts.map((cut) => `cut(${cut})`).join(" | ")}`;
}

/** Four square brick pillars: stone base, carved plaster shaft and moulded bands. */
export function pillarsPart(d: KvcDimensions): KvcPart {
  const c = d.pillarCentre;
  const w = d.pillarWidth;
  const at = CORNER_SIGNS.map(([sx, sy]) => [sx * c, sy * c] as const);
  const band = w + 2 * PILLAR_BAND_PROJECTION;
  const base = w + 2 * PILLAR_BASE_PROJECTION;
  const lowBand = d.plinthTop + PILLAR_BASE_HEIGHT - WELD;
  const highBand = d.pillarTop - PILLAR_BAND_HEIGHT - 0.25;
  return {
    name: "pillars",
    tone: WOOD_LIGHT,
    pieces: [
      {
        material: "limestone",
        comment: "Blue-stone base blocks (chân tảng) on the paving.",
        members: at.map(([x, y]) =>
          slab(base, base, x, y, d.plinthTop, d.plinthTop + PILLAR_BASE_HEIGHT),
        ),
      },
      {
        material: "lime_plaster",
        comment: "Lime-plastered brick shafts with recessed carved panels and raised bands.",
        members: [
          ...at.map(([x, y]) => pillarShaft(d, x, y)),
          ...at.flatMap(([x, y]) => [
            slab(band, band, x, y, lowBand, lowBand + PILLAR_BAND_HEIGHT),
            slab(band, band, x, y, highBand, highBand + PILLAR_BAND_HEIGHT),
          ]),
        ],
      },
    ],
  };
}

/** Plaster capitals on the pillar heads and the red ring beams and joists above. */
export function lowerBeamsPart(d: KvcDimensions): KvcPart {
  const c = d.pillarCentre;
  const cap = d.pillarWidth + 2 * CAPITAL_PROJECTION;
  const capTop = d.pillarTop + CAPITAL_HEIGHT;
  const span = d.pillarSpan;
  const z0 = capTop - WELD;
  return {
    name: "lowerBeams",
    tone: WOOD_MID,
    pieces: [
      {
        material: "lime_plaster",
        comment: "Moulded plaster capitals on the four pillar heads.",
        members: CORNER_SIGNS.map(([sx, sy]) =>
          slab(cap, cap, sx * c, sy * c, d.pillarTop, capTop),
        ),
      },
      {
        material: "lacquer_red",
        comment: "Red ring beams over the pillars and two cross joists under the gallery.",
        members: [
          slab(span, BEAM_WIDTH, 0, -c, z0, d.beamsTop),
          slab(span, BEAM_WIDTH, 0, c, z0, d.beamsTop),
          slab(BEAM_WIDTH, span, -c, 0, z0, d.beamsTop),
          slab(BEAM_WIDTH, span, c, 0, z0, d.beamsTop),
          slab(span, JOIST_WIDTH, 0, 0, z0, d.beamsTop),
          slab(JOIST_WIDTH, span, 0, 0, z0, d.beamsTop),
        ],
      },
    ],
  };
}

/** Square timber gallery floor with its carved fascia band. */
export function galleryFloorPart(d: KvcDimensions): KvcPart {
  const side = 2 * d.galleryHalf;
  const fascia = side + 2 * FASCIA_PROJECTION;
  return {
    name: "galleryFloor",
    tone: WOOD_MID,
    pieces: [
      {
        material: "lim_wood",
        comment: `Gallery deck (${fmt(side)} m square) and its carved fascia (diềm).`,
        members: [
          slab(side, side, 0, 0, d.beamsTop, d.galleryTop),
          slab(fascia, fascia, 0, 0, d.beamsTop, d.beamsTop + FASCIA_HEIGHT),
        ],
      },
    ],
  };
}
