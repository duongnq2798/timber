import { afterEach, describe, expect, it } from "vitest";
import * as THREE from "three";
import { getBuilding, p } from "@/lib/data/load";
import { POND_RAILING_HEIGHT } from "@/geometry/pond";
import { boxCorners, subjectBounds } from "@/scene/camera";
import {
  TOUR_COPY,
} from "@/lib/i18n/tour";
import {
  TOUR_LAST_INDEX,
  TOUR_STOPS,
  clampStop,
  effectiveFlightMs,
  factSourceUrl,
  nextStopIndex,
  previousStopIndex,
  stopAtTime,
  stopPose,
  stopPoseForViewport,
  totalTourMs,
  tourBand,
  tourFrameAction,
  tourTimeline,
  useTour,
  validateTour,
} from "@/lib/tour";
import { useView } from "@/lib/store";

afterEach(() => {
  if (useTour.getState().active) {
    useTour.getState().stop();
  }
});

describe("tour script", () => {
  it("cites only facts and eras that exist in the data", () => {
    expect(validateTour()).toEqual([]);
  });

  it("runs for about 60–75 seconds", () => {
    expect(totalTourMs()).toBeGreaterThanOrEqual(60_000);
    expect(totalTourMs()).toBeLessThanOrEqual(75_000);
  });

  it("has a positive hold and non-negative flight for every stop", () => {
    for (const stop of TOUR_STOPS) {
      expect(stop.holdMs).toBeGreaterThan(0);
      expect(stop.flightMs).toBeGreaterThanOrEqual(0);
    }
  });

  it("gives every stop a VI and EN title and a two-line caption", () => {
    for (const stop of TOUR_STOPS) {
      for (const lang of ["vi", "en"] as const) {
        const copy = TOUR_COPY[lang].stops[stop.id];
        expect(copy.title.length).toBeGreaterThan(0);
        expect(copy.caption.length).toBeGreaterThan(0);
        expect(copy.caption.length).toBeLessThanOrEqual(170);
      }
    }
  });

  it("resolves a source URL for a cited fact", () => {
    expect(factSourceUrl("F14")).toMatch(/^https?:\/\//);
    expect(factSourceUrl("F99")).toBeNull();
  });

  it("cites the support structure on the joinery stop", () => {
    const joinery = TOUR_STOPS.find((stop) => stop.id === "joinery");
    expect(joinery?.factIds).toEqual(
      expect.arrayContaining(["F06", "F22"]),
    );
  });
});

describe("tour timing", () => {
  it("lays the stops end to end", () => {
    const { entries, totalMs } = tourTimeline();
    expect(entries).toHaveLength(TOUR_STOPS.length);
    expect(entries[0].startMs).toBe(0);
    expect(entries[entries.length - 1].endMs).toBe(totalMs);
    for (let i = 1; i < entries.length; i += 1) {
      expect(entries[i].startMs).toBe(entries[i - 1].endMs);
    }
  });

  it("reports flight, hold and the last stop", () => {
    const first = stopAtTime(0);
    expect(first.index).toBe(0);
    expect(first.phase).toBe("hold");

    const second = tourTimeline().entries[1];
    expect(stopAtTime(second.poseMs).index).toBe(1);
    const midFlight = stopAtTime((second.startMs + second.poseMs) / 2);
    expect(midFlight.index).toBe(1);
    expect(midFlight.phase).toBe("flight");

    const last = stopAtTime(totalTourMs() - 1);
    expect(last.index).toBe(TOUR_LAST_INDEX);
    expect(last.phase).toBe("hold");
  });

  it("clamps stop navigation", () => {
    expect(clampStop(-3)).toBe(0);
    expect(clampStop(99)).toBe(TOUR_LAST_INDEX);
    expect(nextStopIndex(0)).toBe(1);
    expect(previousStopIndex(0)).toBe(0);
    expect(previousStopIndex(TOUR_LAST_INDEX)).toBe(TOUR_LAST_INDEX - 1);
  });

  it("cuts the flight under reduced motion", () => {
    expect(effectiveFlightMs(TOUR_STOPS[1], true)).toBe(0);
    expect(effectiveFlightMs(TOUR_STOPS[1], false)).toBe(
      TOUR_STOPS[1].flightMs,
    );
  });
});

describe("mobile band framing", () => {
  const width = 375;
  const height = 812;
  const band = tourBand(width, height);

  function projectSubject(
    stopId: Parameters<typeof stopPoseForViewport>[0],
    exploded: boolean,
  ): THREE.Vector3[] {
    const pose = stopPoseForViewport(stopId, width, height);
    const camera = new THREE.PerspectiveCamera(
      pose.fov,
      width / height,
      0.1,
      5000,
    );
    camera.position.set(...pose.position);
    camera.lookAt(new THREE.Vector3(...pose.target));
    camera.updateMatrixWorld(true);
    camera.updateProjectionMatrix();
    return boxCorners(subjectBounds(exploded)).map((corner) =>
      corner.clone().project(camera),
    );
  }

  it("sits between the header and the caption card, above the collapsed sheet", () => {
    expect(band.top).toBe(110);
    expect(band.bottom).toBeGreaterThan(band.top);
    // The tour collapses the mobile sheet to 150 px.
    expect(band.bottom).toBeLessThan(height - 150);
    expect(band.topNdc).toBeGreaterThan(band.bottomNdc);
    expect(band.heightFraction).toBeGreaterThan(0.4);
    expect(band.heightFraction).toBeLessThan(0.6);
  });

  it("fits the whole pagoda inside the band at 375x812", () => {
    for (const ndc of projectSubject("today", false)) {
      expect(ndc.y).toBeGreaterThanOrEqual(band.bottomNdc - 0.02);
      expect(ndc.y).toBeLessThanOrEqual(band.topNdc + 0.02);
      expect(Math.abs(ndc.x)).toBeLessThanOrEqual(0.95);
    }
  });

  it("fits the exploded stack inside the band at 375x812", () => {
    for (const ndc of projectSubject("joinery", true)) {
      expect(ndc.y).toBeGreaterThanOrEqual(band.bottomNdc - 0.02);
      expect(ndc.y).toBeLessThanOrEqual(band.topNdc + 0.02);
      expect(Math.abs(ndc.x)).toBeLessThanOrEqual(0.95);
    }
  });

  it("leaves desktop framing unchanged", () => {
    expect(stopPoseForViewport("today", 1280, 800)).toEqual(
      stopPose("today", 1.6),
    );
  });
});

describe("paused navigation", () => {
  const base = {
    active: true,
    flightMs: 2500,
    holdMs: 6000,
  };

  it("flies to a stop chosen while paused", () => {
    expect(
      tourFrameAction({
        ...base,
        playing: false,
        forceFlight: true,
        elapsedMs: 0,
      }),
    ).toBe("fly");
    expect(
      tourFrameAction({
        ...base,
        playing: false,
        forceFlight: true,
        elapsedMs: 1500,
      }),
    ).toBe("fly");
  });

  it("holds at the chosen stop while paused, without advancing", () => {
    expect(
      tourFrameAction({
        ...base,
        playing: false,
        forceFlight: true,
        elapsedMs: 2500,
      }),
    ).toBe("hold");
    // Once the forced flight is over, a paused tour freezes.
    expect(
      tourFrameAction({
        ...base,
        playing: false,
        forceFlight: false,
        elapsedMs: 9000,
      }),
    ).toBe("idle");
  });

  it("only advances the hold while playing", () => {
    expect(
      tourFrameAction({
        ...base,
        playing: true,
        forceFlight: false,
        elapsedMs: 9000,
      }),
    ).toBe("advance");
    expect(
      tourFrameAction({
        ...base,
        playing: false,
        forceFlight: false,
        elapsedMs: 9000,
      }),
    ).toBe("idle");
  });

  it("is idle when the tour is not active", () => {
    expect(
      tourFrameAction({
        ...base,
        active: false,
        playing: true,
        forceFlight: false,
        elapsedMs: 0,
      }),
    ).toBe("idle");
  });
});

describe("tour poses", () => {
  it("returns finite poses for landscape and portrait", () => {
    for (const aspect of [0.46, 1.6]) {
      for (const stop of TOUR_STOPS) {
        const pose = stopPose(stop.id, aspect);
        expect(pose.position).toHaveLength(3);
        expect(pose.target).toHaveLength(3);
        for (const value of [...pose.position, ...pose.target, pose.fov]) {
          expect(Number.isFinite(value)).toBe(true);
        }
        expect(pose.position[1]).toBeGreaterThan(0);
      }
    }
  });

  it("keeps the low pillar shot close and the wide shots further away", () => {
    const wide = stopPose("today", 1.6);
    const pillar = stopPose("pillar", 1.6);
    const distance = (pose: typeof wide): number =>
      Math.hypot(
        pose.position[0] - pose.target[0],
        pose.position[1] - pose.target[1],
        pose.position[2] - pose.target[2],
      );
    expect(distance(pillar)).toBeLessThan(distance(wide));
  });

  it("gives the closing shot its own wider pull-back", () => {
    const rebuilt = stopPose("rebuilt", 1.6);
    const today = stopPose("today", 1.6);
    const distance = (pose: typeof rebuilt): number =>
      Math.hypot(
        pose.position[0] - pose.target[0],
        pose.position[1] - pose.target[1],
        pose.position[2] - pose.target[2],
      );
    expect(distance(today)).toBeGreaterThan(distance(rebuilt) * 1.2);
  });

  it("keeps the pillar camera clear of every railing lantern", () => {
    const building = getBuilding();
    const half = p(building, "pond.side") / 2 - 0.15;
    const y = p(building, "pond.bankHeight") + POND_RAILING_HEIGHT + 0.16;
    const railing = [
      [-half, y, -half],
      [half, y, -half],
      [half, y, half],
      [-half, y, half],
      [-2.5, y, -half],
      [2.5, y, -half],
    ] as const;
    const pose = stopPose("pillar", 1.6);
    for (const lantern of railing) {
      const distance = Math.hypot(
        pose.position[0] - lantern[0],
        pose.position[1] - lantern[1],
        pose.position[2] - lantern[2],
      );
      expect(distance).toBeGreaterThan(3);
    }
  });
});

describe("tour state", () => {
  it("finishes the build, then restores the previous view on stop", () => {
    const view = useView.getState();
    view.setEra("destroyed");
    view.toggleExploded();
    view.selectPart("pillar");

    useTour.getState().start();
    expect(useTour.getState().active).toBe(true);
    expect(useView.getState().build.progress).toBe(1);
    // The first stop's cue is today, flat.
    expect(useView.getState().eraId).toBe("today");
    expect(useView.getState().exploded).toBe(false);

    useTour.getState().stop();
    expect(useTour.getState().active).toBe(false);
    expect(useView.getState().eraId).toBe("destroyed");
    expect(useView.getState().exploded).toBe(true);
    expect(useView.getState().selectedPart).toBe("pillar");
  });

  it("advances and stops at the end", () => {
    useTour.getState().start();
    useTour.getState().setIndex(TOUR_LAST_INDEX);
    useTour.getState().next();
    expect(useTour.getState().active).toBe(false);
  });
});
