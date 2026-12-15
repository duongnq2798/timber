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
import { aoEnabled, type Tier } from "./quality";

/**
 * Neutral tone mapping keeps the scene's own colour instead of AgX's grey
 * roll-off; exposure stays at 1.0 and the grade does the warm/cool work.
 */
export const EXPOSURE = 1.0;

/**
 * The "Đêm rằm" grade: half-resolution ambient occlusion on the high tier, a
 * strong mipmap bloom that carries the lanterns and the moon, neutral tone
 * mapping at exposure 1.0, a light warm/cool push and a vignette that sinks
 * the edges into the night. Bloom stays on both tiers — it is the lantern
 * effect — while AO is dropped on the low tier.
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
      <Bloom
        luminanceThreshold={0.8}
        luminanceSmoothing={0.2}
        intensity={0.9}
        mipmapBlur
      />
      <ToneMapping mode={ToneMappingMode.NEUTRAL} />
      <HueSaturation hue={0} saturation={0.12} />
      <BrightnessContrast brightness={0} contrast={0.08} />
      <Vignette offset={0.25} darkness={0.55} />
      <SMAA />
    </EffectComposer>
  );
}
