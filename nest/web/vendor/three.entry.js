// The parts of Three.js this page uses. To rebuild three.min.js:
//   npm install three@0.188.0 esbuild
//   npx esbuild nest/web/vendor/three.entry.js --bundle --minify --format=esm --outfile=nest/web/vendor/three.min.js
export {
  BufferAttribute, BufferGeometry, CanvasTexture, CapsuleGeometry, CatmullRomCurve3, Color, ConeGeometry, DirectionalLight,
  DoubleSide, ExtrudeGeometry, Group, HemisphereLight, InstancedMesh, LatheGeometry, Mesh, MeshBasicMaterial,
  MeshPhysicalMaterial, MeshStandardMaterial, NeutralToneMapping, Object3D, PCFShadowMap, PMREMGenerator, PerspectiveCamera,
  PlaneGeometry, Raycaster, RepeatWrapping, SRGBColorSpace, Scene, ShadowMaterial, Shape, SphereGeometry, SplineCurve,
  TorusGeometry, TubeGeometry, Vector2, Vector3, WebGLRenderer,
} from "three";
export { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
