import { register } from "node:module";

register(new URL("./test-server-only-loader.mjs", import.meta.url));
