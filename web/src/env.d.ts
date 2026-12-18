interface ImportMetaEnv {
  readonly PUBLIC_UMAMI_SRC?: string;
  readonly PUBLIC_UMAMI_WEBSITE_ID?: string;
  readonly PUBLIC_UMAMI_RECORDER?: string;
}

declare module "*?own" {
  export const enhance: (form: HTMLFormElement, fetchFn?: typeof fetch) => void;
}
