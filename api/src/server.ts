import { app } from "./app.js";
import { config } from "./config.js";
import { startSimulator } from "./simulator.js";

app.listen(config.PORT, (err) => {
  if (err) throw err;
  console.log(`API listening on port ${config.PORT}`);
  startSimulator();
});
