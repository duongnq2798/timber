# Reference crops

Each crop is taken straight from the real Chùa Một Cột photograph
(`timber/docs/real-chua-mot-cot-reference.jpg`, 809×680) by
`scripts/crop-refs.ts` (`make ref-crops`). Boxes are `[left, top, width, height]`
in source pixels and avoid harsh shadows and foreground clutter.

| File | Box | What it covers |
|---|---|---|
| `lim_wood.jpg` | 450, 298, 100×140 | Dark aged lim timber post, tie beam and diagonal strut under the pavilion floor. |
| `lime_plaster.jpg` | 325, 385, 110×110 | Weathered lime-plaster face of the stair base wall with rain streaks. |
| `terracotta_tile.jpg` | 350, 142, 105×68 | Frontal field of old terracotta roof tiles on the left roof slope. |
| `limestone.jpg` | 765, 556, 42×62 | Grey limestone body of the pond-corner pillar below the lotus finial. |
| `glazed_green.jpg` | 545, 583, 115×68 | Two green-glazed ventilation bricks and their frame around the pond balustrade. |
| `brick_tread.jpg` | 220, 335, 95×75 | Red-brown brick stair treads with pale mortar lines, upper flight. |

`glazed_green.jpg` is also the photo source of the `glazed_green` material
(`kind: photo-crop` in `materials.yaml`): `calibrate.ts` resizes it, delight-clamps
and Lab-calibrates it, then derives its normal, soft AO and roughness maps.

The evaluation gate 5 compares the mean CIE Lab of each calibrated albedo with
`ref-crops/<id>.jpg` (or the `targetLab` declared in `materials.yaml` when a crop
is absent). Re-run `make ref-crops` after changing a box.
