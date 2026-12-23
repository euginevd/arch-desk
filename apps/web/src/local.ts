// The demo's sign-in shows in a development build, or a local image built with
// VITE_LOCAL_SIGN_IN=true. The server refuses it anywhere but local too.
export const LOCAL_SIGN_IN = import.meta.env.DEV || import.meta.env.VITE_LOCAL_SIGN_IN === "true";

export const PROJECT_URL = import.meta.env.VITE_PROJECT_URL ?? "http://localhost:5172/";
