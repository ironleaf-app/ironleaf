// A font brought in as a data: address (Vite's "?inline"), to be put inside the file that is sent.
declare module '*.woff2?inline' {
  const url: string;
  export default url;
}
