"use client";

import type { JSX } from "react";
import {
  Bloom,
  BrightnessContrast,
  EffectComposer,
  HueSaturation,
  N8AO,
  SMAA,
  ToneMapping,
  Vignette,
} from "@react-three/postprocessing";
import { ToneMappingMode } from "postprocessing";
import { aoEnabled, bloomEnabled, type Tier } from "./quality";

/** A touch more exposure so the golden morning reads bright, not washed out. */
export const EXPOSURE = 1.18;

/**
 * The "Nắng sớm" grade: soft half-resolution ambient occlusion, a restrained
 * bloom on the sun and highlights, AgX tone mapping at a raised exposure, a
 * saturated warm/cool push (+0.15 saturation, +0.08 contrast), a vignette and
 * SMAA. The low tier drops AO and bloom but keeps the cheap grade and
 * anti-aliasing so the scene stays fluid.
 */
export function Effects({ tier }: { tier: Tier }): JSX.Element {
  return (
    <EffectComposer multisampling={0} enableNormalPass={false}>
      {aoEnabled(tier) ? (
        <N8AO
          aoRadius={1.5}
          intensity={1.7}
          distanceFalloff={1.0}
          quality="performance"
          halfRes
        />
      ) : null}
      {bloomEnabled(tier) ? (
        <Bloom
          luminanceThreshold={0.85}
          luminanceSmoothing={0.25}
          intensity={0.35}
          mipmapBlur
        />
      ) : null}
      <ToneMapping mode={ToneMappingMode.AGX} />
      <HueSaturation hue={-0.01} saturation={0.2} />
      <BrightnessContrast brightness={0.02} contrast={0.12} />
      <Vignette offset={0.3} darkness={0.4} />
      <SMAA />
    </EffectComposer>
  );
}
