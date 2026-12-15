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
 * The "Nắng sớm" grade: soft ambient occlusion, a restrained bloom on the sun
 * and highlights, AgX tone mapping, a gentle warm-shadow/cool-light push, a
 * vignette and SMAA. The low tier drops the expensive AO pass but keeps the
 * cheap grade and anti-aliasing.
 */
export function Effects({ tier }: { tier: Tier }): JSX.Element {
  return (
    <EffectComposer multisampling={0} enableNormalPass={false}>
      {aoEnabled(tier) ? (
        <N8AO
          aoRadius={1.4}
          intensity={1.8}
          distanceFalloff={1.2}
          quality="performance"
          halfRes
        />
      ) : null}
      <Bloom
        luminanceThreshold={0.9}
        luminanceSmoothing={0.2}
        intensity={0.25}
        mipmapBlur
      />
      <ToneMapping mode={ToneMappingMode.AGX} />
      <HueSaturation hue={-0.01} saturation={0.06} />
      <BrightnessContrast brightness={0.01} contrast={0.08} />
      <Vignette offset={0.3} darkness={0.45} />
      <SMAA />
    </EffectComposer>
  );
}
