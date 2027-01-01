/** where the land's file is (vite.config.ts makes it); '' while developing: then the land is worked out in the browser */
declare module 'virtual:land' {
  const url: string;
  export default url;
}
