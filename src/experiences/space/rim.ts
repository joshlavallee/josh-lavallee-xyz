import { Color, Vector3, type MeshStandardMaterial } from 'three'

/** Shared by every material that takes the rim light, so one change of colour reaches them all. */
export interface RimLight {
  glow: Color
  fire: Color
  /** Tints the faint light every surface has of its own. White in the visible view. */
  ambient: Color
  /** A second light, falling from the planet onto every surface whatever its colour. Black in the visible view; in infrared it turns the whole ship red. */
  heat: Color
}

/**
 * The planet's light on dark machinery: nothing on faces turned to the viewer, a thin bright edge on
 * faces seen side-on, strongest where they look up and to the right, with a trace of fire on faces
 * turned hard right or down to the left. With flat shading a whole facet lights at once, which gives
 * the crisp green edges of the frame without any lamps in the scene.
 */
export function addRimLight(material: MeshStandardMaterial, light: RimLight, strength: number, sharpness = 3, floor = 0, heatAllOver = 0) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uRimGlow = { value: light.glow }
    shader.uniforms.uRimFire = { value: light.fire }
    shader.uniforms.uRimAmbient = { value: light.ambient }
    shader.uniforms.uRimHeat = { value: light.heat }
    // Some of the heat, whichever way a face is turned: for things that would otherwise be seen only from their dark side.
    shader.uniforms.uRimHeatAllOver = { value: heatAllOver }
    shader.uniforms.uRimStrength = { value: strength }
    shader.uniforms.uRimSharpness = { value: sharpness }
    // A floor of the surface's own colour, standing in for starlight: dark greys stay grey, not black.
    shader.uniforms.uRimFloor = { value: floor }
    // The camera only sways, so directions fixed in view space are near enough fixed in the scene.
    shader.uniforms.uRimFrom = { value: new Vector3(0.45, 0.8, -0.4).normalize() }
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uRimGlow, uRimFire, uRimFrom, uRimAmbient, uRimHeat;\nuniform float uRimStrength, uRimSharpness, uRimFloor, uRimHeatAllOver;')
      .replace('#include <emissivemap_fragment>', /* glsl */ `#include <emissivemap_fragment>
        float rimEdge = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), uRimSharpness);
        float rimLit = 0.2 + 0.8 * saturate(dot(normal, uRimFrom) * 0.6 + 0.4);
        float rimFire = pow(saturate(max(dot(normal, vec3(0.97, 0.0, -0.24)), dot(normal, vec3(-0.7, -0.6, -0.39)))), 3.0);
        float heatFacing = saturate(dot(normal, uRimFrom) * 0.5 + 0.5);
        float heatLit = 0.05 + heatFacing * heatFacing * heatFacing * 1.5 + uRimHeatAllOver;
        float heatTaken = 0.55 + 0.45 * saturate(dot(diffuseColor.rgb, vec3(5.0)));
        totalEmissiveRadiance += mix(uRimGlow, uRimFire, rimFire * 0.5) * rimEdge * rimLit * uRimStrength + diffuseColor.rgb * uRimFloor * uRimAmbient + uRimHeat * heatLit * heatTaken;`)
  }
  // Materials differ only in uniform values, so they can share one compiled program.
  material.customProgramCacheKey = () => 'rim'
}
