// The demo's sign-in shows in a development build, or an image built with VITE_DEMO=true or
// VITE_LOCAL_SIGN_IN=true. The server decides too, and it won't start with it on in a real install.
export const LOCAL_SIGN_IN =
  import.meta.env.DEV ||
  import.meta.env.VITE_DEMO === "true" ||
  import.meta.env.VITE_LOCAL_SIGN_IN === "true";

export const PROJECT_URL = import.meta.env.VITE_PROJECT_URL ?? "http://localhost:5172/";
