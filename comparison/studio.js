import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import * as T from "three";

// Preview fit in millimeters. Replace the nominal bounds with specimen measurements when available.
const fit = [
  ["Coat", "coat", [572, 664, 270], [0, 1201, 0]],
  ["Trousers", "trousers", [340, 950, 217], [0, 544, 0]],
  ["Garrison cap", "garrison", [165, 103, 211], [0, 1741, 0]],
  ["Service cap", "service", [217, 112, 254], [0, 1745, 12]],
  ["Shoes", "oxford", [111, 101, 288], [80, 51, 42]],
  ["Mannequin", "rigged", [520, 1768, 239], [0, 884, 0]],
];
export async function loadStudio(parts, onPart) {
  const draco = new DRACOLoader().setDecoderPath("./draco/");
  const loader = new GLTFLoader()
    .setMeshoptDecoder(MeshoptDecoder)
    .setDRACOLoader(draco);
  try {
    for (const [name, file, size, center] of fit) {
      const gltf = await loader.loadAsync(file === "garrison" ? "/models/studio-first-garrison.glb" : "./studio/" + file + ".glb");
      const model = new T.Group();
      const yaw = { "Garrison cap": 0, Shoes: -131.36 };
      gltf.scene.rotation.y = T.MathUtils.degToRad(yaw[name] ?? -90);
      model.add(gltf.scene);
      const bounds = new T.Box3().setFromObject(model, name === "Shoes" || name === "Mannequin"),
        extent = bounds.getSize(new T.Vector3()),
        mid = bounds.getCenter(new T.Vector3());
      const group = new T.Group();
      group.scale.set(
        size[0] / extent.x,
        size[1] / extent.y,
        size[2] / extent.z
      );
      model.position.sub(mid);
      group.add(model);
      group.position.fromArray(center);
      parts[name].clear();
      parts[name].add(group);
      if (name === "Shoes") {
        const opposite = group.clone();
        opposite.scale.x *= -1;
        opposite.position.x *= -1;
        parts[name].add(opposite);
      }
      parts[name].updateMatrixWorld(true);
      onPart(name);
    }
  } finally {
    draco.dispose();
  }
}



