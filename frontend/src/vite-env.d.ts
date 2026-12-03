/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Версия сборки (SHA коммита), задаётся при сборке образа web. */
  readonly VITE_RELEASE?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
