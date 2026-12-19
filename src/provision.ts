import { provisionPlugin } from "./config.js";

const [, , dataDir, folder] = process.argv;
if (!dataDir || !folder) throw new Error("The installer must provide the user data and plugin directories");
await provisionPlugin(dataDir, folder);
