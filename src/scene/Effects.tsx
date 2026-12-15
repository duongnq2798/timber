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

/**
 * Neutral tone mapping keeps the scene's own colour instead of AgX's grey
 * roll-off; exposure stays at 1.0 and the grade does the warm/cool work.
 */
export const EXPOSURE = 1.0;

/**
 * The "Nắng sớm" grade: soft half-resolution ambient occlusion, a restrained
 * bloom on the sun and highlights, neutral tone mapping (AgX greys the whole
 * frame, sky included), a gentle warm/cool push (+0.10 saturation, +0.08
 * contrast), a vignette and SMAA. The low tier drops AO and bloom but keeps
 * the cheap grade and anti-aliasing so the scene stays fluid.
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
      <ToneMapping mode={ToneMappingMode.NEUTRAL} />
      <HueSaturation hue={-0.01} saturation={0.1} />
      <BrightnessContrast brightness={0} contrast={0.08} />
      <Vignette offset={0.3} darkness={0.4} />
      <SMAA />
    </EffectComposer>
  );
}
