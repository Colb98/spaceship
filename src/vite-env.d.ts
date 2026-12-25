/// <reference types="vite/client" />

declare module '*.glb' {
  const url: string;
  export default url;
}

declare module '*.gltf' {
  const url: string;
  export default url;
}

declare module '*.env' {
  const url: string;
  export default url;
}

declare module '*.ktx2' {
  const url: string;
  export default url;
}
