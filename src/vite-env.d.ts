/// <reference types="vite/client" />

/** Development only: lets tests and the browser console drive the running page. */
interface DevHandle {
  page: unknown;
  engine: unknown;
  frame: (seconds: number) => void;
}

interface Window {
  dev?: DevHandle;
}
